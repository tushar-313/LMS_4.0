/**
 * Turn Manager
 *
 * Implements team turn rotation, phase progression, and turn lifecycle management.
 *
 * OFFICIAL RULEBOOK SPECIFICATION:
 * - "One non-stop quiz round. The host asks each team a question in turn."
 * - Play continues until 5 teams remain.
 *
 * DESIGN PRINCIPLES:
 * - Deterministic Turn Order: Follows turnOrder sequentially.
 * - Automatic Skipping: Eliminated or non-eligible teams are automatically skipped.
 * - Circular Rotation: Wraps around from the last team back to the first team.
 * - Strict Phase Machine: Enforces valid TurnPhase transitions.
 * - React Independent: Pure business logic without side effects.
 */

import {
  CardType,
  EffectStatus,
  GameEventType,
  GamePhase,
  TeamStatus,
  TurnPhase,
} from './types'
import type {
  GameEvent,
  GameState,
  QuestionId,
  Team,
  TeamId,
  Timestamp,
  TurnState,
} from './types'
import { createEventId, now } from './id-factory'
import { createTimerState, stopTimer } from './timer-engine'
import { isTeamAlive } from './elimination'

export interface NextTeamSelection {
  readonly teamId: TeamId
  readonly teamIndex: number
  readonly wrappedAround: boolean
}

/**
 * Valid turn phase transitions lookup table.
 */
export const VALID_TURN_TRANSITIONS: Record<TurnPhase, readonly TurnPhase[]> = {
  [TurnPhase.PreQuestion]: [
    TurnPhase.QuestionActive,
    TurnPhase.TurnComplete, // skipped by host override
  ],
  [TurnPhase.QuestionActive]: [
    TurnPhase.AwaitingJudgment,
    TurnPhase.TimerExpired,
    TurnPhase.AnswerCorrect, // instant judgment
    TurnPhase.AnswerWrong, // instant wrong answer
    TurnPhase.TurnComplete, // host skip
  ],
  [TurnPhase.AwaitingJudgment]: [
    TurnPhase.AnswerCorrect,
    TurnPhase.AnswerWrong,
    TurnPhase.QuestionActive, // resume questioning if needed
    TurnPhase.TurnComplete,
  ],
  [TurnPhase.TimerExpired]: [
    TurnPhase.AwaitingJudgment,
    TurnPhase.AnswerCorrect,
    TurnPhase.AnswerWrong,
    TurnPhase.TurnComplete,
  ],
  [TurnPhase.AnswerCorrect]: [
    TurnPhase.TurnComplete,
    TurnPhase.QuestionActive, // e.g. for DoubleShot or bonus question if supported
  ],
  [TurnPhase.AnswerWrong]: [
    TurnPhase.EliminationPending,
    TurnPhase.TurnComplete, // if shielded or no member eliminated
    TurnPhase.QuestionActive, // second chance question
  ],
  [TurnPhase.EliminationPending]: [
    TurnPhase.TurnComplete,
  ],
  [TurnPhase.TurnComplete]: [],
}

/**
 * Validates if moving from currentPhase to targetPhase is allowed.
 */
export function isValidPhaseTransition(
  currentPhase: TurnPhase,
  targetPhase: TurnPhase,
): boolean {
  if (currentPhase === targetPhase) {
    return true
  }
  const allowed = VALID_TURN_TRANSITIONS[currentPhase]
  return allowed.includes(targetPhase)
}

/**
 * Gets all teams that are eligible to take a turn (Active and alive).
 */
export function getTurnEligibleTeams(state: GameState): Team[] {
  return state.teams.filter(
    (t) => t.status === TeamStatus.Active && isTeamAlive(t),
  )
}

/**
 * Determines the next eligible team in the turn order.
 * Returns null if no eligible teams remain.
 */
export function findNextEligibleTeam(
  state: GameState,
  fromIndex: number = state.turnOrderIndex,
): NextTeamSelection | null {
  const total = state.turnOrder.length
  if (total === 0) return null

  const eligibleTeamIds = new Set(
    getTurnEligibleTeams(state).map((t) => t.id),
  )

  if (eligibleTeamIds.size === 0) return null

  // Search forward circularly starting from fromIndex
  for (let offset = 0; offset < total; offset++) {
    const candidateIndex = (fromIndex + offset) % total
    const candidateTeamId = state.turnOrder[candidateIndex]

    if (candidateTeamId && eligibleTeamIds.has(candidateTeamId)) {
      return {
        teamId: candidateTeamId,
        teamIndex: candidateIndex,
        wrappedAround: candidateIndex < fromIndex || (offset > 0 && candidateIndex === 0),
      }
    }
  }

  return null
}

/**
 * Starts a new turn for the next eligible team or a specified team.
 */
