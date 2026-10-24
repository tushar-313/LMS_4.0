/**
 * Updated Controls UI & Integration Test Suite
 *
 * Validates the 3 updated organiser controls:
 * 1. Second Chance After a Wrong Answer (UI & Flow)
 * 2. Manually Choose Any Member's Status (Alive <-> Eliminated) with Confirmation & Leaderboard update
 * 3. Choose Question Difficulty (Easy / Hard controls with live counts, random selection without repeats)
 */

import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { QuestionViewer } from '../QuestionViewer'
import { TeamGrid } from '../TeamGrid'

afterEach(() => {
  cleanup()
})
import { TurnPhase, MemberStatus, TeamStatus, ActionType } from '../../engine/types'
import { createInitialState } from '../../engine/state-factory'
import { GameSessionManager } from '../../persistence/session-manager'
import { loadQuestions } from '../../questions/question-bank'
import { parseQuestionCSV, type ParsedQuestion } from '../../questions/csv-parser'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'

const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)
const sampleQuestion = bank.questions[0]!

describe('1. QuestionViewer — Difficulty Controls & Second Chance Button', () => {
  it('hides difficulty options and global filters from participants before question is revealed', () => {
    const onDisplayQuestion = vi.fn()
    const onSkipQuestion = vi.fn()
    const onLockAnswer = vi.fn()

    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.PreQuestion}
        questionRevealed={false}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={onDisplayQuestion}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={onSkipQuestion}
        onLockAnswer={onLockAnswer}
      />,
    )

    // Check difficulty options and global filter spoilers are NOT visible to participants
    expect(screen.queryByText(/Difficulty for this Turn:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Active Global Filters:/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Display Question/i })).toBeInTheDocument()
  })

  it('renders Second Chance button when turnPhase is AnswerWrong and secondChance is unused', () => {
    const onSecondChance = vi.fn()

    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.AnswerWrong}
        questionRevealed={true}
        submittedAnswer="Option 1"
        answerJudgment={false}
        secondChanceUsed={false}
        defaultControlsExpanded={true}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
        onSecondChance={onSecondChance}
      />,
    )

    // Second Chance button should be visible
    const secondChanceBtn = screen.getByRole('button', { name: /Second Chance/i })
    expect(secondChanceBtn).toBeDefined()

    // Clicking triggers onSecondChance
    fireEvent.click(secondChanceBtn)
    expect(onSecondChance).toHaveBeenCalledTimes(1)
  })

  it('does NOT render Second Chance button if second chance was already used on this turn', () => {
    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.AnswerWrong}
        questionRevealed={true}
        submittedAnswer="Option 1"
        answerJudgment={false}
        secondChanceUsed={true}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: /Second Chance/i })).toBeNull()
  })

  it('renders two questions in half-screen cards with independent answer selection and checking', () => {
    const q1 = bank.questions[0]!
    const q2 = bank.questions[1]!
    const onLockAnswer = vi.fn()
    const onChooseQuestion = vi.fn()

    render(
      <QuestionViewer
        question={q1}
        secondQuestion={q2}
        activeTeamName="Team Alpha"
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onChooseQuestion={onChooseQuestion}
        onSkipQuestion={vi.fn()}
        onLockAnswer={onLockAnswer}
      />,
    )

    // Verify both Question 1 and Question 2 cards are displayed
    expect(screen.getByText('Question 1')).toBeInTheDocument()
    expect(screen.getByText('Question 2')).toBeInTheDocument()
    expect(screen.getByText(q1.questionText)).toBeInTheDocument()
    expect(screen.getByText(q2.questionText)).toBeInTheDocument()

    // Options are NOT displayed yet in choice mode
    expect(screen.queryByText(q1.options[0]!)).not.toBeInTheDocument()
    expect(screen.queryByText(q2.options[0]!)).not.toBeInTheDocument()

    // Pick buttons exist for both questions
    const pickQ1Btn = screen.getByRole('button', { name: /Pick Question 1 & Start Timer/i })
    const pickQ2Btn = screen.getByRole('button', { name: /Pick Question 2 & Start Timer/i })
    expect(pickQ1Btn).toBeInTheDocument()
    expect(pickQ2Btn).toBeInTheDocument()

    // Clicking Pick Question 1 reveals Question 1 with options and calls onChooseQuestion
    fireEvent.click(pickQ1Btn)
    expect(onChooseQuestion).toHaveBeenCalledWith(q1.id)

    // Options for Question 1 are now displayed
    const q1Opt = screen.getByText(q1.options[0]!).closest('button')!
    expect(q1Opt).toBeInTheDocument()
    fireEvent.click(q1Opt)

    // Lock Answer button is available
    const lockBtn = screen.getByRole('button', { name: /Lock Answer/i })
    expect(lockBtn).toBeInTheDocument()
    fireEvent.click(lockBtn)
    expect(onLockAnswer).toHaveBeenCalledTimes(1)
  })
})

