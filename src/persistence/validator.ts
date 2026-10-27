/**
 * Persistence Validator & Data Integrity Guard
 *
 * Validates GameState and backup envelopes against strict runtime schemas.
 * Ensures malformed, corrupted, or unsupported imports and saved records
 * are rejected before affecting active storage.
 */

import {
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
} from '../engine/types'
import type { GameState } from '../engine/types'
import {
  BACKUP_FORMAT_IDENTIFIER,
  CURRENT_BACKUP_VERSION,
  type BackupValidationResult,
  type GameBackupEnvelope,
} from './types'

export async function computeChecksum(content: unknown): Promise<string> {
  const json = JSON.stringify(content)
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoder = new TextEncoder()
    const data = encoder.encode(json)
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  // Fallback 32-bit FNV-1a hash
  let h = 2166136261
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Validates that an arbitrary object is a structurally valid GameState.
 */
export function validateGameState(data: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = []

  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Game state must be a non-null object.'] }
  }

  const s = data as Partial<GameState>

  if (typeof s.schemaVersion !== 'number') {
    errors.push('Missing or invalid schemaVersion.')
  }
  if (!s.gameId || typeof s.gameId !== 'string') {
    errors.push('Missing or invalid gameId.')
  }
  if (!s.createdAt || typeof s.createdAt !== 'string') {
    errors.push('Missing or invalid createdAt timestamp.')
  }
  if (!s.lastPersistedAt || typeof s.lastPersistedAt !== 'string') {
    errors.push('Missing or invalid lastPersistedAt timestamp.')
  }

  // Phase check
  const validPhases = Object.values(GamePhase)
  if (!s.phase || !validPhases.includes(s.phase)) {
    errors.push(`Invalid game phase "${s.phase}". Expected one of: ${validPhases.join(', ')}.`)
  }

  // Teams check
  if (!Array.isArray(s.teams)) {
    errors.push('Missing or invalid teams array.')
  } else {
    const validTeamStatuses = Object.values(TeamStatus)
    const validMemberStatuses = Object.values(MemberStatus)

    for (let i = 0; i < s.teams.length; i++) {
      const team = s.teams[i]
      if (!team || typeof team !== 'object') {
        errors.push(`Team at index ${i} is not an object.`)
        continue
      }
      if (!team.id || typeof team.id !== 'string') {
        errors.push(`Team at index ${i} has missing or invalid id.`)
      }
      if (!team.name || typeof team.name !== 'string') {
        errors.push(`Team "${team.id || i}" has missing or invalid name.`)
      }
      if (!validTeamStatuses.includes(team.status)) {
        errors.push(`Team "${team.id || i}" has invalid status "${team.status}".`)
      }

      // Members check
      if (!Array.isArray(team.members)) {
        errors.push(`Team "${team.id || i}" has missing or invalid members array.`)
      } else {
        for (let m = 0; m < team.members.length; m++) {
          const member = team.members[m]
          if (!member || typeof member !== 'object') {
            errors.push(`Member ${m} on team "${team.id}" is not an object.`)
            continue
          }
          if (!member.id || typeof member.id !== 'string') {
            errors.push(`Member ${m} on team "${team.id}" has invalid id.`)
          }
          if (!validMemberStatuses.includes(member.status)) {
            errors.push(
              `Member "${member.name || member.id}" has invalid status "${member.status}".`,
            )
          }
        }
      }
    }
  }

  // Turn order check
  if (!Array.isArray(s.turnOrder)) {
    errors.push('Missing or invalid turnOrder array.')
  }
  if (typeof s.turnOrderIndex !== 'number' || s.turnOrderIndex < 0) {
    errors.push('Missing or invalid turnOrderIndex.')
  }

  // Current turn check
  if (s.currentTurn !== null && s.currentTurn !== undefined) {
    if (typeof s.currentTurn !== 'object') {
      errors.push('currentTurn must be null or an object.')
    } else {
      const t = s.currentTurn
      if (typeof t.turnNumber !== 'number') {
        errors.push('currentTurn.turnNumber must be a number.')
      }
      if (!t.activeTeamId || typeof t.activeTeamId !== 'string') {
        errors.push('currentTurn.activeTeamId must be a valid string.')
      }
      const validTurnPhases = Object.values(TurnPhase)
      if (!validTurnPhases.includes(t.phase)) {
        errors.push(`currentTurn.phase "${t.phase}" is invalid.`)
      }
      if (!t.timer || typeof t.timer !== 'object') {
        errors.push('currentTurn.timer must be an object.')
      }
    }
  }

  // Event history check
  if (!Array.isArray(s.eventHistory)) {
    errors.push('Missing or invalid eventHistory array.')
  } else {
    for (let e = 0; e < s.eventHistory.length; e++) {
      const event = s.eventHistory[e]
      if (!event || typeof event !== 'object' || !event.id || !event.type) {
        errors.push(`Malformed event at index ${e} in event history.`)
        break
      }
    }
  }

  // Qualification target check
  if (typeof s.qualificationTarget !== 'number' || s.qualificationTarget <= 0) {
    errors.push('qualificationTarget must be a positive number.')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

/**
 * Validates a game backup envelope (format, version, checksum, and nested GameState).
 */
export async function validateBackupEnvelope(data: unknown): Promise<BackupValidationResult> {
  const errors: string[] = []

  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Backup content must be a JSON object.'] }
  }

  const env = data as Partial<GameBackupEnvelope>

  if (env.format !== BACKUP_FORMAT_IDENTIFIER) {
    errors.push(
      `Unsupported backup format "${env.format}". Expected "${BACKUP_FORMAT_IDENTIFIER}".`,
    )
  }

  if (env.version !== CURRENT_BACKUP_VERSION) {
    errors.push(
      `Unsupported backup schema version "${env.version}". Expected version ${CURRENT_BACKUP_VERSION}.`,
    )
  }

  if (!env.exportedAt || typeof env.exportedAt !== 'string') {
    errors.push('Backup missing valid exportedAt timestamp.')
  }

  if (!env.checksum || typeof env.checksum !== 'string') {
    errors.push('Backup missing integrity checksum.')
  }

  if (!env.data) {
    errors.push('Backup contains no game data payload.')
    return { valid: false, errors }
  }

  // Validate state payload
  const stateVal = validateGameState(env.data)
  for (const err of stateVal.errors) {
    errors.push(`Data payload error: ${err}`)
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  // Verify checksum integrity
  const expectedChecksum = await computeChecksum(env.data)
  if (env.checksum !== expectedChecksum) {
    errors.push(
      'Backup checksum verification failed! File may be corrupted, truncated, or tampered with.',
    )
    return { valid: false, errors }
  }

  return {
    valid: true,
    errors: [],
    envelope: env as GameBackupEnvelope,
  }
}
