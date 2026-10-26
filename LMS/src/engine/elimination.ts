/**
 * Elimination & Participant State Engine
 *
 * Generic mechanics for participant elimination, revival, and protection.
 *
 * DESIGN PRINCIPLES:
 * - Deterministic & Pure: No direct mutations, returns new immutable state and events.
 * - Invariant Enforcement: Team status is always strictly synchronized with member states.
 * - Duplicate Rejection: Cannot eliminate an already eliminated member; cannot revive an active member.
 * - Protection Honoring: Protected members cannot be eliminated while protected.
 * - Wheel Agnostic: No random selection here; specific member ID must be explicitly passed.
 */

import {
  GameEventType,
  MemberStatus,
  TeamStatus,
} from './types'
import type {
  GameEvent,
  GameState,
  Member,
  MemberId,
  Team,
  Timestamp,
} from './types'
import { createEventId, now } from './id-factory'

export interface EliminationSuccess {
  readonly success: true
  readonly state: GameState
  readonly events: readonly GameEvent[]
  readonly teamEliminated: boolean
  readonly member: Member
}

export interface EliminationFailure {
  readonly success: false
  readonly error: string
}

export type EliminationResult = EliminationSuccess | EliminationFailure

export interface RevivalSuccess {
  readonly success: true
  readonly state: GameState
  readonly events: readonly GameEvent[]
  readonly teamRestored: boolean
  readonly member: Member
}

export interface RevivalFailure {
  readonly success: false
  readonly error: string
}

export type RevivalResult = RevivalSuccess | RevivalFailure

export interface ProtectionSuccess {
  readonly success: true
  readonly state: GameState
  readonly events: readonly GameEvent[]
  readonly member: Member
}

export interface ProtectionFailure {
  readonly success: false
  readonly error: string
}

export type ProtectionResult = ProtectionSuccess | ProtectionFailure

/**
 * Checks if a member is functionally alive (active, revived, or protected).
 */
export function isMemberAlive(member: Member): boolean {
  if (!member) return false
  const status = (member.status || '').toLowerCase()
  return status !== 'eliminated'
}

/**
 * Gets all surviving (non-eliminated) members of a team.
 */
export function getSurvivingMembers(team: Team): Member[] {
  return (team.members || []).filter(isMemberAlive)
}

/**
 * Gets the number of surviving members on a team.
 */
export function getSurvivingMemberCount(team: Team): number {
  return getSurvivingMembers(team).length
}

/**
 * Gets all eliminated members of a team.
 */
export function getEliminatedMembers(team: Team): Member[] {
  return (team.members || []).filter((m) => !isMemberAlive(m))
}

/**
 * Checks if a team has at least one surviving member.
 */
export function isTeamAlive(team: Team): boolean {
  const status = (team.status || '').toLowerCase()
  if (status === 'eliminated') return false
  return getSurvivingMemberCount(team) > 0
}

/**
 * Finds a member and their team across the game state.
 */
export function findMemberAndTeam(
  state: GameState,
  memberId: MemberId,
): { member: Member; team: Team } | null {
  for (const team of state.teams) {
    const member = team.members.find((m) => m.id === memberId)
    if (member) {
      return { member, team }
    }
  }
  return null
}

/**
 * Eliminates a member by ID.
 *
 * Validations:
 * - Member must exist.
 * - Member must not already be eliminated.
 * - Member must not be protected.
 *
 * Invariants maintained:
 * - Member status set to Eliminated.
 * - eliminationCount incremented.
 * - If team has 0 surviving members left, team status updated to Eliminated.
 * - Events created for MemberEliminated (and TeamEliminated if team is out).
 */
export function eliminateMember(
  state: GameState,
  memberId: MemberId,
  reason: string = 'Wrong answer / wheel elimination',
  timestamp: Timestamp = now(),
): EliminationResult {
  const found = findMemberAndTeam(state, memberId)
  if (!found) {
    return {
      success: false,
      error: `Member with ID "${memberId}" not found.`,
    }
  }

  const { member, team } = found

  if (member.status === MemberStatus.Eliminated) {
    return {
      success: false,
      error: `Member "${member.name}" (${member.id}) is already eliminated. Duplicate elimination rejected.`,
    }
  }

  if (member.status === MemberStatus.Protected) {
    return {
      success: false,
      error: `Member "${member.name}" (${member.id}) is protected from elimination.`,
    }
  }

  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const events: GameEvent[] = []

  // Create updated member
  const updatedMember: Member = {
    ...member,
    status: MemberStatus.Eliminated,
    eliminationCount: member.eliminationCount + 1,
  }

  // Update team members
  const updatedMembers = team.members.map((m) =>
    m.id === memberId ? updatedMember : m,
  )

  const survivingCount = updatedMembers.filter(isMemberAlive).length
  const teamIsNowEliminated = survivingCount === 0

  const updatedTeam: Team = {
    ...team,
    members: updatedMembers,
    status: teamIsNowEliminated ? TeamStatus.Eliminated : team.status,
  }

  // Member eliminated event
  const memberElimEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber,
    type: GameEventType.MemberEliminated,
    payload: {
      memberId: member.id,
      memberName: member.name,
      teamId: team.id,
      teamName: team.name,
      reason,
      survivingCount,
    },
    description: `Member ${member.name} (${team.name}) was eliminated. ${survivingCount} member(s) remaining.`,
  }
  events.push(memberElimEvent)

  // Team eliminated event if all members out
  if (teamIsNowEliminated) {
    const teamElimEvent: GameEvent = {
      id: createEventId(),
      timestamp,
      turnNumber,
      type: GameEventType.TeamEliminated,
      payload: {
        teamId: team.id,
        teamName: team.name,
        reason: 'All members eliminated',
      },
      description: `Team ${team.name} has been completely eliminated.`,
    }
    events.push(teamElimEvent)
  }

  // Build new state
  const newTeams = state.teams.map((t) => (t.id === team.id ? updatedTeam : t))

  const newState: GameState = {
    ...state,
    teams: newTeams,
    eventHistory: [...state.eventHistory, ...events],
  }

  return {
    success: true,
    state: newState,
    events,
    teamEliminated: teamIsNowEliminated,
    member: updatedMember,
  }
}

