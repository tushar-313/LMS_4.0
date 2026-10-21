/**
 * Incremental Updates Test Suite
 *
 * Validates LMS 4.0 requirements:
 * 1. Default Timer 30 seconds, edit duration before display, countdown starts only on display, expiry never auto-locks.
 * 2. Keep explanations hidden by default from audience; organizer-only toggle reveals it.
 * 3. Global domain and difficulty settings persist across turns/refresh, no silent fallback, no duplicate questions.
 * 4. Separate question selection from question display.
 */

import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { QuestionViewer } from '../QuestionViewer'
import {
  ActionType,
  TurnPhase,
  TimerStatus,
  MemberStatus,
  createInitialState,
  DEFAULT_TIMER_DURATION_MS,
  applyAction,
} from '../../engine'
import {
  loadQuestions,
  selectRandomQuestion,
  getFilterCounts,
} from '../../questions/question-bank'
import { parseQuestionCSV } from '../../questions/csv-parser'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'

afterEach(() => {
  cleanup()
})

const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)
const sampleQuestion = bank.questions[0]!

describe('LMS 4.0 Incremental Updates', () => {
  describe('1. Default Timer: 30 Seconds & Question Display Flow', () => {
    it('initializes game turns with default timer of 30 seconds', () => {
      expect(DEFAULT_TIMER_DURATION_MS).toBe(30_000)

      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      const startRes = applyAction(state, {
        type: ActionType.StartGame,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(startRes.success).toBe(true)
      state = startRes.state

      const turnRes = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(turnRes.success).toBe(true)
      const turn = turnRes.state.currentTurn!
      expect(turn.timer.totalDurationMs).toBe(30_000)
      expect(turn.timer.remainingMs).toBe(30_000)
      expect(turn.timer.status).toBe(TimerStatus.Inactive)
      expect(turn.questionRevealed).toBe(false)
    })

    it('provides timer duration editing with presets and custom input before question is displayed', () => {
      const onSetTimerDuration = vi.fn()
      const onDisplayQuestion = vi.fn()

      render(
        <QuestionViewer
          question={sampleQuestion}
          secondQuestion={null}
          activeTeamName="Team Beta"
          turnPhase={TurnPhase.PreQuestion}
          questionRevealed={false}
          submittedAnswer={null}
          answerJudgment={null}
          activeDomain="all"
          activeDifficulty="all"
          timerDurationSeconds={30}
          onDisplayQuestion={onDisplayQuestion}
          onDisplayTwoQuestions={vi.fn()}
          onSkipQuestion={vi.fn()}
          onLockAnswer={vi.fn()}
          onSetTimerDuration={onSetTimerDuration}
        />,
      )

      // Timer editor is visible in hidden state
      expect(screen.getByText(/Question Timer Duration:/i)).toBeDefined()
      expect(screen.queryByText(/30s configured/i)).toBeNull()

      // Quick presets are available (10s, 30s, 60s)
      const preset60 = screen.getByRole('button', { name: '60s' })
      expect(preset60).toBeDefined()
      fireEvent.click(preset60)
      expect(onSetTimerDuration).toHaveBeenCalledWith(60)

      // Custom duration input with Apply button
      const customInput = screen.getByLabelText(/Custom Duration \(sec\):/i) as HTMLInputElement
      fireEvent.change(customInput, { target: { value: '25' } })
      const applyBtn = screen.getByRole('button', { name: 'Apply' })
      fireEvent.click(applyBtn)
      expect(onSetTimerDuration).toHaveBeenCalledWith(25)

      // Question text must NOT be visible before display
      expect(screen.queryByText(sampleQuestion.questionText)).toBeNull()

      // Clicking Display Question invokes callback
      const displayBtn = screen.getByRole('button', { name: /Display Question & Start Timer/i })
      fireEvent.click(displayBtn)
      expect(onDisplayQuestion).toHaveBeenCalledTimes(1)
    })

    it('starts timer countdown only when Display Question is clicked, using the configured duration', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      const startRes = applyAction(state, {
        type: ActionType.StartGame,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(startRes.success).toBe(true)

      // 1. Start turn
      let res = applyAction(startRes.state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(res.state.currentTurn?.timer.status).toBe(TimerStatus.Inactive)

      // 2. Adjust duration to 45 seconds before displaying
      res = applyAction(res.state, {
        type: ActionType.SetTimerDuration,
        durationSeconds: 45,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.state.currentTurn?.timer.totalDurationMs).toBe(45_000)
      expect(res.state.currentTurn?.timer.remainingMs).toBe(45_000)
      expect(res.state.currentTurn?.timer.status).toBe(TimerStatus.Inactive)

      // 3. Display question -> starts timer countdown from 45 seconds
      res = applyAction(res.state, {
        type: ActionType.DisplayQuestion,
        nowMs: 5000,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      expect(res.state.currentTurn?.questionRevealed).toBe(true)
      expect(res.state.currentTurn?.timer.status).toBe(TimerStatus.Running)
      expect(res.state.currentTurn?.timer.totalDurationMs).toBe(45_000)
      expect(res.state.currentTurn?.timer.deadlineMs).toBe(5000 + 45_000)
    })

    it('timer expiry never automatically locks an answer, eliminates members, or advances game', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      const startRes = applyAction(state, {
        type: ActionType.StartGame,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(startRes.success).toBe(true)

      // Start turn and display question
      let res = applyAction(startRes.state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      res = applyAction(res.state, {
        type: ActionType.DisplayQuestion,
        nowMs: 1000,
        timestamp: '2026-10-19T10:00:01.000Z',
      })

      // Expire timer
      res = applyAction(res.state, {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:00:31.000Z',
      })
      expect(res.success).toBe(true)
      const turn = res.state.currentTurn!
      expect(turn.phase).toBe(TurnPhase.TimerExpired)
      expect(turn.timer.status).toBe(TimerStatus.Expired)

      // Answer was NOT locked
      expect(turn.submittedAnswer).toBeNull()
      expect(turn.answerJudgment).toBeNull()

      // No team member was eliminated
      const aliveMembers = res.state.teams
        .flatMap((t) => t.members)
        .filter((m) => m.status === MemberStatus.Active)
      expect(aliveMembers.length).toBe(8)

      // Game is still on Turn 1 (not advanced)
      expect(turn.turnNumber).toBe(1)
    })
  })

  describe('2. Keep Explanations Hidden from Audience', () => {
    it('does NOT display explanation by default when answer is judged, but provides organizer toggle', () => {
      const questionWithExplanation = bank.questions.find((q) => q.explanation && q.explanation.trim().length > 0)!
      expect(questionWithExplanation).toBeDefined()

      render(
        <QuestionViewer
          question={questionWithExplanation}
          secondQuestion={null}
          activeTeamName="Team Gamma"
          turnPhase={TurnPhase.QuestionActive}
          questionRevealed={true}
          submittedAnswer={questionWithExplanation.correctAnswer}
          answerJudgment={true}
          onDisplayQuestion={vi.fn()}
          onDisplayTwoQuestions={vi.fn()}
          onSkipQuestion={vi.fn()}
          onLockAnswer={vi.fn()}
        />,
      )

      // Correct answer option is displayed and result banner is omitted
      expect(screen.queryByText(/Result: CORRECT/i)).toBeNull()
      expect(screen.getAllByText(questionWithExplanation.correctAnswer).length).toBeGreaterThanOrEqual(1)

      // Explanation is NOT displayed in DOM by default
      expect(screen.queryByText(questionWithExplanation.explanation)).toBeNull()

      // Organizer-only toggle button IS visible
      const toggleBtn = screen.getByRole('button', { name: /View Explanation \(Organiser Only\)/i })
      expect(toggleBtn).toBeDefined()

      // Clicking reveals explanation
      fireEvent.click(toggleBtn)
      expect(screen.getByText(questionWithExplanation.explanation)).toBeDefined()
      expect(screen.getByText(/Organiser-Only Explanation:/i)).toBeDefined()

      // Clicking again hides explanation
      const hideBtn = screen.getByRole('button', { name: /Hide Organiser Explanation/i })
      fireEvent.click(hideBtn)
      expect(screen.queryByText(questionWithExplanation.explanation)).toBeNull()
    })
  })

  describe('3. Global Domain and Difficulty Settings & Persistence', () => {
    it('initializes global filters and updates via SetGlobalQuestionFilters action', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      expect(state.activeDomain).toBe('all')
      expect(state.activeDifficulty).toBe('all')

      // Update global filter to Web Dev + Easy
      const res = applyAction(state, {
        type: ActionType.SetGlobalQuestionFilters,
        domain: 'web_dev',
        difficulty: 'easy',
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(res.success).toBe(true)
      expect(res.state.activeDomain).toBe('web_dev')
      expect(res.state.activeDifficulty).toBe('easy')

      // Verified stored in event history
      const filterEvent = res.state.eventHistory.find((e) => e.type === 'global_filters_updated')
      expect(filterEvent).toBeDefined()
      expect(filterEvent?.payload).toEqual({ domain: 'web_dev', difficulty: 'easy' })
    })

    it('selects questions matching active domain and difficulty without repeating', () => {
      const filter = { domain: 'web_dev', difficulty: 'easy' }
      const counts = getFilterCounts(bank, filter)
      expect(counts.total).toBeGreaterThan(0)

      let currentBank = bank
      const usedIds = new Set<string>()

      for (let i = 0; i < counts.total; i++) {
        const selection = selectRandomQuestion(currentBank, filter)
        expect(selection.success).toBe(true)
        if (!selection.success) return

        expect(selection.question.difficulty.toLowerCase()).toBe('easy')
        expect(selection.question.domain.toLowerCase()).toBe('web_dev')
        expect(usedIds.has(selection.question.id)).toBe(false)
        usedIds.add(selection.question.id)

        currentBank = {
          ...currentBank,
          usedQuestionIds: Array.from(usedIds),
        }
      }

      // When exhausted, does NOT silently fall back to another domain or difficulty
      const exhaustedSelection = selectRandomQuestion(currentBank, filter)
      expect(exhaustedSelection.success).toBe(false)
      if (!exhaustedSelection.success) {
        expect(exhaustedSelection.error).toContain('web_dev')
        expect(exhaustedSelection.error).toContain('EASY')
      }
    })

    it('handles Second Chance using the active global filters and never repeats', () => {
      const filter = { domain: 'ai_ml', difficulty: 'easy' }
      const firstSelection = selectRandomQuestion(bank, filter)
      expect(firstSelection.success).toBe(true)
      if (!firstSelection.success) return

      const updatedBank = {
        ...bank,
        usedQuestionIds: [firstSelection.question.id],
      }

      const secondChanceSelection = selectRandomQuestion(updatedBank, filter)
      expect(secondChanceSelection.success).toBe(true)
      if (!secondChanceSelection.success) return

      expect(secondChanceSelection.question.id).not.toBe(firstSelection.question.id)
      expect(secondChanceSelection.question.domain.toLowerCase()).toBe('ai_ml')
      expect(secondChanceSelection.question.difficulty.toLowerCase()).toBe('easy')
    })
  })
})
