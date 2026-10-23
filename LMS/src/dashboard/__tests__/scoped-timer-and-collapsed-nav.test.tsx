import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { QuestionViewer } from '../QuestionViewer'
import { WheelSection } from '../WheelSection'
import { ActionType, TurnPhase } from '../../engine/types'
import { createInitialState } from '../../engine/state-factory'
import { GameSessionManager } from '../../persistence/session-manager'
import { loadQuestions } from '../../questions/question-bank'
import { parseQuestionCSV } from '../../questions/csv-parser'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'

const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)
const sampleQuestion = bank.questions[0]!
const secondQuestion = bank.questions[1]!

afterEach(() => {
  cleanup()
})

describe('Scoped Timer Duration & Collapsed Navbars', () => {
  it('QuestionViewer collapsed button does not contain the words "Controls & Actions"', () => {
    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.PreQuestion}
        questionRevealed={false}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    // Should NOT have the text "Controls & Actions"
    expect(screen.queryByText(/Controls & Actions/i)).not.toBeInTheDocument()
    // Should have the expand settings button with the down arrow
    const expandBtn = screen.getByLabelText(/expand settings/i)
    expect(expandBtn).toBeInTheDocument()
    expect(expandBtn.textContent?.trim()).toBe('▼')
  })

  it('Choice view does not display "Read both questions below. Click either question to reveal its options and start the timer!"', () => {
    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={secondQuestion}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    // Instructional paragraph must NOT be present
    expect(
      screen.queryByText(/Read both questions below\. Click either question to reveal its options and start the timer!/i),
    ).not.toBeInTheDocument()
    // Choice header badge should be present
    expect(screen.getByText(/Choice of Questions: Pick 1 to Answer/i)).toBeInTheDocument()
  })

  it('WheelSection has collapsible navbar for quick action controls', () => {
    const sampleState = createInitialState({ teamCount: 2, membersPerTeam: 4 })
    const activeTeam = sampleState.teams[0]!

    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={vi.fn()}
        onNoElimination={vi.fn()}
        onCompleteTurn={vi.fn()}
      />,
    )

    // Initially collapsed: Manual Eliminate, Second Chance, and No Elimination are hidden
    expect(screen.queryByText('Manual Eliminate...')).not.toBeInTheDocument()
    expect(screen.queryByText('No Elimination')).not.toBeInTheDocument()

    // Down arrow toggle button exists
    const expandBtn = screen.getByLabelText(/expand controls/i)
    expect(expandBtn).toBeInTheDocument()
    expect(expandBtn.textContent?.trim()).toBe('▼')

    // Click to expand
    fireEvent.click(expandBtn)

    // Controls are now visible
    expect(screen.getByText('Manual Eliminate...')).toBeInTheDocument()
    expect(screen.getByText('No Elimination')).toBeInTheDocument()

    // Up arrow collapse button is now present
    const collapseBtn = screen.getByLabelText(/collapse controls/i)
    expect(collapseBtn).toBeInTheDocument()

    // Click to collapse again
    fireEvent.click(collapseBtn)
    expect(screen.queryByText('Manual Eliminate...')).not.toBeInTheDocument()
    expect(screen.queryByText('No Elimination')).not.toBeInTheDocument()
  })

  it('changing timer duration from controls applies to that question only and subsequent turns reset to 30s', async () => {
    const session = new GameSessionManager(`test_scoped_timer_${Date.now()}`)
    const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
    await session.startNewGame(initial, { force: true })

    // Start game & start Turn 1
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-23T10:00:00.000Z' })
    await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-23T10:00:01.000Z' })

    // Verify Turn 1 defaults to 30 seconds (30,000ms)
    let state = session.getState()!
    expect(state.currentTurn?.turnNumber).toBe(1)
    expect(state.currentTurn?.timer.totalDurationMs).toBe(30_000)

    // Organiser edits timer to 60 seconds for Turn 1
    const editRes = await session.executeAction({
      type: ActionType.SetTimerDuration,
      durationSeconds: 60,
      timestamp: '2026-10-23T10:00:02.000Z',
    })
    expect(editRes.success).toBe(true)

    state = session.getState()!
    expect(state.currentTurn?.timer.totalDurationMs).toBe(60_000)
    expect(state.currentTurn?.timer.remainingMs).toBe(60_000)

    // Complete Turn 1
    await session.executeAction({
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-23T10:00:03.000Z',
    })
    await session.executeAction({
      type: ActionType.SubmitAnswer,
      answerText: 'A',
      timestamp: '2026-10-23T10:00:04.000Z',
    })
    await session.executeAction({
      type: ActionType.JudgeAnswer,
      isCorrect: true,
      timestamp: '2026-10-23T10:00:05.000Z',
    })
    await session.executeAction({
      type: ActionType.CompleteTurn,
      timestamp: '2026-10-23T10:00:06.000Z',
    })

    // Start Turn 2
    await session.executeAction({
      type: ActionType.StartTurn,
      timestamp: '2026-10-23T10:00:07.000Z',
    })

    state = session.getState()!
    expect(state.currentTurn?.turnNumber).toBe(2)
    // Turn 2 must reset back to 30 seconds (30,000ms)!
    expect(state.currentTurn?.timer.totalDurationMs).toBe(30_000)
    expect(state.currentTurn?.timer.remainingMs).toBe(30_000)
  })
})
