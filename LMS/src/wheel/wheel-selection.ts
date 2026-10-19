/**
 * Wheel Selection — Random Participant Selection
 *
 * Implements the "Spin the Wheel" mechanic: randomly selects one eligible,
 * non-eliminated member of the current team.
 *
 * DESIGN PRINCIPLES:
 * - Random source is injectable for deterministic testing.
 * - Selection is uniform among eligible members.
 * - Protected members are excluded from the pool.
 * - Members shielded by active card effects are excluded.
 * - If no eligible member exists, returns a clear failure — never fabricates.
 * - This module does NOT eliminate the selected member. The organiser must confirm.
 * - Selection result is separate from animation concerns.
 */

import { CardType, EffectStatus, MemberStatus } from '../engine/types'
import type {
  ActiveEffect,
  GameState,
  Member,
  MemberId,
  Team,
  TeamId,
} from '../engine/types'

// ─── Types ──────────────────────────────────────────────────────────────────

export interface WheelSelectionResult {
  readonly success: true
  readonly selectedMember: Member
  readonly eligibleMembers: Member[]
  readonly teamId: TeamId
}

export interface WheelSelectionFailure {
  readonly success: false
  readonly error: string
  readonly teamId: TeamId
}

export type WheelResult = WheelSelectionResult | WheelSelectionFailure

/** Injectable random source: returns a number in [0, 1) */
export type WheelRandomSource = () => number

// ─── Eligibility ────────────────────────────────────────────────────────────

/**
 * Gets all members of a team who are eligible for wheel elimination.
 * Excludes:
 * - Already eliminated members
 * - Protected members (MemberStatus.Protected)
 * - Members protected by active ProtectOne effects for the current turn
 */
export function getEligibleMembersForWheel(
  team: Team,
  activeEffects: ActiveEffect[],
  _currentTurnNumber?: number,
): Member[] {
  // Collect member IDs protected by active ProtectOne effects
  const protectedByCardIds = new Set<string>()
  for (const effect of activeEffects) {
    if (
      effect.cardType === CardType.ProtectOne &&
      effect.sourceTeamId === team.id &&
      (effect.status === EffectStatus.InProgress || effect.status === EffectStatus.Pending)
    ) {
      const data = effect.data as { kind: string; protectedMemberId?: MemberId }
      if (data.kind === 'protect_one' && data.protectedMemberId) {
        protectedByCardIds.add(data.protectedMemberId)
      }
    }
  }

  return team.members.filter((member) => {
    // Must not be eliminated
    if (member.status === MemberStatus.Eliminated) return false
    // Must not be protected
    if (member.status === MemberStatus.Protected) return false
    // Must not be protected by a card effect
    if (protectedByCardIds.has(member.id)) return false
    return true
  })
}

/**
 * Checks if the team is shielded (Shield card active) for the current turn.
 */
export function isTeamShieldedThisTurn(
  state: GameState,
  teamId: TeamId,
): boolean {
  const turnNumber = state.currentTurn?.turnNumber
  if (turnNumber === undefined) return false

  return state.activeEffects.some(
    (e) =>
      e.cardType === CardType.Shield &&
      e.sourceTeamId === teamId &&
      e.createdAtTurn === turnNumber &&
      (e.status === EffectStatus.InProgress || e.status === EffectStatus.Pending),
  )
}

/**
 * Checks if the Sacrifice card is active for the team on this turn,
 * meaning the team chooses which member is eliminated instead of the wheel.
 */
export function isSacrificeActive(
  state: GameState,
  teamId: TeamId,
): boolean {
  const turnNumber = state.currentTurn?.turnNumber
  if (turnNumber === undefined) return false

  return state.activeEffects.some(
    (e) =>
      e.cardType === CardType.Sacrifice &&
      e.sourceTeamId === teamId &&
      e.createdAtTurn === turnNumber &&
      (e.status === EffectStatus.InProgress || e.status === EffectStatus.Pending),
  )
}

// ─── Spin the Wheel ─────────────────────────────────────────────────────────

/**
 * Randomly selects one eligible member from the specified team.
 *
 * @param state - Current game state
 * @param teamId - The team whose member should be selected
 * @param randomSource - Injectable random source (defaults to Math.random)
 * @returns WheelResult with the selected member, or a failure with an explanation
 */
export function spinWheel(
  state: GameState,
  teamId: TeamId,
  randomSource: WheelRandomSource = Math.random,
): WheelResult {
  const team = state.teams.find((t) => t.id === teamId)
  if (!team) {
    return {
      success: false,
      error: `Team "${teamId}" not found.`,
      teamId,
    }
  }

  // Check Shield — no elimination when shielded
  if (isTeamShieldedThisTurn(state, teamId)) {
    return {
      success: false,
      error: `Team "${team.name}" is protected by Shield this turn. No elimination occurs.`,
      teamId,
    }
  }

  // Check Sacrifice — the team chooses, not the wheel
  if (isSacrificeActive(state, teamId)) {
    return {
      success: false,
      error: `Sacrifice card is active for team "${team.name}". The team chooses which member is eliminated instead of the wheel.`,
      teamId,
    }
  }

  const eligible = getEligibleMembersForWheel(
    team,
    state.activeEffects,
    state.currentTurn?.turnNumber,
  )

  if (eligible.length === 0) {
    return {
      success: false,
      error: `No eligible members for elimination on team "${team.name}". All members are either eliminated or protected.`,
      teamId,
    }
  }

  const index = Math.floor(randomSource() * eligible.length)
  const selected = eligible[index]!

  return {
    success: true,
    selectedMember: selected,
    eligibleMembers: eligible,
    teamId,
  }
}

// ─── Pending Result Persistence Across Refreshes ────────────────────────────

const PENDING_WHEEL_STORAGE_PREFIX = 'lms_pending_wheel_'
const inMemoryWheelStore = new Map<string, Member>()

export function savePendingWheelResult(
  gameId: string,
  turnNumber: number,
  member: Member,
): void {
  const key = `${PENDING_WHEEL_STORAGE_PREFIX}${gameId}_${turnNumber}`
  inMemoryWheelStore.set(key, member)
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(member))
    }
  } catch {
    // Ignore storage quota or access errors
  }
}

export function getPendingWheelResult(
  gameId: string,
  turnNumber: number,
): Member | null {
  const key = `${PENDING_WHEEL_STORAGE_PREFIX}${gameId}_${turnNumber}`
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(key)
      if (val) {
        return JSON.parse(val) as Member
      }
    }
  } catch {
    // Ignore parse errors
  }
  return inMemoryWheelStore.get(key) ?? null
}

export function clearPendingWheelResult(
  gameId: string,
  turnNumber: number,
): void {
  const key = `${PENDING_WHEEL_STORAGE_PREFIX}${gameId}_${turnNumber}`
  inMemoryWheelStore.delete(key)
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore errors
  }
}