export function startTurn(
  state: GameState,
  preferredTeamId?: TeamId,
  timestamp: Timestamp = now(),
): { success: true; state: GameState; events: readonly GameEvent[] } | { success: false; error: string } {
  if (state.phase !== GamePhase.Round1) {
    return {
      success: false,
      error: `Cannot start a turn while game is in phase "${state.phase}". Game must be in "${GamePhase.Round1}".`,
    }
  }

  if (state.currentTurn && state.currentTurn.phase !== TurnPhase.TurnComplete) {
    return {
      success: false,
      error: `Cannot start a new turn: Turn ${state.currentTurn.turnNumber} is currently in progress (${state.currentTurn.phase}). Complete the active turn first.`,
    }
  }

  let targetTeamId: TeamId
  let targetIndex: number

  if (preferredTeamId) {
    const team = state.teams.find((t) => t.id === preferredTeamId)
    if (!team || team.status !== TeamStatus.Active || !isTeamAlive(team)) {
      return {
        success: false,
        error: `Team "${preferredTeamId}" is not eligible to take a turn.`,
      }
    }
    targetTeamId = preferredTeamId
    const idx = state.turnOrder.indexOf(preferredTeamId)
    targetIndex = idx >= 0 ? idx : state.turnOrderIndex
  } else {
    const next = findNextEligibleTeam(state, state.turnOrderIndex)
    if (!next) {
      return {
        success: false,
        error: 'No eligible teams available to take a turn.',
      }
    }
    targetTeamId = next.teamId
    targetIndex = next.teamIndex
  }

  const turnNumber = (state.currentTurn?.turnNumber ?? 0) + 1

  const newTurn: TurnState = {
    turnNumber,
    activeTeamId: targetTeamId,
    phase: TurnPhase.PreQuestion,
    currentQuestionId: null,
    cardPlayedThisTurn: null,
    cardUsedThisTurn: false,
    timer: createTimerState(state.defaultTimerDurationMs),
    submittedAnswer: null,
    answerJudgment: null,
    constraints: {
      answerAlone: false,
      soloMemberId: null,
      timerOverrideMs: null,
    },
  }

  const activeTeam = state.teams.find((t) => t.id === targetTeamId)
  const teamName = activeTeam?.name ?? targetTeamId

  const turnStartedEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber,
    type: GameEventType.TurnStarted,
    payload: {
      turnNumber,
      teamId: targetTeamId,
      teamName,
      turnOrderIndex: targetIndex,
    },
    description: `Turn ${turnNumber} started for ${teamName}.`,
  }

  // Advance index for the subsequent turn (next in sequence)
  const nextOrderIndex = (targetIndex + 1) % state.turnOrder.length

  // Check active Iron Wall effects: decrement duration when turn returns to the team that cast it
  const events: GameEvent[] = [turnStartedEvent]
  const updatedActiveEffects = state.activeEffects.map((eff) => {
    if (
      eff.cardType === CardType.IronWall &&
      eff.status === EffectStatus.InProgress &&
      eff.sourceTeamId === targetTeamId &&
      turnNumber > eff.createdAtTurn
    ) {
      const currentRounds = (eff.data as { roundsRemaining?: number }).roundsRemaining ?? 1
      const newRounds = currentRounds - 1
      if (newRounds <= 0) {
        const expireEvent: GameEvent = {
          id: createEventId(),
          timestamp,
          turnNumber,
          type: GameEventType.CardEffectResolved,
          payload: {
            cardType: CardType.IronWall,
            teamId: targetTeamId,
            teamName,
            status: 'expired',
          },
          description: `Iron Wall immunity for "${teamName}" has expired after 2 rounds.`,
        }
        events.push(expireEvent)
        return {
          ...eff,
          status: EffectStatus.Expired,
          data: {
            ...eff.data,
            roundsRemaining: 0,
          },
        }
      }
      return {
        ...eff,
        data: {
          ...eff.data,
          roundsRemaining: newRounds,
        },
      }
    }
    return eff
  })

  const newState: GameState = {
    ...state,
    currentTurn: newTurn,
    turnOrderIndex: nextOrderIndex,
    activeEffects: updatedActiveEffects,
    eventHistory: [...state.eventHistory, ...events],
  }

  return {
    success: true,
    state: newState,
    events,
  }
}

/**
 * Assigns a question to the current turn.
 */
export function assignQuestionToTurn(
  turn: TurnState,
  questionId: QuestionId,
): TurnState {
  return {
    ...turn,
    currentQuestionId: questionId,
    phase: TurnPhase.QuestionActive,
  }
}

/**
 * Transitions the current turn to a new phase.
 */
export function updateTurnPhase(
  turn: TurnState,
  targetPhase: TurnPhase,
): { success: true; turn: TurnState } | { success: false; error: string } {
  if (!isValidPhaseTransition(turn.phase, targetPhase)) {
    return {
      success: false,
      error: `Invalid turn phase transition: cannot transition from "${turn.phase}" to "${targetPhase}".`,
    }
  }

  return {
    success: true,
    turn: {
      ...turn,
      phase: targetPhase,
    },
  }
}

/**
 * Completes the active turn and generates a TurnCompleted event.
 */
export function completeTurn(
  state: GameState,
  timestamp: Timestamp = now(),
): { success: true; state: GameState; events: readonly GameEvent[] } | { success: false; error: string } {
  if (!state.currentTurn) {
    return {
      success: false,
      error: 'Cannot complete turn: no turn is currently active.',
    }
  }

  if (state.currentTurn.phase === TurnPhase.TurnComplete) {
    return {
      success: false,
      error: 'Cannot complete turn: current turn is already completed.',
    }
  }

  const turn = state.currentTurn
  const activeTeam = state.teams.find((t) => t.id === turn.activeTeamId)
  const teamName = activeTeam?.name ?? turn.activeTeamId

  const completedTurn: TurnState = {
    ...turn,
    phase: TurnPhase.TurnComplete,
    timer: stopTimer(turn.timer),
  }

  const event: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber: turn.turnNumber,
    type: GameEventType.TurnCompleted,
    payload: {
      turnNumber: turn.turnNumber,
      teamId: turn.activeTeamId,
      teamName,
      judgment: turn.answerJudgment,
      questionId: turn.currentQuestionId,
    },
    description: `Turn ${turn.turnNumber} completed for ${teamName}.`,
  }

  const newState: GameState = {
    ...state,
    currentTurn: completedTurn,
    eventHistory: [...state.eventHistory, event],
  }

  return {
    success: true,
    state: newState,
    events: [event],
  }
}