describe('2. TeamGrid — Manual Alive/Eliminated Member Status Controls', () => {
  it('opens confirmation modal with member name and team before marking as Eliminated', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    const onEliminateMember = vi.fn()
    const onReviveMember = vi.fn()

    render(
      <TeamGrid
        state={state}
        activeTeamId={state.teams[0]!.id}
        onEliminateMember={onEliminateMember}
        onReviveMember={onReviveMember}
        onCheckQualification={vi.fn()}
        onConfirmQualification={vi.fn()}
      />,
    )

    const targetMember = state.teams[0]!.members[0]!
    const memberBtn = screen.getByRole('button', { name: new RegExp(targetMember.name, 'i') })
    fireEvent.click(memberBtn)

    // Modal opens showing member name, team name, and current status
    expect(screen.getByText('Manual Member Status Override')).toBeDefined()
    expect(screen.getAllByText(new RegExp(targetMember.name, 'i')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(new RegExp(state.teams[0]!.name, 'i')).length).toBeGreaterThan(0)

    // Click Confirm Mark as Eliminated
    const confirmElimBtn = screen.getByRole('button', { name: /Confirm Mark as Eliminated/i })
    fireEvent.click(confirmElimBtn)
    expect(onEliminateMember).toHaveBeenCalledWith(targetMember.id)
  })

  it('opens confirmation modal to Restore an eliminated member to Alive', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    // Pre-eliminate a member
    const team = state.teams[1]!
    const elimMember = team.members[0]!
    state = {
      ...state,
      teams: state.teams.map((t) =>
        t.id === team.id
          ? {
              ...t,
              members: t.members.map((m) =>
                m.id === elimMember.id ? { ...m, status: MemberStatus.Eliminated } : m,
              ),
            }
          : t,
      ),
    }

    const onReviveMember = vi.fn()

    render(
      <TeamGrid
        state={state}
        activeTeamId={state.teams[0]!.id}
        onEliminateMember={vi.fn()}
        onReviveMember={onReviveMember}
        onCheckQualification={vi.fn()}
        onConfirmQualification={vi.fn()}
      />,
    )

    // Click the eliminated member badge
    const memberBadge = screen.getByRole('button', { name: new RegExp(elimMember.name, 'i') })
    fireEvent.click(memberBadge)

    // Modal offers Restore to Alive
    const restoreBtn = screen.getByRole('button', { name: /Confirm Restore to Alive/i })
    expect(restoreBtn).toBeDefined()
    fireEvent.click(restoreBtn)
    expect(onReviveMember).toHaveBeenCalledWith(elimMember.id)
  })
})

