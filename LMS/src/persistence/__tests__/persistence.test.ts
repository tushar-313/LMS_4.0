import { beforeEach, describe, expect, it } from 'vitest'
import {
  createInitialState,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TimerStatus,
  TurnPhase,
  createQuestionId,
} from '../../engine'
import {
  GameSessionManager,
  saveGameState,
  loadActiveGame,
  exportGameBackup,
  importGameBackup,
  recalculateTimerOnRestoration,
  computeChecksum,
} from '../index'

const TEST_DB = 'lms_test_db_' + Math.random().toString(36).substring(7)

describe('Last Man Standing 4.0 — Phase 3: Persistence and Recovery', () => {
  let session: GameSessionManager

  beforeEach(async () => {
    session = new GameSessionManager(TEST_DB)
    await session.resetSession()
  })

  // ─── 1. LOCAL PERSISTENCE & ROUND-TRIPS ─────────────────────────────────────

  describe('1. Local Persistence (IndexedDB)', () => {
    it('persists and restores the complete game state accurately', async () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      // Save initial state
      const saveRes = await saveGameState(state, undefined, '2026-10-19T10:00:00.000Z', TEST_DB)
      expect(saveRes.success).toBe(true)
      if (!saveRes.success) return
      expect(saveRes.record.revision).toBe(1)

      // Load it back
      const loadRes = await loadActiveGame(TEST_DB)
      expect(loadRes.success).toBe(true)
      if (!loadRes.success) return

      const loadedState = loadRes.state
      expect(loadedState.gameId).toBe(state.gameId)
      expect(loadedState.phase).toBe(GamePhase.Round1)
      expect(loadedState.teams).toHaveLength(4)
      expect(loadedState.teams[0]!.members).toHaveLength(2)
      expect(loadedState.eventHistory).toEqual(state.eventHistory)
      expect(loadedState.turnOrder).toEqual(state.turnOrder)
    })

    it('increments monotonic revision counter on successive saves', async () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      const save1 = await saveGameState(state, undefined, '2026-10-19T10:00:00.000Z', TEST_DB)
      expect(save1.success).toBe(true)
      if (!save1.success) return
      expect(save1.record.revision).toBe(1)

      // Save revision 2
      state = { ...state, turnOrderIndex: 1 }
      const save2 = await saveGameState(state, 1, '2026-10-19T10:01:00.000Z', TEST_DB)
      expect(save2.success).toBe(true)
      if (!save2.success) return
      expect(save2.record.revision).toBe(2)

      // Save revision 3
      state = { ...state, turnOrderIndex: 2 }
      const save3 = await saveGameState(state, 2, '2026-10-19T10:02:00.000Z', TEST_DB)
      expect(save3.success).toBe(true)
      if (!save3.success) return
      expect(save3.record.revision).toBe(3)
    })
  })

  // ─── 2. RELIABLE UPDATES & CONCURRENCY ──────────────────────────────────────

  describe('2. Reliable Updates & Transactional Concurrency', () => {
    it('actions do not appear committed in session until persisted successfully', async () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }
      const initRes = await session.startNewGame(state, { force: true })
      expect(initRes.success).toBe(true)

      // Execute StartTurn through session manager
      const actionRes = await session.executeAction(
        { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' },
        '2026-10-19T10:00:00.000Z',
      )
      expect(actionRes.success).toBe(true)
      if (!actionRes.success) return

      expect(session.getState()?.currentTurn?.turnNumber).toBe(1)
      expect(session.getRevision()).toBe(2)

      // Confirm it is genuinely in IndexedDB
      const dbCheck = await loadActiveGame(TEST_DB)
      expect(dbCheck.success).toBe(true)
      if (!dbCheck.success) return
      expect(dbCheck.state.currentTurn?.turnNumber).toBe(1)
      expect(dbCheck.record.revision).toBe(2)
    })

    it('rejects concurrent write if expected revision is stale, preserving database state', async () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      // Writer A saves Revision 1
      const save1 = await saveGameState(state, undefined, '2026-10-19T10:00:00.000Z', TEST_DB)
      expect(save1.success).toBe(true)

      // Writer A advances to Revision 2
      state = { ...state, turnOrderIndex: 1 }
      const save2 = await saveGameState(state, 1, '2026-10-19T10:01:00.000Z', TEST_DB)
      expect(save2.success).toBe(true)

      // Writer B (holding stale Revision 1) tries to save with expectedRevision: 1
      const staleState = { ...state, turnOrderIndex: 99 }
      const staleSave = await saveGameState(staleState, 1, '2026-10-19T10:02:00.000Z', TEST_DB)

      expect(staleSave.success).toBe(false)
      if (staleSave.success) return
      expect(staleSave.conflict).toBe(true)
      expect(staleSave.error).toMatch(/concurrency conflict/i)

      // Confirm database still contains Writer A's Revision 2 (turnOrderIndex = 1, not 99)
      const current = await loadActiveGame(TEST_DB)
      expect(current.success).toBe(true)
      if (!current.success) return
      expect(current.record.revision).toBe(2)
      expect(current.state.turnOrderIndex).toBe(1)
    })
  })

  // ─── 3. RESUME AFTER INTERRUPTION & TIMER RECOVERY ──────────────────────────

  describe('3. Resume After Interruption & Timer Recalculation', () => {
    it('detects existing saved game and prevents silent overwrite on new game startup', async () => {
      const state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(state, { force: true })

      // Startup detection
      const summary = await session.detectSavedGame()
      expect(summary.exists).toBe(true)
      expect(summary.totalTeams).toBe(4)
      expect(summary.phase).toBe(GamePhase.Setup)

      // Starting new game without force is rejected with requiresConfirmation: true
      const secondStart = await session.startNewGame(state)
      expect(secondStart.success).toBe(false)
      if (secondStart.success) return
      expect(secondStart.requiresConfirmation).toBe(true)
      expect(secondStart.error).toMatch(/existing saved game was detected/i)

      // Starting new game with force: true succeeds
      const forcedStart = await session.startNewGame(state, { force: true })
      expect(forcedStart.success).toBe(true)
    })

    it('recalculates remainingMs for an active running timer against absolute deadline', () => {
      const state = createInitialState({ teamCount: 4 })
      state.phase = GamePhase.Round1
      state.currentTurn = {
        turnNumber: 1,
        activeTeamId: state.teams[0]!.id,
        phase: TurnPhase.QuestionActive,
        currentQuestionId: createQuestionId('q-timer'),
        cardPlayedThisTurn: null,
        cardUsedThisTurn: false,
        timer: {
          status: TimerStatus.Running,
          totalDurationMs: 60_000,
          deadlineMs: 1_000_000, // Deadline at 1,000,000ms
          remainingMs: 60_000,
          baseDurationMs: 60_000,
          modifiers: [],
        },
        submittedAnswer: null,
        answerJudgment: null,
        constraints: { answerAlone: false, soloMemberId: null, timerOverrideMs: null },
      }

      // Restore session at wall-clock time 960,000ms (40s before deadline)
      const { state: restored, timerWasExpiredOnReload } = recalculateTimerOnRestoration(
        state,
        960_000,
      )

      expect(timerWasExpiredOnReload).toBe(false)
      expect(restored.currentTurn?.timer.status).toBe(TimerStatus.Running)
      expect(restored.currentTurn?.timer.remainingMs).toBe(40_000) // Exactly 40s remaining
      expect(restored.currentTurn?.timer.deadlineMs).toBe(1_000_000)
    })

    it('marks timer Expired when restored after deadline WITHOUT automatic judging or elimination', () => {
      const state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state.phase = GamePhase.Round1
      state.currentTurn = {
        turnNumber: 1,
        activeTeamId: state.teams[0]!.id,
        phase: TurnPhase.QuestionActive,
        currentQuestionId: createQuestionId('q-timer-exp'),
        cardPlayedThisTurn: null,
        cardUsedThisTurn: false,
        timer: {
          status: TimerStatus.Running,
          totalDurationMs: 60_000,
          deadlineMs: 1_000_000, // Expired at 1,000,000ms
          remainingMs: 60_000,
          baseDurationMs: 60_000,
          modifiers: [],
        },
        submittedAnswer: null,
        answerJudgment: null,
        constraints: { answerAlone: false, soloMemberId: null, timerOverrideMs: null },
      }

      // Restore session at wall-clock time 1,010,000ms (10 seconds AFTER deadline)
      const { state: restored, timerWasExpiredOnReload } = recalculateTimerOnRestoration(
        state,
        1_010_000,
      )

      // 1. Timer marked expired cleanly
      expect(timerWasExpiredOnReload).toBe(true)
      expect(restored.currentTurn?.timer.status).toBe(TimerStatus.Expired)
      expect(restored.currentTurn?.timer.remainingMs).toBe(0)
      expect(restored.currentTurn?.timer.deadlineMs).toBeNull()

      // 2. CRITICAL ORGANISER CONTROL INVARIANT:
      // No automatic answer judging!
      expect(restored.currentTurn?.answerJudgment).toBeNull()
      // No automatic member elimination!
      for (const m of restored.teams[0]!.members) {
        expect(m.status).toBe(MemberStatus.Active)
        expect(m.eliminationCount).toBe(0)
      }
      expect(restored.teams[0]!.status).toBe(TeamStatus.Active)
    })

    it('preserves remainingMs directly when restored while timer is Paused', () => {
      const state = createInitialState({ teamCount: 4 })
      state.currentTurn = {
        turnNumber: 1,
        activeTeamId: state.teams[0]!.id,
        phase: TurnPhase.QuestionActive,
        currentQuestionId: createQuestionId('q-paused'),
        cardPlayedThisTurn: null,
        cardUsedThisTurn: false,
        timer: {
          status: TimerStatus.Paused,
          totalDurationMs: 60_000,
          deadlineMs: null,
          remainingMs: 27_500,
          baseDurationMs: 60_000,
          modifiers: [],
        },
        submittedAnswer: null,
        answerJudgment: null,
        constraints: { answerAlone: false, soloMemberId: null, timerOverrideMs: null },
      }

      const { state: restored, timerWasExpiredOnReload } = recalculateTimerOnRestoration(
        state,
        999_999_999,
      )

      expect(timerWasExpiredOnReload).toBe(false)
      expect(restored.currentTurn?.timer.status).toBe(TimerStatus.Paused)
      expect(restored.currentTurn?.timer.remainingMs).toBe(27_500)
    })
  })

  // ─── 4. BACKUP EXPORT & IMPORT ──────────────────────────────────────────────

  describe('4. Backup and Restore (JSON Export / Import)', () => {
    it('exports a complete verified backup envelope with SHA-256 checksum and restores it', async () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      const backupJson = await exportGameBackup(state, 5, '4.0')
      expect(backupJson).toBeTruthy()

      const parsed = JSON.parse(backupJson)
      expect(parsed.format).toBe('lms_backup')
      expect(parsed.version).toBe(1)
      expect(parsed.gameId).toBe(state.gameId)
      expect(parsed.revision).toBe(5)
      expect(parsed.checksum).toBeTruthy()

      // Import backup into fresh session
      const freshSession = new GameSessionManager('lms_import_test_db')
      await freshSession.resetSession()

      const importRes = await freshSession.importBackup(backupJson)
      expect(importRes.success).toBe(true)
      if (!importRes.success) return

      const restored = freshSession.getState()!
      expect(restored.gameId).toBe(state.gameId)
      expect(restored.phase).toBe(GamePhase.Round1)
      expect(restored.teams).toHaveLength(4)
      await freshSession.resetSession()
    })

    it('rejects malformed JSON strings without affecting storage', async () => {
      const res = await importGameBackup('{ invalid json string ...')
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors[0]).toMatch(/malformed backup json/i)
    })

    it('rejects tampered backups where checksum does not match payload', async () => {
      const state = createInitialState({ teamCount: 4 })
      const backupJson = await exportGameBackup(state, 1)

      const envelope = JSON.parse(backupJson)
      // Tamper with payload
      envelope.data.turnOrderIndex = 999

      const tamperedJson = JSON.stringify(envelope)
      const res = await importGameBackup(tamperedJson)

      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors[0]).toMatch(/checksum verification failed/i)
    })

    it('rejects incompatible backup versions safely', async () => {
      const state = createInitialState({ teamCount: 4 })
      const checksum = await computeChecksum(state)

      const envelope = {
        format: 'lms_backup',
        version: 99, // Incompatible future version
        exportedAt: '2026-10-19T10:00:00.000Z',
        appVersion: '99.0',
        gameId: state.gameId,
        revision: 1,
        checksum,
        data: state,
      }

      const res = await importGameBackup(JSON.stringify(envelope))
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors[0]).toMatch(/unsupported backup schema version "99"/i)
    })

    it('rejects backups with corrupted GameState payloads', async () => {
      const corruptedState: any = {
        schemaVersion: 1,
        gameId: 'test-corrupt',
        createdAt: '2026-10-19T10:00:00.000Z',
        lastPersistedAt: '2026-10-19T10:00:00.000Z',
        phase: 'invalid_phase',
        teams: 'not an array', // Corrupted!
      }
      const checksum = await computeChecksum(corruptedState)

      const envelope = {
        format: 'lms_backup',
        version: 1,
        exportedAt: '2026-10-19T10:00:00.000Z',
        appVersion: '4.0',
        gameId: 'test-corrupt',
        revision: 1,
        checksum,
        data: corruptedState,
      }

      const res = await importGameBackup(JSON.stringify(envelope))
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors.some((e) => e.includes('Invalid game phase'))).toBe(true)
      expect(res.errors.some((e) => e.includes('Missing or invalid teams array'))).toBe(true)
    })
  })

  // ─── 5. RECOVERY SAFETY & AUDIT INTEGRITY ────────────────────────────────────

  describe('5. Recovery Safety & Audit History Preservation', () => {
    it('recovering a saved state strictly preserves event history without duplicating events', async () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }
      await session.startNewGame(state, { force: true })

      // Execute StartTurn
      let res = await session.executeAction(
        { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' },
        '2026-10-19T10:00:00.000Z',
      )
      expect(res.success).toBe(true)

      // Execute AssignQuestion
      res = await session.executeAction(
        {
          type: ActionType.AssignQuestion,
          questionId: createQuestionId('q-audit'),
          timestamp: '2026-10-19T10:00:01.000Z',
        },
        '2026-10-19T10:00:01.000Z',
      )
      expect(res.success).toBe(true)
      if (!res.success) return

      const initialEventCount = session.getState()!.eventHistory.length
      expect(initialEventCount).toBe(3)

      // Recover last valid state
      const recoverRes = await session.recoverLastValidState()
      expect(recoverRes.success).toBe(true)
      if (!recoverRes.success) return

      // Event history count must be identical — NO automated replay or duplication!
      expect(recoverRes.state.eventHistory).toHaveLength(initialEventCount)
      expect(recoverRes.state.eventHistory[0]!.type).toBe('game_started')
      expect(recoverRes.state.eventHistory[1]!.type).toBe('turn_started')
      expect(recoverRes.state.eventHistory[2]!.type).toBe('question_assigned')
    })
  })
})
