/**
 * Turn Manager
 *
 * Implements the turn rotation, phase progression, and question lifecycle.
 *
 * DESIGN PRINCIPLES:
 * - Deterministic, circular turn rotation across all active, non-eliminated teams.
 * - Teams whose members are all eliminated are NEVER given a turn.
 * - State immutability: returns new state objects without mutating the incoming state.
 * - Granular phase transitions prevent invalid state leaps.
 * - Comprehensive event generation for the audit log.
 */

import {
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
import { DEFAULT_TIMER_DURATION_MS } from './constants'

// ─── Turn Order & Eligibility ───────────────────────────────────────────────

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
    TurnPhase.TurnComplete,
  ],
  [TurnPhase.QuestionActive]: [
    TurnPhase.AwaitingJudgment,
    TurnPhase.TimerExpired,
    TurnPhase.AnswerCorrect,
    TurnPhase.AnswerWrong,
    TurnPhase.TurnComplete,
  ],
  [TurnPhase.AwaitingJudgment]: [
    TurnPhase.AnswerCorrect,
    TurnPhase.AnswerWrong,
    TurnPhase.QuestionActive,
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
    TurnPhase.QuestionActive,
  ],
  [TurnPhase.AnswerWrong]: [
    TurnPhase.EliminationPending,
    TurnPhase.TurnComplete,
    TurnPhase.QuestionActive,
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
  return allowed ? allowed.includes(targetPhase) : false
}

/**
 * Gets all teams that are eligible to take a turn in Round 1.
 * Must be Active, Alive (at least 1 non-eliminated member), and not Qualified.
 */
