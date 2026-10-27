/**
 * IndexedDB Storage Engine (via idb)
 *
 * Implements transactional, atomic local storage for LMS 4.0:
 * - Atomic write transactions with optimistic revision concurrency check.
 * - Stores complete GameState snapshots and active game pointers.
 * - Non-destructive: failure leaves existing state completely untouched.
 */

import { openDB, type IDBPDatabase } from 'idb'
import type { GameState, Member, Team } from '../engine/types'
import { now } from '../engine/id-factory'
import {
  DB_NAME,
  DB_VERSION,
  type ActiveGamePointer,
  type LoadResult,
  type SavedGameRecord,
  type SavedGameSummary,
  type SaveResult,
} from './types'
import { validateGameState } from './validator'

interface LMSDBSchema {
  games: {
    key: string
    value: SavedGameRecord
    indexes: { by_saved_at: string }
  }
  meta: {
    key: string
    value: ActiveGamePointer
  }
}

let dbInstance: IDBPDatabase<LMSDBSchema> | null = null

/**
 * Opens or returns the cached IndexedDB database connection.
 */
export async function getLMSDatabase(
  dbName = DB_NAME,
  dbVersion = DB_VERSION,
): Promise<IDBPDatabase<LMSDBSchema>> {
  if (dbInstance && dbInstance.name === dbName) {
    return dbInstance
  }

  dbInstance = await openDB<LMSDBSchema>(dbName, dbVersion, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('games')) {
        const gameStore = db.createObjectStore('games', { keyPath: 'gameId' })
        gameStore.createIndex('by_saved_at', 'savedAt')
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'id' })
      }
    },
    blocked() {
      console.warn('[LMS DB] Database upgrade blocked by another connection.')
    },
    blocking() {
      if (dbInstance) {
        dbInstance.close()
        dbInstance = null
      }
    },
    terminated() {
      dbInstance = null
    },
  })

  // Invalidate cached connection on close or versionchange
  dbInstance.onclose = () => {
    dbInstance = null
  }
  dbInstance.onversionchange = () => {
    if (dbInstance) {
      dbInstance.close()
      dbInstance = null
    }
  }

  return dbInstance
}

/**
 * Closes the cached database connection (useful for tests and resets).
 */
export async function closeLMSDatabase(): Promise<void> {
  if (dbInstance) {
    dbInstance.close()
    dbInstance = null
  }
}

/**
 * Detects whether a valid saved game exists in IndexedDB and returns high-level summary.
 */
export async function detectSavedGame(dbName = DB_NAME): Promise<SavedGameSummary> {
  try {
    const db = await getLMSDatabase(dbName)
    const pointer = await db.get('meta', 'current')

    if (!pointer) {
      return { exists: false }
    }

    const record = await db.get('games', pointer.gameId)
    if (!record || !record.state) {
      return { exists: false }
    }

    const s: GameState = record.state
    const activeTeam = s.currentTurn
      ? s.teams.find((t: Team) => t.id === s.currentTurn?.activeTeamId)
      : null

    const aliveTeams = s.teams.filter((t: Team) =>
      t.members.some((m: Member) => m.status !== 'eliminated'),
    )
    const qualifiedTeams = s.teams.filter((t: Team) => t.status === 'qualified')

    return {
      exists: true,
      gameId: record.gameId,
      revision: record.revision,
      savedAt: record.savedAt,
      phase: s.phase,
      turnNumber: s.currentTurn?.turnNumber,
      activeTeamId: s.currentTurn?.activeTeamId,
      activeTeamName: activeTeam?.name,
      totalTeams: s.teams.length,
      aliveTeamsCount: aliveTeams.length,
      qualifiedTeamsCount: qualifiedTeams.length,
      eventCount: s.eventHistory.length,
    }
  } catch {
    return { exists: false }
  }
}

/**
 * Saves a GameState to IndexedDB with optimistic concurrency control.
 *
 * @param state Complete GameState to persist.
 * @param expectedRevision If specified, checks that current stored revision equals this.
 * @param timestamp Optional timestamp (defaults to now()).
 */
export async function saveGameState(
  state: GameState,
  expectedRevision?: number,
  timestamp: string = now(),
  dbName = DB_NAME,
): Promise<SaveResult> {
  // Validate state integrity before persisting
  const validation = validateGameState(state)
  if (!validation.valid) {
    return {
      success: false,
      error: `Cannot save invalid game state: ${validation.errors.join('; ')}`,
    }
  }

  try {
    const db = await getLMSDatabase(dbName)
    const tx = db.transaction(['games', 'meta'], 'readwrite')

    const gameStore = tx.objectStore('games')
    const metaStore = tx.objectStore('meta')

    // Read existing record to check revision and compute next revision
    const existing = await gameStore.get(state.gameId)

    if (existing) {
      if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
        try {
          tx.abort()
        } catch {
          // Ignore if transaction already closed or aborted
        }
        await tx.done.catch(() => {})
        return {
          success: false,
          error: `Concurrency conflict: expected revision ${expectedRevision}, but database has revision ${existing.revision}. Action rejected to prevent state corruption.`,
          conflict: true,
          currentRevision: existing.revision,
        }
      }
    }

    const nextRevision = (existing?.revision ?? 0) + 1

    const stateToSave: GameState = {
      ...state,
      lastPersistedAt: timestamp,
    }

    const record: SavedGameRecord = {
      gameId: stateToSave.gameId,
      schemaVersion: stateToSave.schemaVersion,
      revision: nextRevision,
      savedAt: timestamp,
      state: stateToSave,
    }

    const pointer: ActiveGamePointer = {
      id: 'current',
      gameId: stateToSave.gameId,
      revision: nextRevision,
      updatedAt: timestamp,
    }

    await gameStore.put(record)
    await metaStore.put(pointer)
    await tx.done

    return {
      success: true,
      record,
      state: stateToSave,
    }
  } catch (err) {
    if (err instanceof Error && (err.name === 'InvalidStateError' || err.name === 'TransactionInactiveError')) {
      dbInstance = null
    }
    const message = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: `IndexedDB write failed: ${message}`,
    }
  }
}

/**
 * Loads the active game record from IndexedDB.
 */
export async function loadActiveGame(dbName = DB_NAME): Promise<LoadResult> {
  try {
    const db = await getLMSDatabase(dbName)
    const pointer = await db.get('meta', 'current')

    if (!pointer) {
      return {
        success: false,
        error: 'No active saved game found in storage.',
        notFound: true,
      }
    }

    const record = await db.get('games', pointer.gameId)
    if (!record || !record.state) {
      return {
        success: false,
        error: `Saved game with ID "${pointer.gameId}" was referenced but missing in database.`,
        corrupted: true,
      }
    }

    const validation = validateGameState(record.state)
    if (!validation.valid) {
      return {
        success: false,
        error: `Saved game data is corrupted: ${validation.errors.join('; ')}`,
        corrupted: true,
      }
    }

    return {
      success: true,
      record,
      state: record.state,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: `Failed to read from IndexedDB: ${message}`,
    }
  }
}

/**
 * Clears all data from the database (for testing and reset).
 */
export async function clearIndexedDB(dbName = DB_NAME): Promise<void> {
  const db = await getLMSDatabase(dbName)
  const tx = db.transaction(['games', 'meta'], 'readwrite')
  await tx.objectStore('games').clear()
  await tx.objectStore('meta').clear()
  await tx.done
}
