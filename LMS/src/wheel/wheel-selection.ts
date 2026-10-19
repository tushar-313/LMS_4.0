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
 * - If no eligible member exists, returns a clear failure — never fabricates.
 * - This module does NOT eliminate the selected member. The organiser must confirm.
 * - Selection result is separate from animation concerns.
 */

import { MemberStatus } from '../engine/types'
import type {
  GameState,
  Member,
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
 */
export function getEligibleMembersForWheel(team: Team): Member[] {
  return team.members.filter((member) => {
    if (member.status === MemberStatus.Eliminated) return false
    if (member.status === MemberStatus.Protected) return false
    return true
  })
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

  const eligible = getEligibleMembersForWheel(team)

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
