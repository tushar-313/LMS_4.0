/**
 * Game Session Manager & Action Persistence Coordinator
 *
 * Implements the lifecycle bridge between the pure game engine and local persistence:
 * - Atomic action execution: an action is only successful once persisted.
 * - Rollback on persistence failure: preserves last known valid state.
 * - Optimistic concurrency protection: prevents silent overwrite of newer state.
 * - Safe startup and resumption: detects saved games, guards against accidental overwrite.
 * - Deadline timer restoration: recalculates timer without automated side effects.
 */

import { applyAction, type EngineAction, type EngineResult } from '../engine/game-engine'
import type { GameEvent, GameState, Timestamp } from '../engine/types'
import { now } from '../engine/id-factory'
import {
  detectSavedGame,
  loadActiveGame,
  saveGameState,
  clearIndexedDB,
} from './indexed-db'
import { recalculateTimerOnRestoration } from './timer-recovery'
import { exportGameBackup, importGameBackup } from './backup-manager'
import type { SavedGameSummary } from './types'

export interface SessionExecutionSuccess {
  readonly success: true
  readonly state: GameState
  readonly events: readonly GameEvent[]
  readonly revision: number
  readonly warnings: readonly string[]
}

export interface SessionExecutionFailure {
  readonly success: false
  readonly state: GameState
  readonly error: string
  readonly engineErrors?: readonly string[]
}

export type SessionExecutionResult = SessionExecutionSuccess | SessionExecutionFailure

export interface ResumeGameResultSuccess {
  readonly success: true
  readonly state: GameState
  readonly revision: number
  readonly timerWasExpiredOnReload: boolean
}

export interface ResumeGameResultFailure {
  readonly success: false
  readonly error: string
  readonly notFound?: boolean
  readonly corrupted?: boolean
}

export type ResumeGameResult = ResumeGameResultSuccess | ResumeGameResultFailure

export interface StartNewGameResultSuccess {
  readonly success: true
  readonly state: GameState
  readonly revision: number
}

export interface StartNewGameResultFailure {
  readonly success: false
  readonly error: string
  readonly requiresConfirmation?: boolean
}

export type StartNewGameResult = StartNewGameResultSuccess | StartNewGameResultFailure

export class GameSessionManager {
  private currentState: GameState | null = null
  private currentRevision = 0
  private dbName: string
  private operationQueue: Promise<unknown> = Promise.resolve()

  constructor(dbName?: string) {
    this.dbName = dbName ?? 'lms_control_system_db'
  }

