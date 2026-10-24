import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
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

describe('QuestionViewer Click-Outside Collapse and Member Names Display', () => {
  it('automatically collapses controls when clicking outside the expanded control strip', () => {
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
        defaultControlsExpanded={true}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />
    )

    // Control strip should initially be expanded
    expect(screen.getByRole('button', { name: /collapse settings/i })).toBeInTheDocument()

    // Clicking anywhere outside the control strip should automatically collapse it
    act(() => {
      fireEvent.mouseDown(document.body)
    })

    // Now it should be collapsed (showing the expand button)
    expect(screen.getByRole('button', { name: /expand settings/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /collapse settings/i })).not.toBeInTheDocument()
  })

  it('displays clean active team name on question screens without member chip pills', () => {
    const memberNames = ['Alice Smith', 'Bob Jones', 'Charlie Brown', 'Diana Prince']

    const { rerender } = render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        activeTeamMemberNames={memberNames}
        turnPhase={TurnPhase.PreQuestion}
        questionRevealed={false}
        isFullScreen={true}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />
    )

    // Verify team name is shown and member chips are not displayed
    expect(screen.getAllByText('Team Alpha').length).toBeGreaterThan(0)
    expect(screen.queryByText('Alice Smith')).not.toBeInTheDocument()
    expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument()

    // Now reveal question
    rerender(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        activeTeamMemberNames={memberNames}
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        isFullScreen={true}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />
    )

    // Verify clean team name remains without member chips
    expect(screen.getByText('Team Alpha')).toBeInTheDocument()
    expect(screen.queryByText('Alice Smith')).not.toBeInTheDocument()
    expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument()
  })
})
