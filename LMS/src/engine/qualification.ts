/**
 * Qualification Engine
 *
 * Implements deterministic transition qualifying surviving teams for the final Tiles round.
 *
 * OFFICIAL RULEBOOK SPECIFICATION:
 * "Play continues until only 5 teams are left. Those 5 teams move on to the final Tiles round to decide the winner."
 *
 * DESIGN PRINCIPLES:
 * - Deterministic: Evaluates strictly based on active/surviving team counts against qualificationTarget.
 * - Idempotent: Transition cannot be triggered twice; returns early if already qualified.
 * - Safe Edge Case Handling: If surviving teams drop below qualificationTarget (e.g., in edge cases or small setups),
 *   it safely qualifies all remaining teams while generating a documented event for organizer review.
 * - Phase Transition: Moves GamePhase to Intermission (ready for Tiles round).
 */

import { GameEventType, GamePhase, TeamStatus, TurnPhase } from './types'
import type { GameEvent, GameState, Team, Timestamp } from './types'
import { createEventId, now } from './id-factory'
import { isTeamAlive } from './elimination'
import { stopTimer } from './timer-engine'

export interface QualificationResult {
  readonly qualifies: boolean
  readonly alreadyQualified: boolean
  readonly qualifyingTeams: readonly Team[]
  readonly state: GameState
  readonly events: readonly GameEvent[]
  readonly policyNote?: string
}

/**
 * Gets all currently eligible alive teams (teams with status !== Eliminated and surviving members > 0).
 */
export function getEligibleAliveTeams(state: GameState): Team[] {
  return state.teams.filter(
    (team) => team.status !== TeamStatus.Eliminated && isTeamAlive(team),
  )
}

/**
 * Checks whether the game has already completed the qualification transition.
 */
export function isAlreadyQualified(state: GameState): boolean {
  if (
    state.phase === GamePhase.Intermission ||
    state.phase === GamePhase.Tiles ||
    state.phase === GamePhase.Finished
  ) {
    return true
  }

  // Also verify if teams are already marked Qualified
  const qualifiedTeams = state.teams.filter(
    (t) => t.status === TeamStatus.Qualified,
  )
  return qualifiedTeams.length > 0
}

/**
 * Evaluates whether qualification conditions are met.
 * Condition: Number of eligible alive teams <= state.qualificationTarget.
 */
export function checkQualification(
  state: GameState,
  timestamp: Timestamp = now(),
): QualificationResult {
  // 1. Guard against duplicate / re-triggering
  if (isAlreadyQualified(state)) {
    const qualifyingTeams = state.teams.filter(
      (t) => t.status === TeamStatus.Qualified,
    )
    return {
      qualifies: true,
      alreadyQualified: true,
      qualifyingTeams,
      state,
      events: [],
    }
  }

  const aliveTeams = getEligibleAliveTeams(state)
  const target = state.qualificationTarget

  // 2. Preconditions not met: more teams remain than target
  if (aliveTeams.length > target) {
    return {
      qualifies: false,
      alreadyQualified: false,
      qualifyingTeams: [],
      state,
      events: [],
    }
  }

  // 3. Preconditions met: exactly target teams (or fewer in edge cases)
  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const events: GameEvent[] = []
  let policyNote: string | undefined

  if (aliveTeams.length < target) {
    policyNote = `PROVISIONAL POLICY: Surviving team count (${aliveTeams.length}) is below qualification target (${target}). All ${aliveTeams.length} surviving teams qualify automatically.`
  }

  // Mark all surviving teams as Qualified
  const qualifyingTeamIds = new Set(aliveTeams.map((t) => t.id))

  const newTeams = state.teams.map((team) => {
    if (qualifyingTeamIds.has(team.id)) {
      return {
        ...team,
        status: TeamStatus.Qualified,
      }
    }
    return team
  })

  // If a turn was active and not completed, record its conclusion in event history
  if (state.currentTurn && state.currentTurn.phase !== TurnPhase.TurnComplete) {
    const turn = state.currentTurn
    const activeTeam = state.teams.find((t) => t.id === turn.activeTeamId)
    const teamName = activeTeam?.name ?? turn.activeTeamId
    const turnCompleteEvent: GameEvent = {
      id: createEventId(),
      timestamp,
      turnNumber: turn.turnNumber,
      type: GameEventType.TurnCompleted,
      payload: {
        turnNumber: turn.turnNumber,
        teamId: turn.activeTeamId,
        teamName,
        reason: 'Concluded upon Round 1 qualification',
        judgment: turn.answerJudgment,
        questionId: turn.currentQuestionId,
      },
      description: `Turn ${turn.turnNumber} (${teamName}) concluded upon qualification of final 5 teams.`,
    }
    events.push(turnCompleteEvent)
  }

  // Generate TeamQualified event for each qualifying team
  for (const team of aliveTeams) {
    const qualifiedEvent: GameEvent = {
      id: createEventId(),
      timestamp,
      turnNumber,
      type: GameEventType.TeamQualified,
      payload: {
        teamId: team.id,
        teamName: team.name,
        target,
        remainingTeamsCount: aliveTeams.length,
      },
      description: `Team ${team.name} has qualified for the final Tiles round!`,
    }
    events.push(qualifiedEvent)
  }

  // Generate PhaseChanged event: Round1 -> Intermission
  const phaseEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber,
    type: GameEventType.PhaseChanged,
    payload: {
      fromPhase: state.phase,
      toPhase: GamePhase.Intermission,
      qualifyingTeamCount: aliveTeams.length,
      policyNote,
    },
    description: `Round 1 complete! ${aliveTeams.length} teams qualified. Transitioning to Intermission.`,
  }
  events.push(phaseEvent)

  const qualifyingTeams = newTeams.filter((t) => qualifyingTeamIds.has(t.id))

  const updatedCurrentTurn = state.currentTurn
    ? {
        ...state.currentTurn,
        phase: TurnPhase.TurnComplete,
        timer: stopTimer(state.currentTurn.timer),
      }
    : null

  const newState: GameState = {
    ...state,
    phase: GamePhase.Intermission,
    currentTurn: updatedCurrentTurn,
    teams: newTeams,
    eventHistory: [...state.eventHistory, ...events],
  }

  return {
    qualifies: true,
    alreadyQualified: false,
    qualifyingTeams,
    state: newState,
    events,
    policyNote,
  }
}