  /**
   * Enqueues an asynchronous mutation operation so that all mutations execute
   * sequentially in strict FIFO order. This eliminates revision conflicts and
   * stale-state reads during rapid or concurrent action dispatches.
   */
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = () => operation()
    const nextPromise = this.operationQueue.then(run, run)
    // Keep the queue running even if the operation errors/rejects
    this.operationQueue = nextPromise.catch(() => {})
    return nextPromise
  }

  /**
   * Returns current in-memory game state if loaded.
   */
  getState(): GameState | null {
    return this.currentState
  }

  /**
   * Returns current monotonic revision number.
   */
  getRevision(): number {
    return this.currentRevision
  }

  /**
   * Checks if a saved game exists in IndexedDB and provides a summary.
   */
  async detectSavedGame(): Promise<SavedGameSummary> {
    return detectSavedGame(this.dbName)
  }

  /**
   * Resumes the saved game from IndexedDB, recalculating any active timer against nowMs.
   */
  async resumeGame(nowMs: number = Date.now()): Promise<ResumeGameResult> {
    return this.enqueue(async () => {
      const loadRes = await loadActiveGame(this.dbName)
      if (!loadRes.success) {
        return {
          success: false,
          error: loadRes.error,
          notFound: loadRes.notFound,
          corrupted: loadRes.corrupted,
        }
      }

      // Recalculate timer against current wall-clock deadline
      const { state: restoredState, timerWasExpiredOnReload } = recalculateTimerOnRestoration(
        loadRes.state,
        nowMs,
      )

      this.currentState = restoredState
      this.currentRevision = loadRes.record.revision

      return {
        success: true,
        state: restoredState,
        revision: this.currentRevision,
        timerWasExpiredOnReload,
      }
    })
  }

  /**
   * Starts a new game session.
   * Never silently overwrites an existing saved game unless explicit force: true is provided.
   */
  async startNewGame(
    initialState: GameState,
    options?: { force?: boolean; timestamp?: Timestamp },
  ): Promise<StartNewGameResult> {
    return this.enqueue(async () => {
      const summary = await this.detectSavedGame()

      if (summary.exists && !options?.force) {
        return {
          success: false,
          error:
            'An existing saved game was detected. To prevent accidental data loss, starting a new game requires explicit organiser confirmation.',
          requiresConfirmation: true,
        }
      }

      const saveRes = await saveGameState(
        initialState,
        undefined,
        options?.timestamp ?? now(),
        this.dbName,
      )

      if (!saveRes.success) {
        return {
          success: false,
          error: `Failed to initialize and persist new game: ${saveRes.error}`,
        }
      }

      this.currentState = saveRes.state
      this.currentRevision = saveRes.record.revision

      return {
        success: true,
        state: this.currentState,
        revision: this.currentRevision,
      }
    })
  }

  /**
   * Executes an engine action with transactional persistence.
   *
   * 1. Evaluates action against current state.
   * 2. If valid, writes resulting state to IndexedDB with optimistic revision check.
   * 3. Only updates in-memory state if persistence succeeded.
   * 4. If persistence fails, preserves previous state and returns clear error.
   */
  async executeAction(
    action: EngineAction,
    timestamp: Timestamp = now(),
    nowMs: number = Date.parse(timestamp) || Date.now(),
  ): Promise<SessionExecutionResult> {
    return this.enqueue(async () => {
      if (!this.currentState) {
        return {
          success: false,
          state: {} as GameState,
          error: 'No game is currently active in the session. Start or resume a game first.',
        }
      }

      const previousState = this.currentState
      const expectedRevision = this.currentRevision

      // Step 1: Run pure game engine against latest committed state
      const engineResult: EngineResult = applyAction(previousState, action, nowMs)
      if (!engineResult.success) {
        return {
          success: false,
          state: previousState,
          error: engineResult.errors.join('; '),
          engineErrors: engineResult.errors,
        }
      }

      // Step 2: Persist resulting state to IndexedDB with concurrency revision check
      const saveRes = await saveGameState(
        engineResult.state,
        expectedRevision,
        timestamp,
        this.dbName,
      )

      if (!saveRes.success) {
        // Step 3 (Failure): Rollback in-memory state to last known saved state
        this.currentState = previousState
        return {
          success: false,
          state: previousState,
          error: `Action was rejected because saving to persistent storage failed: ${saveRes.error}`,
        }
      }

      // Step 4 (Success): Commit in-memory state
      this.currentState = saveRes.state
      this.currentRevision = saveRes.record.revision

      return {
        success: true,
        state: this.currentState,
        events: engineResult.events,
        revision: this.currentRevision,
        warnings: engineResult.warnings,
      }
    })
  }

  /**
   * Recovers from the last known valid state stored in IndexedDB.
   */
  async recoverLastValidState(nowMs: number = Date.now()): Promise<ResumeGameResult> {
    return this.resumeGame(nowMs)
  }

  /**
   * Exports the current game state as a JSON backup string.
   */
  async exportBackup(): Promise<string> {
    if (!this.currentState) {
      throw new Error('Cannot export backup: no game is currently active in session.')
    }
    return exportGameBackup(this.currentState, this.currentRevision)
  }

  /**
   * Imports a JSON backup, validates its integrity and schema, and replaces active game.
   */
  async importBackup(
    backupJson: string,
    options?: { force?: boolean; nowMs?: number },
  ): Promise<StartNewGameResult> {
    return this.enqueue(async () => {
      const importRes = await importGameBackup(backupJson)
      if (!importRes.success) {
        return {
          success: false,
          error: `Import failed validation: ${importRes.errors.join('; ')}`,
        }
      }

      // Recalculate timer if needed
      const { state: restoredState } = recalculateTimerOnRestoration(
        importRes.state,
        options?.nowMs ?? Date.now(),
      )

      // Save imported state
      const saveRes = await saveGameState(restoredState, undefined, now(), this.dbName)
      if (!saveRes.success) {
        return {
          success: false,
          error: `Failed to save imported backup: ${saveRes.error}`,
        }
      }

      this.currentState = saveRes.state
      this.currentRevision = saveRes.record.revision

      return {
        success: true,
        state: this.currentState,
        revision: this.currentRevision,
      }
    })
  }

  /**
   * Clears storage and resets in-memory session (for testing).
   */
  async resetSession(): Promise<void> {
    return this.enqueue(async () => {
      await clearIndexedDB(this.dbName)
      this.currentState = null
      this.currentRevision = 0
    })
  }
}
