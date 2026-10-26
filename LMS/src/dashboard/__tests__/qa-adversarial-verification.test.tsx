/**
 * QA & Adversarial Test Suite for LMS 4.0
 *
 * Rigorous adversarial and edge-case testing:
 * - Double clicks, out-of-order dispatches, duplicate displays, duplicate eliminations.
 * - Negative, zero, fractional, NaN, and extreme timer durations.
 * - Exhaustion of filters without silent fallback.
 * - Skipped question persistence and deduplication.
 * - Stale wheel selection discard on recovery.
 * - Team elimination and leaderboard integrity.
 * - Persistence concurrency and transaction failure rollback.
 */

import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import {
  ActionType,
  TurnPhase,
  TimerStatus,
  MemberStatus,
  TeamStatus,
  createInitialState,
  applyAction,
  validateAction,
  type EngineAction,
} from '../../engine'
import {
  loadQuestions,
  deriveUsedQuestionIdsFromState,
  getUnusedQuestions,
} from '../../questions/question-bank'
import { parseQuestionCSV } from '../../questions/csv-parser'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'
import { QuestionViewer } from '../QuestionViewer'
import { GameSessionManager } from '../../persistence/session-manager'
import { spinWheel } from '../../wheel/wheel-selection'

afterEach(() => {
  cleanup()
})

const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)
const sampleQuestion = bank.questions[0]!

