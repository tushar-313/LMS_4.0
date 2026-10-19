/**
 * Persistence & Recovery Types
 *
 * Defines contracts for IndexedDB storage, optimistic concurrency,
 * backup serialization, and game session recovery.
 */

import type { GamePhase, GameState, Timestamp } from '../engine/types'

export const BACKUP_FORMAT_IDENTIFIER = 'lms_backup' as const
export const CURRENT_BACKUP_VERSION = 1
export const DB_NAME = 'lms_control_system_db'
export const DB_VERSION = 1

export interface SavedGameRecord {
  readonly gameId: string
  readonly schemaVersion: number
  /** Monotonically increasing revision counter (1, 2, 3...) */
  readonly revision: number
  readonly savedAt: Timestamp
  readonly state: GameState
}

export interface ActiveGamePointer {
  readonly id: 'current'
  readonly gameId: string
  readonly revision: number
  readonly updatedAt: Timestamp
}

export interface SavedGameSummary {
  readonly exists: boolean
  readonly gameId?: string
  readonly revision?: number
  readonly savedAt?: Timestamp
  readonly phase?: GamePhase
  readonly turnNumber?: number
  readonly activeTeamId?: string
  readonly activeTeamName?: string
  readonly totalTeams?: number
  readonly aliveTeamsCount?: number
  readonly qualifiedTeamsCount?: number
  readonly eventCount?: number
}

export interface GameBackupEnvelope {
  readonly format: typeof BACKUP_FORMAT_IDENTIFIER
  readonly version: number
  readonly exportedAt: Timestamp
  readonly appVersion: string
  readonly gameId: string
  readonly revision: number
  readonly checksum: string
  readonly data: GameState
}

export interface SaveResultSuccess {
  readonly success: true
  readonly record: SavedGameRecord
  readonly state: GameState
}

export interface SaveResultFailure {
  readonly success: false
  readonly error: string
  readonly conflict?: boolean
  readonly currentRevision?: number
}

export type SaveResult = SaveResultSuccess | SaveResultFailure

export interface LoadResultSuccess {
  readonly success: true
  readonly record: SavedGameRecord
  readonly state: GameState
}

export interface LoadResultFailure {
  readonly success: false
  readonly error: string
  readonly notFound?: boolean
  readonly corrupted?: boolean
}

export type LoadResult = LoadResultSuccess | LoadResultFailure

export interface BackupValidationResult {
  readonly valid: boolean
  readonly errors: readonly string[]
  readonly envelope?: GameBackupEnvelope
}
