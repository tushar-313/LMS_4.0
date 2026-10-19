/**
 * Game Engine
 *
 * Central dispatcher, validator, and immutable state machine for Last Man Standing 4.0.
 *
 * DESIGN PRINCIPLES:
 * - Framework Independent: Pure TypeScript functions, no React or DOM imports.
 * - Deterministic: Injected timestamps ensure tests run with millisecond accuracy.
 * - Strongly Typed Actions: Discriminated unions for every core game action.
 * - Atomic & Immutable: Never partially applies invalid actions; original state is never mutated.
 * - Strict Invariants: Member status, team status, turn state, and qualification are always kept synchronized.
 * - Full Auditability: Generates structured, append-only GameEvent entries for all accepted actions.
 */

import {
  ActionType,
  GameEventType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
} from './types'
import type {
  ActionValidationResult,
  BaseAction,
  GameEvent,
  GameState,
  MemberId,
  QuestionId,
  TeamId,
} from './types'
import { createEventId, now } from './id-factory'
import {
  createInitialState,
  type InitialStateOptions,
} from './state-factory'
import {
  eliminateMember,
  findMemberAndTeam,
  protectMember,
  reviveMember,
} from './elimination'
import {
  assignQuestionToTurn,
  completeTurn,
  findNextEligibleTeam,
  startTurn,
  updateTurnPhase,
} from './turn-manager'
import {
  pauseTimer,
  resumeTimer,
  startTimer,
} from './timer-engine'
import { checkQualification } from './qualification'

// ─── Strongly Typed Actions ──────────────────────────────────────────────────

export interface InitializeGameAction extends BaseAction {
  readonly type: ActionType.InitializeGame
  readonly options?: InitialStateOptions
}

export interface StartGameAction extends BaseAction {
  readonly type: ActionType.StartGame
}

export interface StartTurnAction extends BaseAction {
  readonly type: ActionType.StartTurn
  readonly teamId?: TeamId
}

export interface AssignQuestionAction extends BaseAction {
  readonly type: ActionType.AssignQuestion
  readonly questionId: QuestionId
}

export interface StartTimerAction extends BaseAction {
  readonly type: ActionType.StartTimer
  readonly nowMs?: number
}

export interface PauseTimerAction extends BaseAction {
  readonly type: ActionType.PauseTimer
  readonly nowMs?: number
}

export interface ResumeTimerAction extends BaseAction {
  readonly type: ActionType.ResumeTimer
  readonly nowMs?: number
}

export interface SubmitAnswerAction extends BaseAction {
  readonly type: ActionType.SubmitAnswer
  readonly answerText: string
  readonly nowMs?: number
}

export interface JudgeAnswerAction extends BaseAction {
  readonly type: ActionType.JudgeAnswer
  readonly isCorrect: boolean
}

export interface EliminateMemberAction extends BaseAction {
  readonly type: ActionType.EliminateMember
  readonly memberId: MemberId
  readonly reason?: string
}

export interface ReviveMemberAction extends BaseAction {
  readonly type: ActionType.ReviveMember
  readonly memberId: MemberId
  readonly reason?: string
}

export interface ProtectMemberAction extends BaseAction {
  readonly type: ActionType.ProtectMember
  readonly memberId: MemberId
  readonly reason?: string
}

export interface CompleteTurnAction extends BaseAction {
  readonly type: ActionType.CompleteTurn
}

export interface CheckQualificationAction extends BaseAction {
  readonly type: ActionType.CheckQualification
}

export interface HostOverrideAction extends BaseAction {
  readonly type: ActionType.HostOverride
  readonly description: string
  readonly statePatch?: Partial<GameState>
}

export type EngineAction =
  | InitializeGameAction
  | StartGameAction
  | StartTurnAction
  | AssignQuestionAction
  | StartTimerAction
  | PauseTimerAction
  | ResumeTimerAction
  | SubmitAnswerAction
  | JudgeAnswerAction
  | EliminateMemberAction
  | ReviveMemberAction
  | ProtectMemberAction
  | CompleteTurnAction
  | CheckQualificationAction
  | HostOverrideAction

