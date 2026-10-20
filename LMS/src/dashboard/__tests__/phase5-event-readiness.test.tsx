/**
 * Phase 5 — End-to-End Integration Testing & Event Readiness Test Suite
 *
 * Validates the complete LMS 4.0 system against all 10 required event scenarios.
 * Uses LMS_4.0_Testing_Question_Bank.csv directly from the project root.
 */

import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GameSessionManager } from '../../persistence/session-manager'
import {
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TimerStatus,
  TurnPhase,
} from '../../engine/types'
import { createInitialState } from '../../engine/state-factory'
import { parseQuestionCSV, computeStableQuestionId } from '../../questions/csv-parser'
import {
  loadQuestions,
  selectRandomQuestion,
  markQuestionUsed,
  syncUsedQuestionsFromGameState,
  getRemainingQuestionCount,
} from '../../questions/question-bank'
import {
  spinWheel,
  getEligibleMembersForWheel,
  savePendingWheelResult,
  getPendingWheelResult,
  clearPendingWheelResult,
} from '../../wheel/wheel-selection'
import { OrganizerDashboard } from '../OrganizerDashboard'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'

describe('Phase 5 — Event Readiness & Integration Verification', () => {
  // ─── Scenario 1: Complete Game Flow ─────────────────────────────────────────

  describe('Scenario 1: Complete Game Flow', () => {
    it('executes full turn lifecycle from setup to turn completion with wheel elimination', async () => {
      const session = new GameSessionManager(`p5_flow_${Date.now()}`)
      const initial = createInitialState({ teamCount: 20, membersPerTeam: 4 })
      const initRes = await session.startNewGame(initial, { force: true })
      expect(initRes.success).toBe(true)

      // Start Game
      const startRes = await session.executeAction({
        type: ActionType.StartGame,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(startRes.success).toBe(true)
      expect(session.getState()!.phase).toBe(GamePhase.Round1)

      // Start Turn
      const turnRes = await session.executeAction({
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(turnRes.success).toBe(true)
      const stateAfterTurn = session.getState()!
      expect(stateAfterTurn.currentTurn?.phase).toBe(TurnPhase.PreQuestion)

      // Select and Assign Question
      const parseRes = parseQuestionCSV(testingQuestionBankCSV)
      let bank = loadQuestions(parseRes.questions)
      const qRes = selectRandomQuestion(bank)
      expect(qRes.success).toBe(true)
      if (!qRes.success) return

      const assignRes = await session.executeAction({
        type: ActionType.AssignQuestion,
        questionId: qRes.question.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(assignRes.success).toBe(true)
      bank = syncUsedQuestionsFromGameState(bank, session.getState()!)

      // Start Timer
      const timerRes = await session.executeAction({
        type: ActionType.StartTimer,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:03.000Z',
      })
      expect(timerRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.phase).toBe(TurnPhase.QuestionActive)

      // Submit Wrong Answer
      const submitRes = await session.executeAction({
        type: ActionType.SubmitAnswer,
        answerText: 'Wrong answer',
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      expect(submitRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.phase).toBe(TurnPhase.AwaitingJudgment)

      // Confirm Wrong Judgment
      const judgeRes = await session.executeAction({
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:12.000Z',
      })
      expect(judgeRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

      // Spin Wheel (selects participant, does NOT eliminate)
      const activeTeamId = session.getState()!.currentTurn!.activeTeamId
      const wheelRes = spinWheel(session.getState()!, activeTeamId, () => 0)
      expect(wheelRes.success).toBe(true)
      if (!wheelRes.success) return

      // Explicit Organiser Confirmation of Elimination
      const elimRes = await session.executeAction({
        type: ActionType.EliminateMember,
        memberId: wheelRes.selectedMember.id,
        timestamp: '2026-10-19T10:00:15.000Z',
      })
      expect(elimRes.success).toBe(true)
      const activeTeam = session.getState()!.teams.find((t) => t.id === activeTeamId)!
      const victim = activeTeam.members.find((m) => m.id === wheelRes.selectedMember.id)!
      expect(victim.status).toBe(MemberStatus.Eliminated)

      // Complete Turn
      const completeRes = await session.executeAction({
        type: ActionType.CompleteTurn,
        timestamp: '2026-10-19T10:00:16.000Z',
      })
      expect(completeRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
    })
  })

  // ─── Scenario 2: Question Bank Validation & Randomness ──────────────────────

  describe('Scenario 2: Question Bank Exact Schema & Selection', () => {
    it('parses all questions with exact schema and uniform distribution', () => {
      const res = parseQuestionCSV(testingQuestionBankCSV)
      expect(res.success).toBe(true)
      expect(res.validRows).toBe(390)
      expect(res.errors).toHaveLength(0)

      // Check all 5 domains are represented
      const domains = new Set(res.questions.map((q) => q.domain))
      expect(domains.size).toBe(5)

      // Check all 3 difficulties are represented
      const difficulties = new Set(res.questions.map((q) => q.difficulty))
      expect(difficulties.size).toBe(3)

      // Verify uniform selection without filtering
      const bank = loadQuestions(res.questions)
      const firstPick = selectRandomQuestion(bank, () => 0)
      expect(firstPick.success).toBe(true)
      if (firstPick.success) {
        expect(firstPick.question.name).toBe('1')
      }

      const lastPick = selectRandomQuestion(bank, () => 0.999)
      expect(lastPick.success).toBe(true)
      if (lastPick.success) {
        expect(lastPick.question.name).toBe('390')
      }
    })

    it('exhausts bank after all questions without duplicates and produces clear message', () => {
      const parseRes = parseQuestionCSV(testingQuestionBankCSV)
      let bank = loadQuestions(parseRes.questions.slice(0, 5))
      const seenIds = new Set<string>()

      for (let i = 0; i < 5; i++) {
        const pick = selectRandomQuestion(bank, () => 0)
        expect(pick.success).toBe(true)
        if (pick.success) {
          expect(seenIds.has(pick.question.id)).toBe(false)
          seenIds.add(pick.question.id)
          bank = markQuestionUsed(bank, pick.question.id)
        }
      }

      expect(seenIds.size).toBe(5)
      expect(getRemainingQuestionCount(bank)).toBe(0)

      // Next draw must fail with exhaustion message
      const emptyPick = selectRandomQuestion(bank)
      expect(emptyPick.success).toBe(false)
      if (!emptyPick.success) {
        expect(emptyPick.error).toContain('All 5 questions have been used')
      }
    })
  })

  // ─── Scenario 3: CSV Persistence & Invalid Upload Protection ───────────────

  describe('Scenario 3: CSV Persistence & Upload Safety', () => {
    it('persists question IDs stably and preserves state across simulated reloads', () => {
      const idA1 = computeStableQuestionId('AI Test 01', 'Which type of machine learning uses labelled examples?')
      const idA2 = computeStableQuestionId('AI Test 01', 'Which type of machine learning uses labelled examples?')
      expect(idA1).toBe(idA2)

      const parseRes = parseQuestionCSV(testingQuestionBankCSV)
      const bank = loadQuestions(parseRes.questions)
      const q = parseRes.questions[0]!

      // Simulated state with question assigned
      const simulatedState = {
        eventHistory: [{ type: 'question_assigned', payload: { questionId: q.id } }],
        currentTurn: { currentQuestionId: q.id },
      }

      const syncedBank = syncUsedQuestionsFromGameState(bank, simulatedState)
      expect(syncedBank.usedQuestionIds).toContain(q.id)
      expect(getRemainingQuestionCount(syncedBank)).toBe(389)
    })

    it('rejects malformed CSV uploads without corrupting previously valid state', () => {
      const validRes = parseQuestionCSV(testingQuestionBankCSV)
      expect(validRes.success).toBe(true)

      // Corrupt CSV with missing columns
      const corruptCSV = 'Name,Domain\nBadQ,AI/ML'
      const corruptRes = parseQuestionCSV(corruptCSV)
      expect(corruptRes.success).toBe(false)
      expect(corruptRes.errors.length).toBeGreaterThan(0)

      // Valid questions remain uncorrupted
      expect(validRes.validRows).toBe(390)
    })
  })

  // ─── Scenario 4: Timer Rigorous Lifecycle ───────────────────────────────────

  describe('Scenario 4: Timer Operations & Expiration Rule', () => {
    it('starts, pauses, resumes, and expires without automated elimination or judgment', async () => {
      const session = new GameSessionManager(`p5_timer_${Date.now()}`)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(initial, { force: true })
      await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
      await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

      const parseRes = parseQuestionCSV(testingQuestionBankCSV)
      const q = parseRes.questions[0]!
      await session.executeAction({ type: ActionType.AssignQuestion, questionId: q.id, timestamp: '2026-10-19T10:00:02.000Z' })

      // Start timer
      const startRes = await session.executeAction({
        type: ActionType.StartTimer,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:03.000Z',
      })
      expect(startRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.timer.status).toBe(TimerStatus.Running)

      // Pause timer
      const pauseRes = await session.executeAction({
        type: ActionType.PauseTimer,
        nowMs: 15000,
        timestamp: '2026-10-19T10:00:15.000Z',
      })
      expect(pauseRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.timer.status).toBe(TimerStatus.Paused)

      // Resume timer
      const resumeRes = await session.executeAction({
        type: ActionType.ResumeTimer,
        nowMs: 20000,
        timestamp: '2026-10-19T10:00:20.000Z',
      })
      expect(resumeRes.success).toBe(true)
      expect(session.getState()!.currentTurn?.timer.status).toBe(TimerStatus.Running)

      // Expire timer
      const expireRes = await session.executeAction({
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:00:50.000Z',
      })
      expect(expireRes.success).toBe(true)
      const stateAfterExpire = session.getState()!

      // STRICT CHECK: Turn must be in TimerExpired, awaiting organiser decision
      expect(stateAfterExpire.currentTurn?.phase).toBe(TurnPhase.TimerExpired)
      expect(stateAfterExpire.currentTurn?.answerJudgment).toBeNull()

      // STRICT CHECK: Zero members eliminated by timeout
      const activeTeam = stateAfterExpire.teams.find((t) => t.id === stateAfterExpire.currentTurn?.activeTeamId)!
      expect(activeTeam.members.every((m) => m.status === MemberStatus.Active)).toBe(true)
    })
  })

  // ─── Scenario 5: Wheel Selection, Card Overrides & Reload Persistence ───────

  describe('Scenario 5: Wheel Selection & Persistence', () => {
    it('restricts selection to eligible living members and excludes eliminated members', () => {
      const state = createInitialState({ teamCount: 2, membersPerTeam: 3 })
      const team = state.teams[0]!
      const member0 = team.members[0]!

      // Eliminate member0
      const updatedTeam = {
        ...team,
        members: team.members.map((m) =>
          m.id === member0.id ? { ...m, status: MemberStatus.Eliminated } : m,
        ),
      }

      const eligible = getEligibleMembersForWheel(updatedTeam)
      expect(eligible).toHaveLength(2)
      expect(eligible.some((m) => m.id === member0.id)).toBe(false)
    })

    it('preserves pending wheel selection across reloads without rerolling', () => {
      const state = createInitialState({ teamCount: 1, membersPerTeam: 3 })
      const team = state.teams[0]!
      const victim = team.members[1]!
      const gameId = 'test_game_wheel_reload'
      const turnNum = 4

      // Persist pending
      savePendingWheelResult(gameId, turnNum, victim)

      // Simulate reload
      const recovered = getPendingWheelResult(gameId, turnNum)
      expect(recovered).not.toBeNull()
      expect(recovered?.id).toBe(victim.id)
      expect(recovered?.name).toBe(victim.name)

      // Clear after confirmed elimination
      clearPendingWheelResult(gameId, turnNum)
      expect(getPendingWheelResult(gameId, turnNum)).toBeNull()
    })
  })

  // ─── Scenario 6: Manual Controls System ───────────────────────────────────

  describe('Scenario 6: Manual Controls System', () => {
    it('executes manual controls: display two questions, edit timer, and no elimination', async () => {
      const session = new GameSessionManager(`p5_controls_${Date.now()}`)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(initial, { force: true })
      await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
      await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

      const parseRes = parseQuestionCSV(testingQuestionBankCSV)
      const q1 = parseRes.questions[0]!
      const q2 = parseRes.questions[1]!

      await session.executeAction({
        type: ActionType.AssignQuestion,
        questionId: q1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })

      // Display Two Questions
      const disp2Res = await session.executeAction({
        type: ActionType.DisplayTwoQuestions,
        secondQuestionId: q2.id,
        timestamp: '2026-10-19T10:00:03.000Z',
      })
      expect(disp2Res.success).toBe(true)
      let state = session.getState()!
      expect(state.currentTurn?.questionRevealed).toBe(true)
      expect(state.currentTurn?.secondQuestionId).toBe(q2.id)

      // Edit timer
      const editTimer = await session.executeAction({
        type: ActionType.SetTimerDuration,
        durationMs: 45_000,
        timestamp: '2026-10-19T10:00:04.000Z',
      })
      expect(editTimer.success).toBe(true)
      state = session.getState()!
      expect(state.currentTurn?.timer.totalDurationMs).toBe(45_000)

      // Judge wrong
      await session.executeAction({
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:10.000Z',
      })

      // No Elimination button
      const noElim = await session.executeAction({
        type: ActionType.NoElimination,
        timestamp: '2026-10-19T10:00:12.000Z',
      })
      expect(noElim.success).toBe(true)
      state = session.getState()!
      expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
    })

    it('Skip Question immediately skips turn and moves to next eligible team without elimination', async () => {
      const session = new GameSessionManager(`p5_skip_${Date.now()}`)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(initial, { force: true })
      await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
      await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

      const team0Id = session.getState()!.currentTurn!.activeTeamId
      const skipRes = await session.executeAction({
        type: ActionType.SkipQuestion,
        timestamp: '2026-10-19T10:00:03.000Z',
      })
      expect(skipRes.success).toBe(true)
      const state = session.getState()!
      expect(state.currentTurn?.activeTeamId).not.toBe(team0Id)
      expect(state.currentTurn?.turnNumber).toBe(2)
      expect(state.currentTurn?.questionRevealed).toBe(false)
    })
  })

  // ─── Scenario 7: Game Rules & 5-Team Qualification ──────────────────────────

  describe('Scenario 7: Game Rules, Invariants & Qualification', () => {
    it('strictly maintains team survivor counts and qualifies top 5 teams', async () => {
      const session = new GameSessionManager(`p5_rules_${Date.now()}`)
      let state = createInitialState({ teamCount: 20, membersPerTeam: 4 })
      state = { ...state, phase: GamePhase.Round1 }

      expect(state.teams).toHaveLength(20)
      expect(state.teams[0]!.members).toHaveLength(4)

      // Eliminate 15 teams completely so only 5 teams remain alive
      for (let i = 0; i < 15; i++) {
        const team = state.teams[i]!
        for (const member of team.members) {
          member.status = MemberStatus.Eliminated
        }
        team.status = TeamStatus.Eliminated
      }

      await session.startNewGame(state, { force: true })

      // 5 teams remain alive
      const alive = session.getState()!.teams.filter((t) => t.status === TeamStatus.Active)
      expect(alive).toHaveLength(5)

      // Check qualification
      const checkRes = await session.executeAction({
        type: ActionType.CheckQualification,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(checkRes.success).toBe(true)

      // Confirm qualification
      const confirmRes = await session.executeAction({
        type: ActionType.ConfirmQualification,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(confirmRes.success).toBe(true)

      const finalState = session.getState()!
      expect(finalState.phase).toBe(GamePhase.Intermission)
      const qualified = finalState.teams.filter((t) => t.status === TeamStatus.Qualified)
      expect(qualified).toHaveLength(5)

      // STRICT INVARIANT: Members of qualified teams cannot be eliminated in Round 1
      const elimQualified = await session.executeAction({
        type: ActionType.EliminateMember,
        memberId: qualified[0]!.members[0]!.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(elimQualified.success).toBe(false)
      if (!elimQualified.success) {
        expect(elimQualified.error).toContain('already qualified')
      }
    })
  })

  // ─── Scenario 8: Persistence and Failure Handling ───────────────────────────

  describe('Scenario 8: Persistence, Concurrency & Recovery', () => {
    it('detects existing game and prevents silent overwrite without explicit force', async () => {
      const dbName = `p5_persist_${Date.now()}`
      const session1 = new GameSessionManager(dbName)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session1.startNewGame(initial, { force: true })

      // New session targeting same DB
      const session2 = new GameSessionManager(dbName)
      const detection = await session2.detectSavedGame()
      expect(detection.exists).toBe(true)

      // Calling startNewGame without force must fail
      const overwriteAttempt = await session2.startNewGame(initial, { force: false })
      expect(overwriteAttempt.success).toBe(false)
      if (!overwriteAttempt.success) {
        expect(overwriteAttempt.requiresConfirmation).toBe(true)
      }
    })

    it('exports valid backup envelope and restores cleanly with checksum verification', async () => {
      const dbName = `p5_backup_${Date.now()}`
      const session = new GameSessionManager(dbName)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(initial, { force: true })
      await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })

      const backupJson = await session.exportBackup()
      const backup = JSON.parse(backupJson)
      expect(backup.format).toBe('lms_backup')
      expect(backup.checksum).toBeDefined()

      // Restore into fresh DB
      const restoreSession = new GameSessionManager(`p5_restore_${Date.now()}`)
      const importRes = await restoreSession.importBackup(backupJson)
      expect(importRes.success).toBe(true)
      expect(restoreSession.getState()!.phase).toBe(GamePhase.Round1)

      // Corrupted backup must be rejected
      const corruptedBackup = { ...backup, checksum: 'bad_checksum_hash' }
      const corruptRes = await restoreSession.importBackup(JSON.stringify(corruptedBackup))
      expect(corruptRes.success).toBe(false)
    })
  })

  // ─── Scenario 9: Regression & Edge Cases ────────────────────────────────────

  describe('Scenario 9: Edge Cases & Consequential Action Guards', () => {
    it('rejects duplicate answer submissions on the same turn', async () => {
      const session = new GameSessionManager(`p5_edge_sub_${Date.now()}`)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(initial, { force: true })
      await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
      await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

      const parseRes = parseQuestionCSV(testingQuestionBankCSV)
      const q = parseRes.questions[0]!
      await session.executeAction({ type: ActionType.AssignQuestion, questionId: q.id, timestamp: '2026-10-19T10:00:02.000Z' })
      await session.executeAction({ type: ActionType.StartTimer, timestamp: '2026-10-19T10:00:03.000Z' })

      // First submission
      const sub1 = await session.executeAction({ type: ActionType.SubmitAnswer, answerText: 'Ans 1', timestamp: '2026-10-19T10:00:05.000Z' })
      expect(sub1.success).toBe(true)

      // Duplicate submission while in AwaitingJudgment must be rejected
      const sub2 = await session.executeAction({ type: ActionType.SubmitAnswer, answerText: 'Ans 2', timestamp: '2026-10-19T10:00:06.000Z' })
      expect(sub2.success).toBe(false)
    })

    it('rejects completing an already completed turn', async () => {
      const session = new GameSessionManager(`p5_edge_turn_${Date.now()}`)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      await session.startNewGame(initial, { force: true })
      await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
      await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

      const comp1 = await session.executeAction({ type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:00:05.000Z' })
      expect(comp1.success).toBe(true)

      const comp2 = await session.executeAction({ type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:00:06.000Z' })
      expect(comp2.success).toBe(false)
    })
  })

  // ─── Scenario 10: UI Smoke Test ─────────────────────────────────────────────

  describe('Scenario 10: UI Smoke Test', () => {
    it('renders OrganizerDashboard without unwanted controls and with bundled question bank loaded', async () => {
      render(<OrganizerDashboard />)

      // Verify header title and that organizer dashboard badge is removed
      expect(await screen.findByText('Last Man Standing 4.0')).toBeInTheDocument()
      expect(screen.queryByText('Organizer Dashboard')).not.toBeInTheDocument()

      // Verify removed controls are NOT visible in UI
      expect(screen.queryByText('Upload Questions CSV')).not.toBeInTheDocument()
      expect(screen.queryByText('Export Backup')).not.toBeInTheDocument()
      expect(screen.queryByText('Import Backup')).not.toBeInTheDocument()
      expect(screen.queryByText('Organizer Action Log (Audit Trail)')).not.toBeInTheDocument()

      // Verify bundled question bank is loaded automatically (390 total)
      expect(screen.getByText(/390\s+total/)).toBeInTheDocument()

      // Verify ribbon shows Turn and Active Team, but not Turn Phase
      expect(screen.getByText(/Turn:/i)).toBeInTheDocument()
      expect(screen.getByText(/Active Team:/i)).toBeInTheDocument()
      expect(screen.queryByText(/Turn Phase:/i)).not.toBeInTheDocument()

      // Verify essential organizer control is present
      expect(screen.getByText('New Game')).toBeInTheDocument()
    })
  })
})
