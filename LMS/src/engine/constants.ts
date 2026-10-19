/**
 * Game Constants
 *
 * Centralized configuration values for Last Man Standing 4.0.
 * These should be adjustable during setup but immutable during gameplay.
 */

/** Number of teams in the competition */
export const TOTAL_TEAMS = 20

/** Number of members per team */
export const MEMBERS_PER_TEAM = 4

/** Total initial participants */
export const TOTAL_PARTICIPANTS = TOTAL_TEAMS * MEMBERS_PER_TEAM // 80

/** Number of teams that qualify for the Tiles round */
export const QUALIFICATION_TARGET = 5

/** Default question timer duration in milliseconds */
export const DEFAULT_TIMER_DURATION_MS = 60_000 // 60 seconds

/** Extra Time card bonus in milliseconds */
export const EXTRA_TIME_BONUS_MS = 60_000 // 60 seconds

/** Steal Time: reduced duration for the target team in milliseconds */
export const STEAL_TIME_TARGET_MS = 10_000 // 10 seconds

/** Steal Time: bonus for the source team in milliseconds */
export const STEAL_TIME_SOURCE_BONUS_MS = 60_000 // 60 seconds

/** Iron Wall: number of rounds of immunity */
export const IRON_WALL_DURATION_ROUNDS = 2

/** Momentum: number of consecutive correct answers needed after trigger */
export const MOMENTUM_REQUIRED_STREAK = 2

/** Game schema version for migration/compatibility checks */
export const GAME_SCHEMA_VERSION = 1

/** BroadcastChannel name for window synchronization */
export const BROADCAST_CHANNEL_NAME = 'lms4-sync'

/** IndexedDB database name */
export const INDEXEDDB_NAME = 'lms4-game'

/** IndexedDB version */
export const INDEXEDDB_VERSION = 1

/** Low question pool warning threshold */
export const LOW_POOL_THRESHOLD = 10

/** Maximum cards per team per question */
export const MAX_CARDS_PER_TURN = 1

/**
 * Initial card distribution per team.
 * Each team gets exactly one card of each tier.
 * The specific card type within each tier is assigned during setup.
 */
export const INITIAL_CARDS_PER_TEAM = {
  green: 1,
  blue: 1,
  red: 1,
} as const