export type EngineResult =
  | {
      readonly success: true
      readonly state: GameState
      readonly events: readonly GameEvent[]
      readonly warnings: readonly string[]
    }
  | {
      readonly success: false
      readonly state: GameState
      readonly errors: readonly string[]
    }

// ─── Action Validation ───────────────────────────────────────────────────────

/**
 * Validates an engine action against the current game state before execution.
 */
export function validateAction(
  state: GameState,
  action: EngineAction,
): ActionValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  switch (action.type) {
    case ActionType.InitializeGame:
      // Valid at any time, but warns if a game is in progress
      if (state.phase !== GamePhase.Setup && state.phase !== GamePhase.Finished) {
        warnings.push('Initializing will overwrite an active game.')
      }
      break

    case ActionType.StartGame:
      if (state.phase !== GamePhase.Setup) {
        errors.push(`Cannot start game from phase "${state.phase}". Must be in "${GamePhase.Setup}".`)
      }
      if (state.teams.length === 0) {
        errors.push('Cannot start game with zero teams.')
      }
      break

    case ActionType.StartTurn: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot start turn in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      }
      if (action.teamId) {
        const team = state.teams.find((t) => t.id === action.teamId)
        if (!team) {
          errors.push(`Team with ID "${action.teamId}" does not exist.`)
        } else if (team.status !== TeamStatus.Active) {
          errors.push(`Team "${team.name}" is not active (status: ${team.status}).`)
        }
      } else {
        const next = findNextEligibleTeam(state)
        if (!next) {
          errors.push('No eligible teams available to take a turn.')
        }
      }
      break
    }

    case ActionType.AssignQuestion:
      if (!state.currentTurn) {
        errors.push('Cannot assign question: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot assign question: current turn is already completed.')
      }
      break

    case ActionType.StartTimer:
    case ActionType.PauseTimer:
    case ActionType.ResumeTimer:
      if (!state.currentTurn) {
        errors.push(`Cannot ${action.type}: no turn is currently active.`)
      }
      break

    case ActionType.SubmitAnswer:
      if (!state.currentTurn) {
        errors.push('Cannot submit answer: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot submit answer: turn is already completed.')
      }
      break

    case ActionType.JudgeAnswer:
      if (!state.currentTurn) {
        errors.push('Cannot judge answer: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot judge answer: turn is already completed.')
      }
      break

    case ActionType.EliminateMember: {
      const found = findMemberAndTeam(state, action.memberId)
      if (!found) {
        errors.push(`Member with ID "${action.memberId}" does not exist.`)
      } else if (found.member.status === MemberStatus.Eliminated) {
        errors.push(
          `Member "${found.member.name}" is already eliminated. Duplicate elimination rejected.`,
        )
      } else if (found.member.status === MemberStatus.Protected) {
        errors.push(`Member "${found.member.name}" is protected from elimination.`)
      }
      break
    }

    case ActionType.ReviveMember: {
      const found = findMemberAndTeam(state, action.memberId)
      if (!found) {
        errors.push(`Member with ID "${action.memberId}" does not exist.`)
      } else if (found.member.status !== MemberStatus.Eliminated) {
        errors.push(
          `Member "${found.member.name}" is not eliminated (status: ${found.member.status}). Only eliminated members can be revived.`,
        )
      }
      break
    }

    case ActionType.ProtectMember: {
      const found = findMemberAndTeam(state, action.memberId)
      if (!found) {
        errors.push(`Member with ID "${action.memberId}" does not exist.`)
      } else if (found.member.status === MemberStatus.Eliminated) {
        errors.push(`Cannot protect eliminated member "${found.member.name}".`)
      }
      break
    }

    case ActionType.CompleteTurn:
      if (!state.currentTurn) {
        errors.push('Cannot complete turn: no turn is active.')
      }
      break

    case ActionType.CheckQualification:
      // Always allowed
      break

    case ActionType.HostOverride:
      if (!action.description) {
        errors.push('Host override requires an explanatory description for the audit trail.')
      }
      break
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

// ─── Action Dispatcher ───────────────────────────────────────────────────────

/**
 * Applies an action to the state immutably.
 * Rejects invalid actions without mutating the incoming state.
 */
