/**
 * Game Constants
 *
 * Centralized configuration values for Last Man Standing 4.0.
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
export const DEFAULT_TIMER_DURATION_MS = 30_000 // 30 seconds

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