/**
 * Revives a previously eliminated member.
 *
 * Validations:
 * - Member must exist.
 * - Member must currently be eliminated.
 *
 * Invariants maintained:
 * - Member status set to Revived.
 * - revivalCount incremented.
 * - If team was Eliminated, team status restored to Active.
 * - Event created for MemberRevived.
 */
export function reviveMember(
  state: GameState,
  memberId: MemberId,
  reason: string = 'Revival card or effect',
  timestamp: Timestamp = now(),
): RevivalResult {
  const found = findMemberAndTeam(state, memberId)
  if (!found) {
    return {
      success: false,
      error: `Member with ID "${memberId}" not found.`,
    }
  }

  const { member, team } = found

  if (member.status !== MemberStatus.Eliminated) {
    return {
      success: false,
      error: `Member "${member.name}" (${member.id}) is not eliminated (current status: ${member.status}). Only eliminated members can be revived.`,
    }
  }

  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const events: GameEvent[] = []

  const updatedMember: Member = {
    ...member,
    status: MemberStatus.Revived,
    revivalCount: member.revivalCount + 1,
  }

  const updatedMembers = team.members.map((m) =>
    m.id === memberId ? updatedMember : m,
  )

  const wasTeamEliminated = team.status === TeamStatus.Eliminated
  const updatedTeam: Team = {
    ...team,
    members: updatedMembers,
    status: wasTeamEliminated ? TeamStatus.Active : team.status,
  }

  const reviveEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber,
    type: GameEventType.MemberRevived,
    payload: {
      memberId: member.id,
      memberName: member.name,
      teamId: team.id,
      teamName: team.name,
      reason,
      teamRestored: wasTeamEliminated,
    },
    description: `Member ${member.name} (${team.name}) was revived.${wasTeamEliminated ? ` Team ${team.name} restored to Active!` : ''}`,
  }
  events.push(reviveEvent)

  const newTeams = state.teams.map((t) => (t.id === team.id ? updatedTeam : t))

  const newState: GameState = {
    ...state,
    teams: newTeams,
    eventHistory: [...state.eventHistory, ...events],
  }

  return {
    success: true,
    state: newState,
    events,
    teamRestored: wasTeamEliminated,
    member: updatedMember,
  }
}

/**
 * Grants protection to an active member.
 */
export function protectMember(
  state: GameState,
  memberId: MemberId,
  reason: string = 'Protected by card/ability',
  timestamp: Timestamp = now(),
): ProtectionResult {
  const found = findMemberAndTeam(state, memberId)
  if (!found) {
    return {
      success: false,
      error: `Member with ID "${memberId}" not found.`,
    }
  }

  const { member, team } = found

  if (member.status === MemberStatus.Eliminated) {
    return {
      success: false,
      error: `Cannot protect eliminated member "${member.name}".`,
    }
  }

  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const updatedMember: Member = {
    ...member,
    status: MemberStatus.Protected,
  }

  const updatedMembers = team.members.map((m) =>
    m.id === memberId ? updatedMember : m,
  )

  const updatedTeam: Team = {
    ...team,
    members: updatedMembers,
  }

  const protectEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber,
    type: GameEventType.MemberProtected,
    payload: {
      memberId: member.id,
      memberName: member.name,
      teamId: team.id,
      reason,
    },
    description: `Member ${member.name} (${team.name}) is now protected.`,
  }

  const newTeams = state.teams.map((t) => (t.id === team.id ? updatedTeam : t))

  return {
    success: true,
    state: {
      ...state,
      teams: newTeams,
      eventHistory: [...state.eventHistory, protectEvent],
    },
    events: [protectEvent],
    member: updatedMember,
  }
}