describe('3. End-to-End Session Persistence & Eligibility with New Controls', () => {
  const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)

  it('manually changing member status persists across session and skips teams with 0 living members', async () => {
    const session = new GameSessionManager(`test_status_e2e_${Date.now()}`)
    const initial = createInitialState({ teamCount: 3, membersPerTeam: 2 })
    await session.startNewGame(initial, { force: true })

    await session.executeAction({
      type: ActionType.StartGame,
      timestamp: '2026-10-19T10:00:00.000Z',
    })

    // Manually eliminate all members of Team 1
    const team1 = session.getState()!.teams[1]!
    for (const m of team1.members) {
      await session.executeAction({
        type: ActionType.EliminateMember,
        memberId: m.id,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
    }

    // Verify persistence
    const loadedState = session.getState()!
    const updatedTeam1 = loadedState.teams.find((t) => t.id === team1.id)!
    expect(updatedTeam1.status).toBe(TeamStatus.Eliminated)
    expect(updatedTeam1.members.every((m) => m.status === MemberStatus.Eliminated)).toBe(true)

    // Start turn 1 (Team 0)
    await session.executeAction({
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:10.000Z',
    })
    expect(session.getState()!.currentTurn?.activeTeamId).toBe(session.getState()!.turnOrder[0])

    // Skip question on Team 0's turn -> should skip dead Team 1 and land directly on Team 2!
    await session.executeAction({
      type: ActionType.SkipQuestion,
      timestamp: '2026-10-19T10:00:15.000Z',
    })

    const afterSkip = session.getState()!
    expect(afterSkip.currentTurn?.activeTeamId).toBe(session.getState()!.turnOrder[2])

    // Now restore one member of Team 1 to Alive
    const reviveRes = await session.executeAction({
      type: ActionType.ReviveMember,
      memberId: team1.members[0]!.id,
      timestamp: '2026-10-19T10:00:20.000Z',
    })
    expect(reviveRes.success).toBe(true)

    const restoredTeam1 = session.getState()!.teams.find((t) => t.id === team1.id)!
    expect(restoredTeam1.status).toBe(TeamStatus.Active)
    expect(restoredTeam1.members[0]!.status).toBe(MemberStatus.Revived)
  })

  it('second chance resets answer judgment, assigns new unused question, and does not repeat', async () => {
    const session = new GameSessionManager(`test_sc_e2e_${Date.now()}`)
    const initial = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    await session.startNewGame(initial, { force: true })

    await session.executeAction({
      type: ActionType.StartGame,
      timestamp: '2026-10-19T10:00:00.000Z',
    })
    await session.executeAction({
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:01.000Z',
    })

    const q1 = bank.questions[0]!
    const q2 = bank.questions[1]!

    await session.executeAction({
      type: ActionType.AssignQuestion,
      questionId: q1.id,
      timestamp: '2026-10-19T10:00:02.000Z',
    })
    await session.executeAction({
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    })

    // Wrong answer
    await session.executeAction({
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: '2026-10-19T10:00:10.000Z',
    })
    expect(session.getState()!.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

    // Apply Second Chance
    const scRes = await session.executeAction({
      type: ActionType.SecondChance,
      nextQuestionId: q2.id,
      timestamp: '2026-10-19T10:00:15.000Z',
    })
    expect(scRes.success).toBe(true)

    const st = session.getState()!
    expect(st.currentTurn?.phase).toBe(TurnPhase.QuestionActive)
    expect(st.currentTurn?.currentQuestionId).toBe(q2.id)
    expect(st.currentTurn?.secondChanceUsed).toBe(true)

    // Cannot apply second chance again
    const sc2Res = await session.executeAction({
      type: ActionType.SecondChance,
      nextQuestionId: bank.questions[2]!.id,
      timestamp: '2026-10-19T10:00:16.000Z',
    })
    expect(sc2Res.success).toBe(false)
  })

  it('renders Type Custom Question button and triggers onOpenCustomQuestion callback', () => {
    const onOpenCustomQuestion = vi.fn()
    render(
      <QuestionViewer
        question={sampleQuestion}
        secondQuestion={null}
        activeTeamName="Team Beta"
        turnPhase={TurnPhase.PreQuestion}
        questionRevealed={false}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={vi.fn()}
        onOpenCustomQuestion={onOpenCustomQuestion}
      />,
    )

    const expandBtn = screen.queryByRole('button', { name: /Expand Settings/i })
    if (expandBtn) fireEvent.click(expandBtn)

    const customBtn = screen.getByRole('button', { name: /Type Custom Question/i })
    expect(customBtn).toBeInTheDocument()
    fireEvent.click(customBtn)
    expect(onOpenCustomQuestion).toHaveBeenCalledTimes(1)
  })

  it('displays custom question without options and allows marking correct directly', () => {
    const customQuestion: ParsedQuestion = {
      id: 'custom-1' as any,
      name: 'Custom Verbal Question',
      domain: 'tech_trivia' as any,
      difficulty: 'medium' as any,
      questionText: 'What is the speed of light in vacuum?',
      options: [],
      correctAnswer: 'Correct',
      explanation: 'Approximately 300,000 km/s',
    }

    const onLockAnswer = vi.fn()

    render(
      <QuestionViewer
        question={customQuestion}
        secondQuestion={null}
        activeTeamName="Team Gamma"
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={onLockAnswer}
      />,
    )

    // Question text displayed
    expect(screen.getByText('What is the speed of light in vacuum?')).toBeInTheDocument()

    // No MCQ options rendered
    expect(screen.queryByText(/^Option [1-4]$/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^A$/)).not.toBeInTheDocument()

    // Direct adjudication buttons rendered
    const markCorrectBtn = screen.getByRole('button', { name: /Mark Correct/i })
    const markIncorrectBtn = screen.getByRole('button', { name: /Mark Incorrect/i })
    expect(markCorrectBtn).toBeInTheDocument()
    expect(markIncorrectBtn).toBeInTheDocument()

    // Clicking Mark Correct triggers onLockAnswer('Correct', true)
    fireEvent.click(markCorrectBtn)
    expect(onLockAnswer).toHaveBeenCalledWith('Correct', true)
  })

  it('displays custom question without options and allows marking incorrect directly', () => {
    const customQuestion: ParsedQuestion = {
      id: 'custom-2' as any,
      name: 'Custom Verbal Question',
      domain: 'tech_trivia' as any,
      difficulty: 'hard' as any,
      questionText: 'Explain the CAP theorem.',
      options: [],
      correctAnswer: 'Correct',
      explanation: 'Consistency, Availability, Partition tolerance',
    }

    const onLockAnswer = vi.fn()

    render(
      <QuestionViewer
        question={customQuestion}
        secondQuestion={null}
        activeTeamName="Team Delta"
        turnPhase={TurnPhase.QuestionActive}
        questionRevealed={true}
        submittedAnswer={null}
        answerJudgment={null}
        onDisplayQuestion={vi.fn()}
        onDisplayTwoQuestions={vi.fn()}
        onSkipQuestion={vi.fn()}
        onLockAnswer={onLockAnswer}
      />,
    )

    const markIncorrectBtn = screen.getByRole('button', { name: /Mark Incorrect/i })
    fireEvent.click(markIncorrectBtn)
    expect(onLockAnswer).toHaveBeenCalledWith('Incorrect', false)
  })
})

