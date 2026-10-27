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
  TimerStatus,
  TurnPhase,
} from './types'
import type {
  ActionValidationResult,
  BaseAction,
  GameEvent,
  GameState,
  TurnState,
  MemberId,
  QuestionId,
  TeamId,
  TimerModifier,
} from './types'
import { createEventId, now } from './id-factory'
import {
  createInitialState,
  type InitialStateOptions,
} from './state-factory'
import {
  eliminateMember,
  findMemberAndTeam,
  isTeamAlive,
  protectMember,
  reviveMember,
} from './elimination'
import {
  assignQuestionToTurn,
  completeTurn,
  findNextEligibleTeam,
  isValidPhaseTransition,
  passTurn,
  skipTurn,
  startTurn,
  updateTurnPhase,
} from './turn-manager'
import {
  addTimerModifier,
  createTimerState,
  expireTimer,
  pauseTimer,
  resumeTimer,
  startTimer,
  stopTimer,
} from './timer-engine'
import {
  checkQualification,
  getEligibleAliveTeams,
} from './qualification'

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

export interface DisplayQuestionAction extends BaseAction {
  readonly type: ActionType.DisplayQuestion
  readonly questionId?: QuestionId
  readonly nowMs?: number
}

export interface DisplayTwoQuestionsAction extends BaseAction {
  readonly type: ActionType.DisplayTwoQuestions
  readonly firstQuestionId?: QuestionId
  readonly secondQuestionId: QuestionId
  readonly nowMs?: number
}

export interface ChooseQuestionAction extends BaseAction {
  readonly type: ActionType.ChooseQuestion
  readonly chosenQuestionId: QuestionId
  readonly nowMs?: number
}

export interface SkipQuestionAction extends BaseAction {
  readonly type: ActionType.SkipQuestion
}

export interface PassQuestionAction extends BaseAction {
  readonly type: ActionType.PassQuestion
}

export interface ProceedToSecondQuestionAction extends BaseAction {
  readonly type: ActionType.ProceedToSecondQuestion
  readonly secondQuestionId?: QuestionId
  readonly nowMs?: number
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

export interface ExpireTimerAction extends BaseAction {
  readonly type: ActionType.ExpireTimer
  readonly nowMs?: number
}

export interface SetTimerDurationAction extends BaseAction {
  readonly type: ActionType.SetTimerDuration
  readonly durationSeconds?: number
  readonly durationMs?: number
  readonly nowMs?: number
}

export interface AddTimerSecondsAction extends BaseAction {
  readonly type: ActionType.AddTimerSeconds
  readonly seconds: number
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

export interface SecondChanceAction extends BaseAction {
  readonly type: ActionType.SecondChance
  readonly nextQuestionId: QuestionId
  readonly nowMs?: number
}

export interface NoEliminationAction extends BaseAction {
  readonly type: ActionType.NoElimination
  readonly reason?: string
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

export interface ConfirmQualificationAction extends BaseAction {
  readonly type: ActionType.ConfirmQualification
}

export interface SetGlobalQuestionFiltersAction extends BaseAction {
  readonly type: ActionType.SetGlobalQuestionFilters
  readonly domain?: string
  readonly difficulty?: string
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
  | DisplayQuestionAction
  | DisplayTwoQuestionsAction
  | ChooseQuestionAction
  | SkipQuestionAction
  | PassQuestionAction
  | ProceedToSecondQuestionAction
  | StartTimerAction
  | PauseTimerAction
  | ResumeTimerAction
  | ExpireTimerAction
  | SetTimerDurationAction
  | AddTimerSecondsAction
  | SubmitAnswerAction
  | JudgeAnswerAction
  | SecondChanceAction
  | NoEliminationAction
  | EliminateMemberAction
  | ReviveMemberAction
  | ProtectMemberAction
  | CompleteTurnAction
  | CheckQualificationAction
  | ConfirmQualificationAction
  | SetGlobalQuestionFiltersAction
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

// ─── Action Validator ────────────────────────────────────────────────────────

/**
 * Validates whether an action can legally be performed on the given state.
 * Returns valid: true if acceptable, or valid: false with descriptive errors.
 */
export function validateAction(
  state: GameState,
  action: EngineAction,
): ActionValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  switch (action.type) {
    case ActionType.InitializeGame:
      // Always allowed — resets or initializes engine
      break

    case ActionType.StartGame:
      if (state.phase !== GamePhase.Setup) {
        errors.push(
          `Cannot start game from phase "${state.phase}". Game must be in "${GamePhase.Setup}".`,
        )
      }
      if (state.teams.length < 2) {
        errors.push(
          `Cannot start game: at least 2 teams are required (found ${state.teams.length}).`,
        )
      }
      break

    case ActionType.StartTurn: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot start turn in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      }
      if (state.currentTurn && state.currentTurn.phase !== TurnPhase.TurnComplete) {
        errors.push(
          `Cannot start a new turn: Turn ${state.currentTurn.turnNumber} is currently in progress (${state.currentTurn.phase}). Complete the active turn first.`,
        )
      }
      if (action.teamId) {
        const team = state.teams.find((t) => t.id === action.teamId)
        if (!team) {
          errors.push(`Team with ID "${action.teamId}" does not exist.`)
        } else if (team.status !== TeamStatus.Active || !isTeamAlive(team)) {
          errors.push(`Team "${team.name}" is not eligible to take a turn.`)
        }
      } else {
        const next = findNextEligibleTeam(state, state.turnOrderIndex)
        if (!next) {
          errors.push('No eligible teams available to take a turn.')
        }
      }
      break
    }