export function getTurnEligibleTeams(state: GameState): Team[] {
  return state.teams.filter((t) => {
    const s = (t.status || '').toLowerCase()
    if (s === TeamStatus.Eliminated.toLowerCase() || s === 'eliminated') return false
    return isTeamAlive(t)
  })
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
    if (!team || !isTeamAlive(team)) {
      return {
        success: false,
        error: `Team "${preferredTeamId}" has all members eliminated and cannot take a turn.`,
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

  const activeTeamCheck = state.teams.find((t) => t.id === targetTeamId)
  if (!activeTeamCheck || !isTeamAlive(activeTeamCheck)) {
    return {
      success: false,
      error: `Cannot start turn for team "${targetTeamId}": all members are eliminated.`,
    }
  }

  const turnNumber = (state.currentTurn?.turnNumber ?? 0) + 1
  const timerDurationMs = DEFAULT_TIMER_DURATION_MS

  const hasPassedQuestion = Boolean(state.pendingPassedQuestionId)
  const newTurn: TurnState = {
    turnNumber,
    activeTeamId: targetTeamId,
    phase: TurnPhase.PreQuestion,
    currentQuestionId: state.pendingPassedQuestionId ?? null,
    secondQuestionId: null,
    questionRevealed: false,
    timer: createTimerState(timerDurationMs),
    submittedAnswer: null,
    answerJudgment: null,
    turnQuestionResults: [],
    isPassedTurn: hasPassedQuestion,
    passedFromTeamId: state.pendingPassedFromTeamId ?? null,
    passedFromTeamName: state.pendingPassedFromTeamName ?? null,
    passedQuestionId: state.pendingPassedQuestionId ?? null,
    activeQuestionIndex: hasPassedQuestion ? 1 : undefined,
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
      isPassedTurn: hasPassedQuestion,
      passedFromTeamName: state.pendingPassedFromTeamName ?? null,
    },
    description: hasPassedQuestion
      ? `Turn ${turnNumber} started for ${teamName} (Question passed from ${state.pendingPassedFromTeamName ?? 'previous team'}).`
      : `Turn ${turnNumber} started for ${teamName}.`,
  }

  // Advance index for the subsequent turn (next in sequence)
  const nextOrderIndex = (targetIndex + 1) % state.turnOrder.length

  const events: GameEvent[] = [turnStartedEvent]

  const newState: GameState = {
    ...state,
    defaultTimerDurationMs: DEFAULT_TIMER_DURATION_MS,
    currentTurn: newTurn,
    turnOrderIndex: nextOrderIndex,
    pendingPassedQuestionId: null,
    pendingPassedFromTeamId: null,
    pendingPassedFromTeamName: null,
    eventHistory: [...state.eventHistory, ...events],
  }

  return {
    success: true,
    state: newState,
    events,
  }
}

/**
 * Assigns a question to the current turn (kept hidden until displayed).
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
 * Displays the question, reveals it to the team, and activates the question phase.
 */
export function displayQuestionOnTurn(
  turn: TurnState,
  questionId?: QuestionId,
): TurnState {
  return {
    ...turn,
    currentQuestionId: questionId ?? turn.currentQuestionId,
    questionRevealed: true,
    phase: TurnPhase.QuestionActive,
  }
}

/**
 * Displays two questions simultaneously on the same screen.
 */
export function displayTwoQuestionsOnTurn(
  turn: TurnState,
  firstQuestionId: QuestionId,
  secondQuestionId: QuestionId,
): TurnState {
  return {
    ...turn,
    currentQuestionId: firstQuestionId,
    secondQuestionId,
    questionRevealed: true,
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

/**
 * Skips the current turn and question, and immediately moves to the next eligible team.
 * Never gives a turn to a team with all members eliminated.
 */
export function skipTurn(
  state: GameState,
  timestamp: Timestamp = now(),
): { success: true; state: GameState; events: readonly GameEvent[] } | { success: false; error: string } {
  if (!state.currentTurn) {
    return {
      success: false,
      error: 'Cannot skip turn: no turn is currently active.',
    }
  }

  const currentTurn = state.currentTurn
  const currentTeam = state.teams.find((t) => t.id === currentTurn.activeTeamId)
  const currentTeamName = currentTeam?.name ?? currentTurn.activeTeamId

  const events: GameEvent[] = []

  // Record question skipped event
  if (currentTurn.currentQuestionId) {
    events.push({
      id: createEventId(),
      timestamp,
      turnNumber: currentTurn.turnNumber,
      type: GameEventType.QuestionSkipped,
      payload: {
        questionId: currentTurn.currentQuestionId,
        skippedQuestionId: currentTurn.currentQuestionId,
        secondQuestionId: currentTurn.secondQuestionId,
        teamId: currentTurn.activeTeamId,
      },
      description: `Question ${currentTurn.currentQuestionId} was skipped.`,
    })
  }

  // Record turn skipped event
  events.push({
    id: createEventId(),
    timestamp,
    turnNumber: currentTurn.turnNumber,
    type: GameEventType.TurnSkipped,
    payload: {
      turnNumber: currentTurn.turnNumber,
      teamId: currentTurn.activeTeamId,
      teamName: currentTeamName,
    },
    description: `Turn ${currentTurn.turnNumber} for ${currentTeamName} was skipped by organiser.`,
  })

  // Close out current turn
  const closedTurn: TurnState = {
    ...currentTurn,
    phase: TurnPhase.TurnComplete,
    timer: stopTimer(currentTurn.timer),
  }

  const stateWithTurnClosed: GameState = {
    ...state,
    currentTurn: closedTurn,
    eventHistory: [...state.eventHistory, ...events],
  }

  // Find next eligible team starting after current turn team
  const next = findNextEligibleTeam(stateWithTurnClosed, state.turnOrderIndex)
  if (!next) {
    return {
      success: true,
      state: stateWithTurnClosed,
      events,
    }
  }

  // Start new turn for the next eligible team immediately
  const startResult = startTurn(stateWithTurnClosed, next.teamId, timestamp)
  if (!startResult.success) {
    return {
      success: true,
      state: stateWithTurnClosed,
      events,
    }
  }

  return {
    success: true,
    state: startResult.state,
    events: [...events, ...startResult.events],
  }
}

/**
 * Passes the current question to the next eligible team.
 * The current team completes their turn safely with NO elimination.
 * The next team receives this question as question 1, plus their own question as question 2.
 */
export function passTurn(
  state: GameState,
  timestamp: Timestamp = now(),
): { success: true; state: GameState; events: readonly GameEvent[] } | { success: false; error: string } {
  if (state.phase !== GamePhase.Round1) {
    return {
      success: false,
      error: `Cannot pass turn while game is in phase "${state.phase}".`,
    }
  }

  if (!state.currentTurn) {
    return {
      success: false,
      error: 'Cannot pass turn: no turn is currently active.',
    }
  }

  const currentTurn = state.currentTurn
  const currentTeam = state.teams.find((t) => t.id === currentTurn.activeTeamId)
  const currentTeamName = currentTeam?.name ?? currentTurn.activeTeamId
  const questionIdToPass = currentTurn.currentQuestionId

  if (!questionIdToPass) {
    return {
      success: false,
      error: 'Cannot pass turn: no question has been assigned to this turn yet.',
    }
  }

  const events: GameEvent[] = []

  // Record question passed event
  events.push({
    id: createEventId(),
    timestamp,
    turnNumber: currentTurn.turnNumber,
    type: GameEventType.QuestionPassed,
    payload: {
      questionId: questionIdToPass,
      passedFromTeamId: currentTurn.activeTeamId,
      passedFromTeamName: currentTeamName,
    },
    description: `Question ${questionIdToPass} was passed by ${currentTeamName} to the next team with no elimination.`,
  })

  // Record turn passed event
  events.push({
    id: createEventId(),
    timestamp,
    turnNumber: currentTurn.turnNumber,
    type: GameEventType.TurnPassed,
    payload: {
      turnNumber: currentTurn.turnNumber,
      teamId: currentTurn.activeTeamId,
      teamName: currentTeamName,
      passedQuestionId: questionIdToPass,
    },
    description: `Turn ${currentTurn.turnNumber} for ${currentTeamName} passed question to next team. No elimination for ${currentTeamName}.`,
  })

  // Close out current turn with NO elimination
  const closedTurn: TurnState = {
    ...currentTurn,
    phase: TurnPhase.TurnComplete,
    timer: stopTimer(currentTurn.timer),
    answerJudgment: null,
  }

  const stateWithTurnClosed: GameState = {
    ...state,
    currentTurn: closedTurn,
    pendingPassedQuestionId: questionIdToPass,
    pendingPassedFromTeamId: currentTurn.activeTeamId,
    pendingPassedFromTeamName: currentTeamName,
    eventHistory: [...state.eventHistory, ...events],
  }

  // Find next eligible team starting after current turn team
  const next = findNextEligibleTeam(stateWithTurnClosed, state.turnOrderIndex)
  if (!next) {
    return {
      success: true,
      state: stateWithTurnClosed,
      events,
    }
  }

  // Start new turn for the next eligible team immediately with the passed question!
  const startResult = startTurn(stateWithTurnClosed, next.teamId, timestamp)
  if (!startResult.success) {
    return {
      success: true,
      state: stateWithTurnClosed,
      events,
    }
  }

  return {
    success: true,
    state: startResult.state,
    events: [...events, ...startResult.events],
  }
}
