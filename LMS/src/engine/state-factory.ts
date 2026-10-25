/**
 * State Factory
 *
 * Deterministic initial game-state factory for Last Man Standing 4.0.
 *
 * OFFICIAL RULEBOOK CONFIGURATION:
 * - 20 teams
 * - 4 participants per team (80 participants total)
 * - 5 teams qualify for final Tiles round
 *
 * DESIGN PRINCIPLES:
 * - Configurable for testing: Allows arbitrary teamCount, membersPerTeam, and qualificationTarget.
 * - Robust validation: Rejects invalid configurations with clear errors instead of corrupt state.
 * - Framework independent: Pure TypeScript, no browser/DOM dependencies.
 * - Stable & Traceable: Generates consistent IDs and initializes audit log.
 */

import {
  GameEventType,
  GamePhase,
  MemberStatus,
  QuestionDifficulty,
  QuestionDomain,
  TeamStatus,
} from './types'
import type {
  GameEvent,
  GameState,
  Member,
  MemberId,
  QuestionBankStats,
  Team,
  TeamId,
  Timestamp,
} from './types'
import {
  DEFAULT_TIMER_DURATION_MS,
  GAME_SCHEMA_VERSION,
  LOW_POOL_THRESHOLD,
  MEMBERS_PER_TEAM,
  QUALIFICATION_TARGET,
  TOTAL_TEAMS,
} from './constants'
import {
  createEventId,
  createMemberId,
  createTeamId,
  now,
} from './id-factory'

export interface InitialStateOptions {
  /** Optional custom game ID */
  gameId?: string
  /** Number of teams (defaults to 20) */
  teamCount?: number
  /** Number of members per team (defaults to 4) */
  membersPerTeam?: number
  /** Number of teams to qualify (defaults to 5) */
  qualificationTarget?: number
  /** Default timer duration in ms (defaults to 60,000) */
  defaultTimerDurationMs?: number
  /** Active global question domain filter (defaults to 'all') */
  activeDomain?: string
  /** Active global question difficulty filter (defaults to 'all') */
  activeDifficulty?: string
  /** Custom team names (defaults to Team 1, Team 2, ...) */
  teamNames?: string[]
  /** Custom member names grouped by team index */
  memberNamesByTeam?: string[][]
  /** Custom timestamp */
  timestamp?: Timestamp
  /** Deterministic ID generator override (useful for predictable unit tests) */
  customIdGenerator?: {
    teamId?: (index: number) => TeamId
    memberId?: (teamIndex: number, memberIndex: number) => MemberId
  }
}

/**
 * Validates initial state options.
 * Throws a descriptive Error if the configuration is invalid.
 */
export function validateStateOptions(options: InitialStateOptions = {}): void {
  const teamCount = options.teamCount ?? TOTAL_TEAMS
  const membersPerTeam = options.membersPerTeam ?? MEMBERS_PER_TEAM
  const qualificationTarget =
    options.qualificationTarget ?? Math.min(QUALIFICATION_TARGET, teamCount)
  const defaultTimerDurationMs =
    options.defaultTimerDurationMs ?? DEFAULT_TIMER_DURATION_MS

  if (!Number.isInteger(teamCount) || teamCount < 1) {
    throw new Error(
      `Invalid teamCount: ${teamCount}. Must be an integer greater than or equal to 1.`,
    )
  }

  if (!Number.isInteger(membersPerTeam) || membersPerTeam < 1) {
    throw new Error(
      `Invalid membersPerTeam: ${membersPerTeam}. Must be an integer greater than or equal to 1.`,
    )
  }

  if (!Number.isInteger(qualificationTarget) || qualificationTarget < 1) {
    throw new Error(
      `Invalid qualificationTarget: ${qualificationTarget}. Must be an integer greater than or equal to 1.`,
    )
  }

  if (options.qualificationTarget !== undefined && options.qualificationTarget > teamCount) {
    throw new Error(
      `Invalid configuration: qualificationTarget (${options.qualificationTarget}) cannot exceed teamCount (${teamCount}).`,
    )
  }

  if (typeof defaultTimerDurationMs !== 'number' || defaultTimerDurationMs <= 0) {
    throw new Error(
      `Invalid defaultTimerDurationMs: ${defaultTimerDurationMs}. Must be a positive number.`,
    )
  }
}

