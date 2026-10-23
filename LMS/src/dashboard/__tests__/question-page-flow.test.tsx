/**
 * Question Page In-Place Flow Test Suite
 *
 * Validates:
 * 1. Question page has dropdowns for Domain, Difficulty, and Timer in both hidden and revealed states.
 * 2. Question page has small written actions for Complete Turn and Next Team Turn.
 * 3. Moving to the next team's turn remains on the question page without returning to dashboard.
 * 4. Changing domain or difficulty via dropdown triggers the handler.
 * 5. Changing timer via dropdown triggers onSetTimerDuration.
 */

import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { QuestionViewer } from '../QuestionViewer'
import { TurnPhase } from '../../engine/types'
import { loadQuestions } from '../../questions/question-bank'
import { parseQuestionCSV } from '../../questions/csv-parser'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'

afterEach(() => {
  cleanup()
})

const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)
const sampleQuestion = bank.questions[0]!

describe('Question Page In-Place Controls & Flow', () => {
  it('renders Domain, Difficulty, and Timer dropdowns and small action buttons when question is revealed', () => {
    const onStartNextTurn = vi.fn()
    const onCompleteTurn = vi.fn()
    const onChangeDomain = vi.fn()
    const onChangeDifficulty = vi.fn()
    const onSetTimerDuration = vi.fn()

    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        isFullScreen={true}
        submittedAnswer={null}
        answerJudgment={null}
        activeDomain="all"
        activeDifficulty="all"
        timerDurationSeconds={30}
        onCompleteTurn={onCompleteTurn}
        onStartNextTurn={onStartNextTurn}
        onChangeDomain={onChangeDomain}
        onChangeDifficulty={onChangeDifficulty}
        onSetTimerDuration={onSetTimerDuration}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    // Verify confidential state by default (dropdowns hidden from participants)
    expect(screen.queryByRole('combobox', { name: /Domain:/i })).toBeNull()
    const expandBtn = screen.getByRole('button', { name: /Expand Settings/i })
    expect(expandBtn).toBeInTheDocument()

    // Click arrow to expand confidential settings
    fireEvent.click(expandBtn)

    // Verify Dropdowns now visible
    const domainSelect = screen.getByRole('combobox', { name: /Domain:/i }) as HTMLSelectElement
    expect(domainSelect).toBeInTheDocument()
    expect(domainSelect.value).toBe('all')

    const diffSelect = screen.getByRole('combobox', { name: /Difficulty:/i }) as HTMLSelectElement
    expect(diffSelect).toBeInTheDocument()
    expect(diffSelect.value).toBe('all')

    const timerSelect = screen.getByRole('combobox', { name: /Timer:/i }) as HTMLSelectElement
    expect(timerSelect).toBeInTheDocument()
    expect(timerSelect.value).toBe('30')

    // Verify Small Written Buttons
    const completeBtn = screen.getByRole('button', { name: /Complete Turn/i })
    expect(completeBtn).toBeInTheDocument()

    const nextTeamBtn = screen.getByRole('button', { name: /Next Team Turn/i })
    expect(nextTeamBtn).toBeInTheDocument()

    // Test Changing Domain
    fireEvent.change(domainSelect, { target: { value: 'web_dev' } })
    expect(onChangeDomain).toHaveBeenCalledWith('web_dev')

    // Test Changing Difficulty
    fireEvent.change(diffSelect, { target: { value: 'hard' } })
    expect(onChangeDifficulty).toHaveBeenCalledWith('hard')

    // Test Changing Timer
    fireEvent.change(timerSelect, { target: { value: '45' } })
    expect(onSetTimerDuration).toHaveBeenCalledWith(45)

    // Test clicking Complete Turn and Next Team Turn
    fireEvent.click(completeBtn)
    expect(onCompleteTurn).toHaveBeenCalledTimes(1)

    fireEvent.click(nextTeamBtn)
    expect(onStartNextTurn).toHaveBeenCalledTimes(1)

    // Collapse again
    const collapseBtn = screen.getByRole('button', { name: /Collapse Settings/i })
    fireEvent.click(collapseBtn)
    expect(screen.queryByRole('combobox', { name: /Domain:/i })).toBeNull()
  })

  it('renders dropdowns and Next Team Turn button on the pre-question screen as well', () => {
    const onStartNextTurn = vi.fn()
    const onCompleteTurn = vi.fn()

    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Beta"
        turnPhase={TurnPhase.PreQuestion}
        questionRevealed={false}
        isFullScreen={true}
        submittedAnswer={null}
        answerJudgment={null}
        activeDomain="ai_ml"
        activeDifficulty="medium"
        timerDurationSeconds={60}
        onCompleteTurn={onCompleteTurn}
        onStartNextTurn={onStartNextTurn}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    // Expand confidential settings on pre-question screen
    const expandBtn = screen.getByRole('button', { name: /Expand Settings/i })
    expect(expandBtn).toBeInTheDocument()
    fireEvent.click(expandBtn)

    // Verify Dropdowns exist on pre-question screen
    const domainSelect = screen.getByRole('combobox', { name: /Domain:/i }) as HTMLSelectElement
    expect(domainSelect).toBeInTheDocument()
    expect(domainSelect.value).toBe('ai_ml')

    const diffSelect = screen.getByRole('combobox', { name: /Difficulty:/i }) as HTMLSelectElement
    expect(diffSelect).toBeInTheDocument()
    expect(diffSelect.value).toBe('medium')

    const timerSelect = screen.getByRole('combobox', { name: /Timer:/i }) as HTMLSelectElement
    expect(timerSelect).toBeInTheDocument()
    expect(timerSelect.value).toBe('60')

    // Small written buttons
    expect(screen.getByRole('button', { name: /Next Team Turn/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Complete Turn/i })).toBeInTheDocument()
  })

  it('provides Next Team Turn in the result card on correct answer without returning to dashboard', () => {
    const onStartNextTurn = vi.fn()

    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Gamma"
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        isFullScreen={true}
        submittedAnswer="Sample Answer"
        answerJudgment={true}
        onStartNextTurn={onStartNextTurn}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    // Result card shows ANSWER MARKED CORRECT and Next Team Turn
    expect(screen.getByText(/ANSWER MARKED CORRECT/i)).toBeInTheDocument()
    const nextBtn = screen.getByRole('button', { name: /Next Team Turn →/i })
    expect(nextBtn).toBeInTheDocument()

    fireEvent.click(nextBtn)
    expect(onStartNextTurn).toHaveBeenCalledTimes(1)
  })

  it('highlights wrong answer in red and correct answer in green when answer is marked incorrect', () => {
    // Pick an option that is not the correct answer for the wrong submission
    const wrongOpt = sampleQuestion.options.find((o) => o !== sampleQuestion.correctAnswer)!
    const correctOpt = sampleQuestion.correctAnswer

    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Delta"
        turnPhase={TurnPhase.AnswerWrong}
        questionRevealed={true}
        isFullScreen={true}
        submittedAnswer={wrongOpt}
        answerJudgment={false}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    // Verify incorrect answer banner is NOT visible
    expect(screen.queryByText(/ANSWER MARKED INCORRECT/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Moving to Spin the Wheel/i)).not.toBeInTheDocument()

    // Find the wrong option button and correct option button
    const buttons = screen.getAllByRole('button')
    const wrongBtn = buttons.find((b) => b.textContent?.includes(wrongOpt))
    const correctBtn = buttons.find((b) => b.textContent?.includes(correctOpt))

    expect(wrongBtn).toBeDefined()
    expect(wrongBtn?.className).toContain('border-red-600')
    expect(wrongBtn?.className).toContain('bg-red-100')

    expect(correctBtn).toBeDefined()
    expect(correctBtn?.className).toContain('border-emerald-600')
    expect(correctBtn?.className).toContain('bg-emerald-100')
  })
})