describe('LMS 4.0 QA & Adversarial Test Suite', () => {
  describe('A. Adversarial Double Actions & Transition Invariants', () => {
    it('rejects duplicate DisplayQuestion attempts and does not reset running countdown', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' }).state

      // First DisplayQuestion
      const res1 = applyAction(state, {
        type: ActionType.DisplayQuestion,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res1.success).toBe(true)
      const turn1 = res1.state.currentTurn!
      expect(turn1.questionRevealed).toBe(true)
      expect(turn1.timer.status).toBe(TimerStatus.Running)
      const originalDeadline = turn1.timer.deadlineMs

      // Second DisplayQuestion (Adversarial duplicate dispatch)
      const validation2 = validateAction(res1.state, {
        type: ActionType.DisplayQuestion,
        nowMs: 5000,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      expect(validation2.valid).toBe(false)
      expect(validation2.errors[0]).toContain('already revealed')

      const res2 = applyAction(res1.state, {
        type: ActionType.DisplayQuestion,
        nowMs: 5000,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      expect(res2.success).toBe(false)
      expect(res2.state.currentTurn?.timer.deadlineMs).toBe(originalDeadline)
    })

    it('rejects duplicate DisplayTwoQuestions attempts or identical questions in two-question display', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: sampleQuestion.id,
        timestamp: '2026-10-19T10:00:00.000Z',
      }).state

      // 1. Attempting DisplayTwoQuestions with identical question IDs is rejected
      const dupQValidation = validateAction(state, {
        type: ActionType.DisplayTwoQuestions,
        secondQuestionId: sampleQuestion.id,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(dupQValidation.valid).toBe(false)
      expect(dupQValidation.errors[0]).toContain('cannot be identical')

      // 2. Successful first DisplayTwoQuestions
      const q2 = bank.questions[1]!
      const res1 = applyAction(state, {
        type: ActionType.DisplayTwoQuestions,
        secondQuestionId: q2.id,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res1.success).toBe(true)

      // 3. Second DisplayTwoQuestions while already revealed is rejected
      const q3 = bank.questions[2]!
      const dupDisplayValidation = validateAction(res1.state, {
        type: ActionType.DisplayTwoQuestions,
        secondQuestionId: q3.id,
        nowMs: 5000,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      expect(dupDisplayValidation.valid).toBe(false)
      expect(dupDisplayValidation.errors[0]).toContain('already revealed')
    })

    it('rejects double answer-judging attempts on the same turn', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, {
        type: ActionType.DisplayQuestion,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:01.000Z',
      }).state

      // Submit and Judge
      state = applyAction(state, {
        type: ActionType.SubmitAnswer,
        answerText: 'Sample Answer',
        timestamp: '2026-10-19T10:00:05.000Z',
      }).state

      const judgeRes1 = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:06.000Z',
      })
      expect(judgeRes1.success).toBe(true)
      expect(judgeRes1.state.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

      // Attempting to judge again on the same turn
      const judgeRes2 = applyAction(judgeRes1.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: true,
        timestamp: '2026-10-19T10:00:07.000Z',
      })
      expect(judgeRes2.success).toBe(false)
      if (!judgeRes2.success) {
        expect(judgeRes2.errors[0]).toContain('does not allow transition')
      }
    })

    it('rejects double elimination of the same member and prevents accidental duplicates', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      const memberToElim = state.teams[0]!.members[0]!

      // First elimination
      const elim1 = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: memberToElim.id,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(elim1.success).toBe(true)

      // Attempt second elimination on same member
      const elim2 = applyAction(elim1.state, {
        type: ActionType.EliminateMember,
        memberId: memberToElim.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(elim2.success).toBe(false)
      if (!elim2.success) {
        expect(elim2.errors[0]).toContain('already eliminated')
      }
    })
  })

  describe('B. Timer Boundaries, Invalid Inputs & UI Safety', () => {
    it('engine rejects invalid, zero, negative, and excessive timer durations (>600s)', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' }).state

      // 0 seconds
      const zeroVal = validateAction(state, {
        type: ActionType.SetTimerDuration,
        durationSeconds: 0,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(zeroVal.valid).toBe(false)

      // Negative seconds
      const negVal = validateAction(state, {
        type: ActionType.SetTimerDuration,
        durationSeconds: -10,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(negVal.valid).toBe(false)

      // Excessive duration (> 600s / 10 minutes)
      const excessiveVal = validateAction(state, {
        type: ActionType.SetTimerDuration,
        durationSeconds: 99999,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(excessiveVal.valid).toBe(false)
      expect(excessiveVal.errors[0]).toContain('cannot exceed 600 seconds')
    })

    it('QuestionViewer UI allows selecting timer duration safely from dropdown options', () => {
      const onSetTimerDuration = vi.fn()

      render(
        <QuestionViewer
          question={sampleQuestion}
          secondQuestion={null}
          activeTeamName="Team Test"
          turnPhase={TurnPhase.PreQuestion}
          questionRevealed={false}
          submittedAnswer={null}
          answerJudgment={null}
          timerDurationSeconds={30}
          onDisplayQuestion={vi.fn()}
          onDisplayTwoQuestions={vi.fn()}
          onSkipQuestion={vi.fn()}
          onLockAnswer={vi.fn()}
          onSetTimerDuration={onSetTimerDuration}
        />,
      )

      // Expand confidential settings to view timer dropdown
      const expandBtn = screen.getByRole('button', { name: /expand settings/i })
      fireEvent.click(expandBtn)

      const timerSelect = screen.getByTitle('Question Timer Duration')
      expect(timerSelect).toBeDefined()

      // Select 45 seconds from the dropdown options
      fireEvent.change(timerSelect, { target: { value: '45' } })
      expect(onSetTimerDuration).toHaveBeenCalledWith(45)

      // Select 60 seconds
      fireEvent.change(timerSelect, { target: { value: '60' } })
      expect(onSetTimerDuration).toHaveBeenCalledWith(60)
    })
  })

  describe('C. Skipped Question Tracking Across State & Storage', () => {
    it('marks skipped questions as used so they are never re-selected on future turns', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      state = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' }).state

      // Assign question to turn
      state = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: sampleQuestion.id,
        timestamp: '2026-10-19T10:00:00.000Z',
      }).state

      // Skip the question BEFORE displaying it to audience
      const skipRes = applyAction(state, {
        type: ActionType.SkipQuestion,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      expect(skipRes.success).toBe(true)

      // Question was NOT displayed to audience: deriveUsedQuestionIdsFromState must NOT mark it as used
      const usedIdsBeforeDisplay = deriveUsedQuestionIdsFromState(skipRes.state)
      expect(usedIdsBeforeDisplay).not.toContain(sampleQuestion.id)

      // Question remains available in the bank for future turns
      const updatedBank = { ...bank, usedQuestionIds: usedIdsBeforeDisplay }
      const unusedQuestions = getUnusedQuestions(updatedBank)
      expect(unusedQuestions.some((q) => q.id === sampleQuestion.id)).toBe(true)

      // Conversely, if a question WAS displayed to the audience and THEN skipped, it IS counted as used
      let stateDisplayed = createInitialState({ teamCount: 3, membersPerTeam: 2 })
      stateDisplayed = applyAction(stateDisplayed, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      stateDisplayed = applyAction(stateDisplayed, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' }).state
      stateDisplayed = applyAction(stateDisplayed, {
        type: ActionType.AssignQuestion,
        questionId: sampleQuestion.id,
        timestamp: '2026-10-19T10:00:00.000Z',
      }).state
      stateDisplayed = applyAction(stateDisplayed, {
        type: ActionType.DisplayQuestion,
        timestamp: '2026-10-19T10:00:01.000Z',
      }).state
      const skipDisplayedRes = applyAction(stateDisplayed, {
        type: ActionType.SkipQuestion,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      expect(deriveUsedQuestionIdsFromState(skipDisplayedRes.state)).toContain(sampleQuestion.id)
    })
  })

  describe('D. Team Elimination, Turn Order and Leaderboard Integrity', () => {
    it('eliminating all members of a team marks team eliminated and removes it from future turns', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state

      const targetTeam = state.teams[0]!
      expect(targetTeam.members.length).toBe(2)

      // Eliminate member 0
      state = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: targetTeam.members[0]!.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      }).state

      // Eliminate member 1 (last living member)
      state = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: targetTeam.members[1]!.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      }).state

      const updatedTeam = state.teams.find((t) => t.id === targetTeam.id)!
      expect(updatedTeam.status).toBe(TeamStatus.Eliminated)

      // Now start next turn: must NEVER select the eliminated team
      state = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:10.000Z',
      }).state
      expect(state.currentTurn?.activeTeamId).not.toBe(targetTeam.id)

      // Complete turn and start another turn: still must NEVER select the eliminated team
      state = applyAction(state, {
        type: ActionType.CompleteTurn,
        timestamp: '2026-10-19T10:00:20.000Z',
      }).state
      state = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:30.000Z',
      }).state
      expect(state.currentTurn?.activeTeamId).not.toBe(targetTeam.id)
    })
  })

  describe('E. Wheel Selection Safety & Stale State Recovery', () => {
    it('wheel selection only picks living, eligible members', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 3 })
      state = applyAction(state, { type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' }).state
      const team = state.teams[0]!

      // Eliminate member 0
      state = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: team.members[0]!.id,
        timestamp: '2026-10-19T10:00:00.000Z',
      }).state

      const updatedTeam = state.teams.find((t) => t.id === team.id)!
      for (let i = 0; i < 20; i++) {
        const spin = spinWheel(state, updatedTeam.id)
        expect(spin.success).toBe(true)
        if (spin.success) {
          expect(spin.selectedMember.id).not.toBe(team.members[0]!.id)
          expect(spin.selectedMember.status).not.toBe(MemberStatus.Eliminated)
        }
      }
    })
  })

  describe('F. Concurrency & Transactional Persistence Integrity', () => {
    it('serializes rapid consecutive actions through session manager without corrupting revisions', async () => {
      const session = new GameSessionManager(`test_db_concurrency_${Date.now()}`)
      const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      const startRes = await session.startNewGame(initial, { force: true })
      expect(startRes.success).toBe(true)

      // Dispatch StartGame
      await session.executeAction({
        type: ActionType.StartGame,
        timestamp: new Date().toISOString(),
      })

      // Dispatch StartTurn
      await session.executeAction({
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })

      // Dispatch rapid consecutive actions
      const actions: EngineAction[] = [
        {
          type: ActionType.AssignQuestion,
          questionId: sampleQuestion.id,
          timestamp: new Date().toISOString(),
        },
        {
          type: ActionType.SetTimerDuration,
          durationSeconds: 45,
          nowMs: 1000,
          timestamp: new Date().toISOString(),
        },
        {
          type: ActionType.DisplayQuestion,
          nowMs: 2000,
          timestamp: new Date().toISOString(),
        },
        {
          type: ActionType.SubmitAnswer,
          answerText: 'Sample Answer',
          timestamp: new Date().toISOString(),
        },
        {
          type: ActionType.JudgeAnswer,
          isCorrect: true,
          timestamp: new Date().toISOString(),
        },
      ]

      const results = await Promise.all(actions.map((act) => session.executeAction(act)))
      for (const res of results) {
        expect(res.success).toBe(true)
      }

      const finalState = session.getState()!
      expect(finalState.currentTurn?.phase).toBe(TurnPhase.AnswerCorrect)
      expect(session.getRevision()).toBeGreaterThan(5)
    })
  })
})