/**
 * Creates empty question bank statistics.
 */
export function createInitialQuestionBankStats(): QuestionBankStats {
  const availableByDomain: Record<QuestionDomain, number> = {
    [QuestionDomain.AIML]: 0,
    [QuestionDomain.WebDev]: 0,
    [QuestionDomain.CPDSA]: 0,
    [QuestionDomain.Web3]: 0,
    [QuestionDomain.TechTrivia]: 0,
    [QuestionDomain.Cybersecurity]: 0,
  }

  const availableByDifficulty: Record<QuestionDifficulty, number> = {
    [QuestionDifficulty.Easy]: 0,
    [QuestionDifficulty.Medium]: 0,
    [QuestionDifficulty.Hard]: 0,
  }

  return {
    totalQuestions: 0,
    availableByDomain,
    availableByDifficulty,
    consumedCount: 0,
    lowPoolThreshold: LOW_POOL_THRESHOLD,
  }
}

/**
 * Factory that creates a valid, fully initialized initial GameState.
 */
export function createInitialState(options: InitialStateOptions = {}): GameState {
  validateStateOptions(options)

  const teamCount = options.teamCount ?? TOTAL_TEAMS
  const membersPerTeam = options.membersPerTeam ?? MEMBERS_PER_TEAM
  const qualificationTarget =
    options.qualificationTarget ?? Math.min(QUALIFICATION_TARGET, teamCount)
  const defaultTimerDurationMs =
    options.defaultTimerDurationMs ?? DEFAULT_TIMER_DURATION_MS
  const timestamp = options.timestamp ?? now()
  const gameId = options.gameId ?? `game-${crypto.randomUUID()}`

  const teams: Team[] = []
  const turnOrder: TeamId[] = []

  for (let t = 0; t < teamCount; t++) {
    const teamId = options.customIdGenerator?.teamId
      ? options.customIdGenerator.teamId(t)
      : createTeamId()

    const teamName = options.teamNames?.[t] ?? `Team ${t + 1}`

    const members: Member[] = []
    for (let m = 0; m < membersPerTeam; m++) {
      const memberId = options.customIdGenerator?.memberId
        ? options.customIdGenerator.memberId(t, m)
        : createMemberId()

      const memberName =
        options.memberNamesByTeam?.[t]?.[m] ?? `${teamName} - Member ${m + 1}`

      members.push({
        id: memberId,
        name: memberName,
        teamId,
        status: MemberStatus.Active,
        eliminationCount: 0,
        revivalCount: 0,
      })
    }

    teams.push({
      id: teamId,
      name: teamName,
      members,
      status: TeamStatus.Active,
    })

    turnOrder.push(teamId)
  }

  const initialEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber: 0,
    type: GameEventType.GameStarted,
    payload: {
      teamCount,
      membersPerTeam,
      totalParticipants: teamCount * membersPerTeam,
      qualificationTarget,
      defaultTimerDurationMs,
    },
    description: `Game initialized with ${teamCount} teams (${teamCount * membersPerTeam} participants).`,
  }

  return {
    schemaVersion: GAME_SCHEMA_VERSION,
    gameId,
    createdAt: timestamp,
    lastPersistedAt: timestamp,
    phase: GamePhase.Setup,
    currentTurn: null,
    teams,
    turnOrder,
    turnOrderIndex: 0,
    eventHistory: [initialEvent],
    defaultTimerDurationMs,
    activeDomain: options.activeDomain ?? 'all',
    activeDifficulty: options.activeDifficulty ?? 'all',
    qualificationTarget,
    questionBankStats: createInitialQuestionBankStats(),
  }
}