export function applyAction(
  state: GameState,
  action: EngineAction,
  nowMs: number = Date.now(),
): EngineResult {
  const validation = validateAction(state, action)
  if (!validation.valid) {
    return {
      success: false,
      state,
      errors: validation.errors,
    }
  }

  const timestamp = action.timestamp || now()

  switch (action.type) {
    case ActionType.InitializeGame: {
      const newState = createInitialState({
        ...action.options,
        timestamp,
      })
      return {
        success: true,
        state: newState,
        events: newState.eventHistory,
        warnings: validation.warnings,
      }
    }

    case ActionType.StartGame: {
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: 0,
        type: GameEventType.PhaseChanged,
        payload: {
          fromPhase: state.phase,
          toPhase: GamePhase.Round1,
        },
        description: 'Round 1 started! Survival quiz is now live.',
      }

      const newState: GameState = {
        ...state,
        phase: GamePhase.Round1,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.StartTurn: {
      const result = startTurn(state, action.teamId, timestamp)
      if (!result.success) {
        return {
          success: false,
          state,
          errors: [result.error],
        }
      }

      return {
        success: true,
        state: result.state,
        events: result.events,
        warnings: validation.warnings,
      }
    }

    case ActionType.AssignQuestion: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const updatedTurn = assignQuestionToTurn(state.currentTurn, action.questionId)

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: updatedTurn.turnNumber,
        type: GameEventType.QuestionAssigned,
        payload: {
          turnNumber: updatedTurn.turnNumber,
          teamId: updatedTurn.activeTeamId,
          questionId: action.questionId,
        },
        description: `Question assigned to team on Turn ${updatedTurn.turnNumber}.`,
      }

      const newState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.StartTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const currentTimer = state.currentTurn.timer
      const newTimer = startTimer(currentTimer, action.nowMs ?? nowMs)

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerStarted,
        payload: {
          turnNumber: state.currentTurn.turnNumber,
          deadlineMs: newTimer.deadlineMs,
          remainingMs: newTimer.remainingMs,
        },
        description: `Timer started for Turn ${state.currentTurn.turnNumber} (${Math.round(newTimer.remainingMs / 1000)}s).`,
      }

      const newState: GameState = {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          timer: newTimer,
          phase:
            state.currentTurn.phase === TurnPhase.PreQuestion
              ? TurnPhase.QuestionActive
              : state.currentTurn.phase,
        },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.PauseTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const currentTimer = state.currentTurn.timer
      const newTimer = pauseTimer(currentTimer, action.nowMs ?? nowMs)

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerPaused,
        payload: {
          turnNumber: state.currentTurn.turnNumber,
          remainingMs: newTimer.remainingMs,
        },
        description: `Timer paused at ${Math.round(newTimer.remainingMs / 1000)}s remaining.`,
      }

      const newState: GameState = {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          timer: newTimer,
        },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.ResumeTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const currentTimer = state.currentTurn.timer
      const newTimer = resumeTimer(currentTimer, action.nowMs ?? nowMs)

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerResumed,
        payload: {
          turnNumber: state.currentTurn.turnNumber,
          deadlineMs: newTimer.deadlineMs,
          remainingMs: newTimer.remainingMs,
        },
        description: `Timer resumed with ${Math.round(newTimer.remainingMs / 1000)}s remaining.`,
      }

      const newState: GameState = {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          timer: newTimer,
        },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.SubmitAnswer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const turn = state.currentTurn
      const updatedTimer = pauseTimer(turn.timer, action.nowMs ?? nowMs)

      const updatedTurn: typeof turn = {
        ...turn,
        submittedAnswer: action.answerText,
        phase: TurnPhase.AwaitingJudgment,
        timer: updatedTimer,
      }

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: turn.turnNumber,
        type: GameEventType.QuestionAnswered,
        payload: {
          turnNumber: turn.turnNumber,
          teamId: turn.activeTeamId,
          submittedAnswer: action.answerText,
        },
        description: `Team submitted answer: "${action.answerText}". Awaiting host judgment.`,
      }

      const newState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.JudgeAnswer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const turn = state.currentTurn
      const targetPhase = action.isCorrect
        ? TurnPhase.AnswerCorrect
        : TurnPhase.AnswerWrong

      const phaseUpdate = updateTurnPhase(turn, targetPhase)
      if (!phaseUpdate.success) {
        return { success: false, state, errors: [phaseUpdate.error] }
      }

      const updatedTurn: typeof turn = {
        ...phaseUpdate.turn,
        answerJudgment: action.isCorrect,
      }

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: turn.turnNumber,
        type: GameEventType.QuestionAnswered,
        payload: {
          turnNumber: turn.turnNumber,
          teamId: turn.activeTeamId,
          judgment: action.isCorrect,
          result: action.isCorrect ? 'correct' : 'wrong',
        },
        description: `Host judged answer as ${action.isCorrect ? 'CORRECT' : 'WRONG'}.${action.isCorrect ? '' : ' Elimination pending.'}`,
      }

      const newState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: newState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.EliminateMember: {
      const elimResult = eliminateMember(
        state,
        action.memberId,
        action.reason,
        timestamp,
      )

      if (!elimResult.success) {
        return {
          success: false,
          state,
          errors: [elimResult.error],
        }
      }

      let nextState = elimResult.state
      const events = [...elimResult.events]

      // If current turn was in AnswerWrong or EliminationPending, move towards completion
      if (nextState.currentTurn) {
        if (
          nextState.currentTurn.phase === TurnPhase.AnswerWrong ||
          nextState.currentTurn.phase === TurnPhase.EliminationPending
        ) {
          nextState = {
            ...nextState,
            currentTurn: {
              ...nextState.currentTurn,
              phase: TurnPhase.TurnComplete,
            },
          }
        }
      }

      // Automatically evaluate qualification after team state changes
      const qualResult = checkQualification(nextState, timestamp)
      if (qualResult.qualifies && !qualResult.alreadyQualified) {
        nextState = qualResult.state
        events.push(...qualResult.events)
      }

      return {
        success: true,
        state: nextState,
        events,
        warnings: validation.warnings,
      }
    }

    case ActionType.ReviveMember: {
      const reviveResult = reviveMember(
        state,
        action.memberId,
        action.reason,
        timestamp,
      )

      if (!reviveResult.success) {
        return {
          success: false,
          state,
          errors: [reviveResult.error],
        }
      }

      return {
        success: true,
        state: reviveResult.state,
        events: reviveResult.events,
        warnings: validation.warnings,
      }
    }

    case ActionType.ProtectMember: {
      const protectResult = protectMember(
        state,
        action.memberId,
        action.reason,
        timestamp,
      )

      if (!protectResult.success) {
        return {
          success: false,
          state,
          errors: [protectResult.error],
        }
      }

      return {
        success: true,
        state: protectResult.state,
        events: protectResult.events,
        warnings: validation.warnings,
      }
    }

    case ActionType.CompleteTurn: {
      const result = completeTurn(state, timestamp)
      if (!result.success) {
        return { success: false, state, errors: [result.error] }
      }

      let nextState = result.state
      const events = [...result.events]

      // Check qualification at turn completion
      const qualResult = checkQualification(nextState, timestamp)
      if (qualResult.qualifies && !qualResult.alreadyQualified) {
        nextState = qualResult.state
        events.push(...qualResult.events)
      }

      return {
        success: true,
        state: nextState,
        events,
        warnings: validation.warnings,
      }
    }

    case ActionType.CheckQualification: {
      const qualResult = checkQualification(state, timestamp)
      return {
        success: true,
        state: qualResult.state,
        events: qualResult.events,
        warnings: qualResult.policyNote
          ? [...validation.warnings, qualResult.policyNote]
          : validation.warnings,
      }
    }

    case ActionType.HostOverride: {
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn?.turnNumber ?? 0,
        type: GameEventType.HostOverride,
        payload: {
          description: action.description,
          patch: action.statePatch ?? null,
        },
        description: `Host Override: ${action.description}`,
      }

      const patchedState: GameState = {
        ...state,
        ...(action.statePatch ?? {}),
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: patchedState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    default: {
      const exhaustiveCheck: never = action
      return {
        success: false,
        state,
        errors: [`Unhandled action: ${JSON.stringify(exhaustiveCheck)}`],
      }
    }
  }
}