    case ActionType.AssignQuestion:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot assign question in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot assign question: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot assign question: current turn is already completed.')
      }
      break

    case ActionType.DisplayQuestion:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot display question in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot display question: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot display question: current turn is already completed.')
      } else if (state.currentTurn.questionRevealed) {
        errors.push('Cannot display question: question is already revealed for this turn.')
      }
      break

    case ActionType.DisplayTwoQuestions:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot display questions in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot display questions: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot display questions: current turn is already completed.')
      } else if (state.currentTurn.questionRevealed) {
        errors.push('Cannot display questions: questions are already revealed for this turn.')
      } else if (!action.secondQuestionId) {
        errors.push('Cannot display two questions: secondQuestionId is required.')
      } else if (action.secondQuestionId === (action.firstQuestionId ?? state.currentTurn.currentQuestionId)) {
        errors.push('Cannot display two questions: second question cannot be identical to the first question.')
      }
      break

    case ActionType.ChooseQuestion:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot choose question in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot choose question: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot choose question: current turn is already completed.')
      } else if (!action.chosenQuestionId) {
        errors.push('Cannot choose question: chosenQuestionId is required.')
      } else if (
        action.chosenQuestionId !== state.currentTurn.currentQuestionId &&
        action.chosenQuestionId !== state.currentTurn.secondQuestionId
      ) {
        errors.push('Cannot choose question: chosen question does not match any displayed question.')
      }
      break

    case ActionType.SkipQuestion:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot skip question in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot skip question: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot skip question: current turn is already completed.')
      }
      break

    case ActionType.PassQuestion:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot pass question in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot pass question: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot pass question: current turn is already completed.')
      }
      break

    case ActionType.ProceedToSecondQuestion:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot proceed to second question in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot proceed to second question: no turn is currently active.')
      } else if (!state.currentTurn.isPassedTurn) {
        errors.push('Cannot proceed to second question: current turn is not a passed turn.')
      } else if (!action.secondQuestionId && !state.currentTurn.secondQuestionId) {
        errors.push('Cannot proceed to second question: secondQuestionId is not set.')
      }
      break

    case ActionType.StartTimer:
      if (!state.currentTurn) {
        errors.push('Cannot start timer: no turn is active.')
      } else if (state.currentTurn.timer.status === TimerStatus.Running) {
        errors.push('Cannot start timer: timer is already running.')
      } else if (state.currentTurn.timer.status === TimerStatus.Expired) {
        errors.push('Cannot start timer: timer has expired. Use resume or reset.')
      }
      break

    case ActionType.PauseTimer:
      if (!state.currentTurn) {
        errors.push('Cannot pause timer: no turn is active.')
      } else if (state.currentTurn.timer.status !== TimerStatus.Running) {
        errors.push(`Cannot pause timer: timer is not running (status: "${state.currentTurn.timer.status}").`)
      }
      break

    case ActionType.ResumeTimer:
      if (!state.currentTurn) {
        errors.push('Cannot resume timer: no turn is active.')
      } else if (state.currentTurn.timer.status !== TimerStatus.Paused) {
        errors.push(`Cannot resume timer: timer is not paused (status: "${state.currentTurn.timer.status}").`)
      }
      break

    case ActionType.ExpireTimer:
      if (!state.currentTurn) {
        errors.push('Cannot expire timer: no turn is active.')
      } else if (state.currentTurn.timer.status === TimerStatus.Expired) {
        errors.push('Cannot expire timer: timer is already expired.')
      }
      break

    case ActionType.SetTimerDuration: {
      const durSec = action.durationSeconds ?? (action.durationMs ? action.durationMs / 1000 : 0)
      if (durSec <= 0 || !Number.isFinite(durSec)) {
        errors.push(`Invalid timer duration: ${durSec} seconds. Must be a positive number.`)
      } else if (durSec > 600) {
        errors.push(`Invalid timer duration: ${durSec} seconds. Duration cannot exceed 600 seconds (10 minutes).`)
      }
      break
    }

    case ActionType.AddTimerSeconds: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot adjust timer in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot adjust timer: no turn is active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot adjust timer: current turn is already completed.')
      } else if (action.seconds <= 0 || !Number.isFinite(action.seconds)) {
        errors.push('Seconds to add must be a positive number.')
      }
      break
    }

    case ActionType.SubmitAnswer:
      if (!state.currentTurn) {
        errors.push('Cannot submit answer: no turn is active.')
      } else if (!state.currentTurn.currentQuestionId) {
        errors.push('Cannot submit answer: no question has been assigned to this turn.')
      } else if (
        state.currentTurn.phase !== TurnPhase.QuestionActive &&
        state.currentTurn.phase !== TurnPhase.TimerExpired &&
        state.currentTurn.phase !== TurnPhase.PreQuestion
      ) {
        errors.push(
          `Cannot submit answer: turn must be in "${TurnPhase.QuestionActive}" or "${TurnPhase.TimerExpired}" (current phase: "${state.currentTurn.phase}").`,
        )
      }
      break

    case ActionType.JudgeAnswer:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot judge answer in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot judge answer: no turn is currently active.')
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot judge answer: turn is already completed.')
      } else if (
        !isValidPhaseTransition(
          state.currentTurn.phase,
          action.isCorrect ? TurnPhase.AnswerCorrect : TurnPhase.AnswerWrong,
        )
      ) {
        errors.push(
          `Cannot judge answer: current phase "${state.currentTurn.phase}" does not allow transition to "${action.isCorrect ? TurnPhase.AnswerCorrect : TurnPhase.AnswerWrong}".`,
        )
      }
      break

    case ActionType.SecondChance:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot grant second chance in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot grant second chance: no turn is active.')
      } else if (state.currentTurn.phase !== TurnPhase.AnswerWrong) {
        errors.push(`Cannot grant second chance in phase "${state.currentTurn.phase}". Must be in "${TurnPhase.AnswerWrong}".`)
      } else if (state.currentTurn.secondChanceUsed) {
        errors.push('Cannot grant second chance: second chance has already been used for this turn.')
      } else if (!action.nextQuestionId) {
        errors.push('Cannot grant second chance: nextQuestionId is required.')
      } else if (action.nextQuestionId === state.currentTurn.currentQuestionId) {
        errors.push('Second chance question cannot be the same as the current question.')
      }
      break

    case ActionType.NoElimination:
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot apply No Elimination in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      } else if (!state.currentTurn) {
        errors.push('Cannot apply No Elimination: no turn is active.')
      } else if (
        state.currentTurn.phase !== TurnPhase.AnswerWrong &&
        state.currentTurn.phase !== TurnPhase.EliminationPending &&
        state.currentTurn.phase !== TurnPhase.TimerExpired
      ) {
        errors.push(
          `Cannot apply No Elimination in turn phase "${state.currentTurn.phase}". Must be in AnswerWrong, EliminationPending, or TimerExpired.`,
        )
      }
      break

    case ActionType.EliminateMember: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot eliminate member in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      }
      const found = findMemberAndTeam(state, action.memberId)
      if (!found) {
        errors.push(`Member with ID "${action.memberId}" does not exist.`)
      } else if (found.team.status === TeamStatus.Qualified) {
        errors.push(`Cannot eliminate member of an already qualified team "${found.team.name}".`)
      } else if (found.member.status === MemberStatus.Eliminated) {
        errors.push(`Member "${found.member.name}" is already eliminated.`)
      }
      break
    }

    case ActionType.ReviveMember: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot revive member in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      }
      const found = findMemberAndTeam(state, action.memberId)
      if (!found) {
        errors.push(`Member with ID "${action.memberId}" does not exist.`)
      } else if (found.team.status === TeamStatus.Qualified) {
        errors.push(`Cannot revive member of an already qualified team "${found.team.name}".`)
      } else if (found.member.status !== MemberStatus.Eliminated) {
        errors.push(`Cannot revive member "${found.member.name}": status is "${found.member.status}". Only eliminated members can be revived.`)
      }
      break
    }

    case ActionType.ProtectMember: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot protect member in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      }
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
      } else if (state.currentTurn.phase === TurnPhase.TurnComplete) {
        errors.push('Cannot complete turn: current turn is already completed.')
      }
      break

    case ActionType.CheckQualification:
      // Status inspection: always allowed
      break

    case ActionType.ConfirmQualification: {
      if (state.phase !== GamePhase.Round1) {
        errors.push(`Cannot confirm qualification in phase "${state.phase}". Must be in "${GamePhase.Round1}".`)
      }
      const aliveTeams = getEligibleAliveTeams(state)
      if (aliveTeams.length > state.qualificationTarget) {
        errors.push(
          `Cannot confirm qualification: ${aliveTeams.length} alive teams remain (threshold is ${state.qualificationTarget}).`,
        )
      }
      break
    }

    case ActionType.SetGlobalQuestionFilters:
      // Valid to update at any time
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
          previousPhase: state.phase,
          newPhase: GamePhase.Round1,
        },
        description: 'Round 1 officially started.',
      }

      const nextState: GameState = {
        ...state,
        phase: GamePhase.Round1,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.StartTurn: {
      const result = startTurn(state, action.teamId, timestamp)
      if (!result.success) {
        return { success: false, state, errors: [result.error] }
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

      const updatedTurn = assignQuestionToTurn(
        state.currentTurn,
        action.questionId,
      )

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.QuestionAssigned,
        payload: {
          turnNumber: state.currentTurn.turnNumber,
          teamId: state.currentTurn.activeTeamId,
          questionId: action.questionId,
        },
        description: `Question "${action.questionId}" assigned to turn ${state.currentTurn.turnNumber}.`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.DisplayQuestion: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const currentQId = action.questionId ?? state.currentTurn.currentQuestionId
      const runningTimer = startTimer(state.currentTurn.timer, action.nowMs ?? nowMs)

      const updatedTurn: TurnState = {
        ...state.currentTurn,
        currentQuestionId: currentQId,
        questionRevealed: true,
        phase: TurnPhase.QuestionActive,
        timer: runningTimer,
      }

      const events: GameEvent[] = [
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.QuestionRevealed,
          payload: {
            turnNumber: state.currentTurn.turnNumber,
            teamId: state.currentTurn.activeTeamId,
            questionId: currentQId,
          },
          description: `Question revealed and timer started for ${state.currentTurn.activeTeamId}.`,
        },
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.TimerStarted,
          payload: {
            durationMs: runningTimer.totalDurationMs,
            deadlineMs: runningTimer.deadlineMs,
          },
          description: `Timer started (${Math.round(runningTimer.totalDurationMs / 1000)}s).`,
        },
      ]

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, ...events],
      }

      return {
        success: true,
        state: nextState,
        events,
        warnings: validation.warnings,
      }
    }

    case ActionType.DisplayTwoQuestions: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const firstQId = action.firstQuestionId ?? state.currentTurn.currentQuestionId
      const runningTimer = startTimer(state.currentTurn.timer, action.nowMs ?? nowMs)

      const updatedTurn: TurnState = {
        ...state.currentTurn,
        currentQuestionId: firstQId,
        secondQuestionId: action.secondQuestionId,
        questionRevealed: true,
        phase: TurnPhase.QuestionActive,
        timer: runningTimer,
      }

      const events: GameEvent[] = [
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.QuestionRevealed,
          payload: {
            turnNumber: state.currentTurn.turnNumber,
            teamId: state.currentTurn.activeTeamId,
            firstQuestionId: firstQId,
            secondQuestionId: action.secondQuestionId,
          },
          description: `Two questions revealed and timer started for ${state.currentTurn.activeTeamId}.`,
        },
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.TimerStarted,
          payload: {
            durationMs: runningTimer.totalDurationMs,
            deadlineMs: runningTimer.deadlineMs,
          },
          description: `Timer started (${Math.round(runningTimer.totalDurationMs / 1000)}s).`,
        },
      ]

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, ...events],
      }

      return {
        success: true,
        state: nextState,
        events,
        warnings: validation.warnings,
      }
    }

    case ActionType.ChooseQuestion: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const chosenQId = action.chosenQuestionId
      const durationMs = state.currentTurn.timer.totalDurationMs || state.defaultTimerDurationMs
      const runningTimer = startTimer(createTimerState(durationMs), action.nowMs ?? nowMs)

      const updatedTurn: TurnState = {
        ...state.currentTurn,
        currentQuestionId: chosenQId,
        secondQuestionId: null,
        questionRevealed: true,
        phase: TurnPhase.QuestionActive,
        timer: runningTimer,
        submittedAnswer: null,
        answerJudgment: null,
      }

      const events: GameEvent[] = [
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.QuestionRevealed,
          payload: {
            turnNumber: state.currentTurn.turnNumber,
            teamId: state.currentTurn.activeTeamId,
            chosenQuestionId: chosenQId,
          },
          description: `Question chosen from options and timer started for ${state.currentTurn.activeTeamId}.`,
        },
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.TimerStarted,
          payload: {
            durationMs: runningTimer.totalDurationMs,
            deadlineMs: runningTimer.deadlineMs,
          },
          description: `Timer started (${Math.round(runningTimer.totalDurationMs / 1000)}s).`,
        },
      ]

      return {
        success: true,
        state: {
          ...state,
          currentTurn: updatedTurn,
          eventHistory: [...state.eventHistory, ...events],
        },
        events,
        warnings: validation.warnings,
      }
    }

    case ActionType.SkipQuestion: {
      const result = skipTurn(state, timestamp)
      if (!result.success) {
        return { success: false, state, errors: [result.error] }
      }

      return {
        success: true,
        state: result.state,
        events: result.events,
        warnings: validation.warnings,
      }
    }

    case ActionType.PassQuestion: {
      const result = passTurn(state, timestamp)
      if (!result.success) {
        return { success: false, state, errors: [result.error] }
      }

      return {
        success: true,
        state: result.state,
        events: result.events,
        warnings: validation.warnings,
      }
    }

    case ActionType.ProceedToSecondQuestion: {
      const secondQId = action.secondQuestionId ?? state.currentTurn?.secondQuestionId
      if (!state.currentTurn || !secondQId) {
        return { success: false, state, errors: ['No active passed turn with second question'] }
      }

      const timerDurationMs = state.defaultTimerDurationMs
      const runningTimer = startTimer(createTimerState(timerDurationMs), action.nowMs ?? nowMs)

      const updatedTurn: TurnState = {
        ...state.currentTurn,
        currentQuestionId: secondQId,
        secondQuestionId: secondQId,
        activeQuestionIndex: 2,
        questionRevealed: true,
        phase: TurnPhase.QuestionActive,
        timer: runningTimer,
        submittedAnswer: null,
        answerJudgment: null,
      }

      const events: GameEvent[] = [
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.QuestionRevealed,
          payload: {
            turnNumber: state.currentTurn.turnNumber,
            teamId: state.currentTurn.activeTeamId,
            questionId: secondQId,
            isSecondQuestion: true,
          },
          description: `Question 2 (${secondQId}) revealed for ${state.currentTurn.activeTeamId}.`,
        },
        {
          id: createEventId(),
          timestamp,
          turnNumber: state.currentTurn.turnNumber,
          type: GameEventType.TimerStarted,
          payload: {
            durationMs: runningTimer.totalDurationMs,
            deadlineMs: runningTimer.deadlineMs,
          },
          description: `Timer started (${Math.round(runningTimer.totalDurationMs / 1000)}s) for Question 2.`,
        },
      ]

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, ...events],
      }

      return {
        success: true,
        state: nextState,
        events,
        warnings: validation.warnings,
      }
    }

    case ActionType.StartTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const updatedTimer = startTimer(state.currentTurn.timer, action.nowMs ?? nowMs)
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerStarted,
        payload: {
          durationMs: updatedTimer.totalDurationMs,
          deadlineMs: updatedTimer.deadlineMs,
        },
        description: `Timer started (${Math.round(updatedTimer.totalDurationMs / 1000)}s).`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          phase: TurnPhase.QuestionActive,
          timer: updatedTimer,
        },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.PauseTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const updatedTimer = pauseTimer(state.currentTurn.timer, action.nowMs ?? nowMs)
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerPaused,
        payload: { remainingMs: updatedTimer.remainingMs },
        description: `Timer paused with ${Math.round(updatedTimer.remainingMs / 1000)}s remaining.`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: { ...state.currentTurn, timer: updatedTimer },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.ResumeTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const updatedTimer = resumeTimer(state.currentTurn.timer, action.nowMs ?? nowMs)
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerResumed,
        payload: { deadlineMs: updatedTimer.deadlineMs },
        description: `Timer resumed (${Math.round(updatedTimer.remainingMs / 1000)}s left).`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: { ...state.currentTurn, timer: updatedTimer },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.ExpireTimer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const updatedTimer = expireTimer(state.currentTurn.timer)
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.TimerExpired,
        payload: { turnNumber: state.currentTurn.turnNumber },
        description: `Time expired on Turn ${state.currentTurn.turnNumber}.`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          phase: TurnPhase.TimerExpired,
          timer: updatedTimer,
        },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.SetTimerDuration: {
      const durSec = action.durationSeconds ?? (action.durationMs ? action.durationMs / 1000 : 30)
      const newDurationMs = Math.round(durSec * 1000)

      let updatedTurn = state.currentTurn
      if (updatedTurn) {
        const timer = updatedTurn.timer
        if (timer.status === TimerStatus.Running) {
          updatedTurn = {
            ...updatedTurn,
            timer: {
              ...timer,
              totalDurationMs: newDurationMs,
              baseDurationMs: newDurationMs,
              remainingMs: newDurationMs,
              deadlineMs: (action.nowMs ?? nowMs) + newDurationMs,
            },
          }
        } else {
          updatedTurn = {
            ...updatedTurn,
            timer: {
              ...timer,
              totalDurationMs: newDurationMs,
              baseDurationMs: newDurationMs,
              remainingMs: newDurationMs,
            },
          }
        }
      }

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn?.turnNumber ?? 0,
        type: GameEventType.TimerModified,
        payload: {
          durationMs: newDurationMs,
          durationSeconds: durSec,
        },
        description: `Timer duration set to ${durSec}s by organiser.`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.AddTimerSeconds: {
      const addedSec = action.seconds ?? 60
      const addedMs = addedSec * 1000
      let updatedTurn = state.currentTurn
      if (updatedTurn && updatedTurn.timer) {
        const timer = updatedTurn.timer
        const currentNowMs = action.nowMs ?? nowMs
        const modifier: TimerModifier = {
          source: 'manual',
          description: `Added ${addedSec}s to timer`,
          deltaMs: addedMs,
        }
        const modifiedTimer = addTimerModifier(timer, modifier, currentNowMs)

        const finalTimer =
          timer.status === TimerStatus.Expired && modifiedTimer.remainingMs > 0
            ? {
                ...modifiedTimer,
                status: TimerStatus.Running,
                deadlineMs: currentNowMs + modifiedTimer.remainingMs,
              }
            : modifiedTimer

        updatedTurn = {
          ...updatedTurn,
          timer: finalTimer,
        }
      }

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn?.turnNumber ?? 0,
        type: GameEventType.TimerModified,
        payload: {
          addedSeconds: addedSec,
          deltaMs: addedMs,
        },
        description: `Added ${addedSec}s to timer by organiser.`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.SubmitAnswer: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const updatedTimer = pauseTimer(state.currentTurn.timer, action.nowMs ?? nowMs)
      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn.turnNumber,
        type: GameEventType.QuestionAnswered,
        payload: {
          turnNumber: state.currentTurn.turnNumber,
          teamId: state.currentTurn.activeTeamId,
          submittedAnswer: action.answerText,
        },
        description: `Team "${state.currentTurn.activeTeamId}" submitted: "${action.answerText}".`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          phase: TurnPhase.AwaitingJudgment,
          submittedAnswer: action.answerText,
          timer: updatedTimer,
        },
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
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

      const currentTurnResults = [
        ...(turn.turnQuestionResults ?? []),
        {
          questionId: turn.currentQuestionId as QuestionId,
          isCorrect: action.isCorrect,
        },
      ]

      const updatedTurn: TurnState = {
        ...phaseUpdate.turn,
        answerJudgment: action.isCorrect,
        turnQuestionResults: currentTurnResults,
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

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.SecondChance: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const turn = state.currentTurn
      const newTimer = createTimerState(state.defaultTimerDurationMs)
      const runningTimer = startTimer(newTimer, action.nowMs ?? nowMs)

      const updatedTurn: TurnState = {
        ...turn,
        currentQuestionId: action.nextQuestionId,
        secondQuestionId: null,
        questionRevealed: true,
        secondChanceUsed: true,
        phase: TurnPhase.QuestionActive,
        submittedAnswer: null,
        answerJudgment: null,
        timer: runningTimer,
      }

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: turn.turnNumber,
        type: GameEventType.SecondChanceGranted,
        payload: {
          turnNumber: turn.turnNumber,
          teamId: turn.activeTeamId,
          questionId: action.nextQuestionId,
        },
        description: `Second chance granted to team ${turn.activeTeamId} with question "${action.nextQuestionId}".`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
      }
    }

    case ActionType.NoElimination: {
      if (!state.currentTurn) {
        return { success: false, state, errors: ['No active turn'] }
      }

      const turn = state.currentTurn
      const stoppedTimer = stopTimer(turn.timer)

      const updatedTurn: TurnState = {
        ...turn,
        phase: TurnPhase.TurnComplete,
        timer: stoppedTimer,
      }

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: turn.turnNumber,
        type: GameEventType.NoEliminationApplied,
        payload: {
          turnNumber: turn.turnNumber,
          teamId: turn.activeTeamId,
        },
        description: `Turn ${turn.turnNumber} completed without elimination (Organiser No Elimination override).`,
      }

      const nextState: GameState = {
        ...state,
        currentTurn: updatedTurn,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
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

      // If eliminated member belongs to active turn, transition turn to EliminationPending
      if (
        nextState.currentTurn &&
        nextState.teams
          .find((t) => t.id === nextState.currentTurn?.activeTeamId)
          ?.members.some((m) => m.id === action.memberId)
      ) {
        nextState = {
          ...nextState,
          currentTurn: {
            ...nextState.currentTurn,
            phase: TurnPhase.EliminationPending,
            timer: stopTimer(nextState.currentTurn.timer),
          },
        }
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

      return {
        success: true,
        state: result.state,
        events: result.events,
        warnings: validation.warnings,
      }
    }

    case ActionType.CheckQualification: {
      const aliveTeams = getEligibleAliveTeams(state)
      const target = state.qualificationTarget
      const isEligible = aliveTeams.length <= target
      const note = isEligible
        ? `Qualification ready: ${aliveTeams.length} surviving teams eligible for final 5. Awaiting organiser confirmation.`
        : `Qualification not reached: ${aliveTeams.length} alive teams remain (threshold: ${target}).`
      return {
        success: true,
        state,
        events: [],
        warnings: [note],
      }
    }

    case ActionType.ConfirmQualification: {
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

    case ActionType.SetGlobalQuestionFilters: {
      const newDomain = action.domain !== undefined ? action.domain : (state.activeDomain ?? 'all')
      const newDifficulty = action.difficulty !== undefined ? action.difficulty : (state.activeDifficulty ?? 'all')

      const event: GameEvent = {
        id: createEventId(),
        timestamp,
        turnNumber: state.currentTurn?.turnNumber ?? 0,
        type: GameEventType.GlobalFiltersUpdated,
        payload: {
          domain: newDomain,
          difficulty: newDifficulty,
        },
        description: `Global question filters updated to Domain: "${newDomain}", Difficulty: "${newDifficulty}".`,
      }

      const nextState: GameState = {
        ...state,
        activeDomain: newDomain,
        activeDifficulty: newDifficulty,
        eventHistory: [...state.eventHistory, event],
      }

      return {
        success: true,
        state: nextState,
        events: [event],
        warnings: validation.warnings,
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
