/**
 * Backup and Restore Manager
 *
 * Implements export and import of complete game backups as JSON:
 * - Generates verifiable SHA-256 integrity checksum.
 * - Strict schema validation on import before touching active storage.
 * - Rejects malformed, unsupported, or corrupted backups with descriptive errors.
 */

import type { GameState } from '../engine/types'
import { now } from '../engine/id-factory'
import {
  BACKUP_FORMAT_IDENTIFIER,
  CURRENT_BACKUP_VERSION,
  type GameBackupEnvelope,
} from './types'
import { computeChecksum, validateBackupEnvelope } from './validator'

export interface ImportBackupSuccess {
  readonly success: true
  readonly envelope: GameBackupEnvelope
  readonly state: GameState
}

export interface ImportBackupFailure {
  readonly success: false
  readonly errors: readonly string[]
}

export type ImportBackupResult = ImportBackupSuccess | ImportBackupFailure

/**
 * Serializes the current GameState into a verified JSON backup string.
 */
export async function exportGameBackup(
  state: GameState,
  revision = 1,
  appVersion = '4.0',
): Promise<string> {
  const checksum = await computeChecksum(state)

  const envelope: GameBackupEnvelope = {
    format: BACKUP_FORMAT_IDENTIFIER,
    version: CURRENT_BACKUP_VERSION,
    exportedAt: now(),
    appVersion,
    gameId: state.gameId,
    revision,
    checksum,
    data: state,
  }

  return JSON.stringify(envelope, null, 2)
}

/**
 * Parses and strictly validates a JSON backup string without mutating storage.
 */
export async function importGameBackup(jsonString: string): Promise<ImportBackupResult> {
  if (!jsonString || typeof jsonString !== 'string' || jsonString.trim().length === 0) {
    return {
      success: false,
      errors: ['Import data is empty or invalid.'],
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonString)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      errors: [`Malformed backup JSON: ${msg}`],
    }
  }

  const validation = await validateBackupEnvelope(parsed)
  if (!validation.valid || !validation.envelope) {
    return {
      success: false,
      errors: validation.errors,
    }
  }

  return {
    success: true,
    envelope: validation.envelope,
    state: validation.envelope.data,
  }
}
