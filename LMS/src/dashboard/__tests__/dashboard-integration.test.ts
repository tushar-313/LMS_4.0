import { describe, expect, it } from 'vitest'
import { GameSessionManager } from '../../persistence/session-manager'
import {
  ActionType,
  GamePhase,
  MemberStatus,
  TurnPhase,
} from '../../engine/types'
import { parseQuestionCSV } from '../../questions/csv-parser'
import {
  loadQuestions,
  selectRandomQuestion,
  syncUsedQuestionsFromGameState,
} from '../../questions/question-bank'
import { spinWheel } from '../../wheel/wheel-selection'
import { createInitialState } from '../../engine/state-factory'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'

describe('Dashboard End-to-End Workflow Integration', () => {
  it('runs complete turn flow: setup -> start -> auto-question -> timer -> answer check -> judgment -> wheel -> elimination', async () => {
    const session = new GameSessionManager(`test_db_integration_${Date.now()}`)
    const parseRes = parseQuestionCSV(testingQuestionBankCSV)
    let bank = loadQuestions(parseRes.questions)

    // 1. Setup with 20 teams (4 members each as required for the event)
    const initial = createInitialState({ teamCount: 20, membersPerTeam: 4 })
    const initRes = await session.startNewGame(initial, { force: true })
    expect(initRes.success).toBe(true)
    let state = session.getState()!
    expect(state.teams).toHaveLength(20)
    expect(state.teams[0]!.members).toHaveLength(4)

    // 2. Start game -> Round 1
    const startRes = await session.executeAction({
      type: ActionType.StartGame,
      timestamp: '2026-10-19T10:00:00.000Z',
    })
    expect(startRes.success).toBe(true)
    state = session.getState()!
    expect(state.phase).toBe(GamePhase.Round1)

    // 3. Start Turn
    const turnRes = await session.executeAction({
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:01.000Z',
    })
    expect(turnRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn).not.toBeNull()
    expect(state.currentTurn?.turnNumber).toBe(1)
    expect(state.currentTurn?.phase).toBe(TurnPhase.PreQuestion)

    // 4. Automatic question selection (never manually chosen)
    const qSelectRes = selectRandomQuestion(bank)
    expect(qSelectRes.success).toBe(true)
    if (!qSelectRes.success) return
    const selectedQ = qSelectRes.question

    // 5. Assign question to current turn
    const assignRes = await session.executeAction({
      type: ActionType.AssignQuestion,
      questionId: selectedQ.id,
      timestamp: '2026-10-19T10:00:02.000Z',
    })
    expect(assignRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn?.currentQuestionId).toBe(selectedQ.id)

    // Sync bank usage with state
    bank = syncUsedQuestionsFromGameState(bank, state)
    expect(bank.usedQuestionIds).toContain(selectedQ.id)

    // 6. Start Timer
    const timerRes = await session.executeAction({
      type: ActionType.StartTimer,
      nowMs: 1000,
      timestamp: '2026-10-19T10:00:03.000Z',
    })
    expect(timerRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn?.phase).toBe(TurnPhase.QuestionActive)

    // 7. Submit answer: check comparison with Correct Answer
    const submittedAnswer = 'Incorrect choice'
    const isActuallyCorrect = submittedAnswer === selectedQ.correctAnswer
    expect(isActuallyCorrect).toBe(false)

    const submitRes = await session.executeAction({
      type: ActionType.SubmitAnswer,
      answerText: submittedAnswer,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    expect(submitRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn?.phase).toBe(TurnPhase.AwaitingJudgment)

    // 8. Organiser judgment (not automatic!)
    const judgeRes = await session.executeAction({
      type: ActionType.JudgeAnswer,
      isCorrect: isActuallyCorrect,
      timestamp: '2026-10-19T10:00:06.000Z',
    })
    expect(judgeRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

    // 9. Wheel spin (selects eligible member randomly; does NOT eliminate)
    const activeTeamId = state.currentTurn!.activeTeamId
    const wheelRes = spinWheel(state, activeTeamId, () => 0)
    expect(wheelRes.success).toBe(true)
    if (!wheelRes.success) return
    const victim = wheelRes.selectedMember

    // State member is still active
    const memberBefore = state.teams.find((t) => t.id === activeTeamId)!.members.find((m) => m.id === victim.id)!
    expect(memberBefore.status).toBe(MemberStatus.Active)

    // 10. Organiser confirms elimination
    const elimRes = await session.executeAction({
      type: ActionType.EliminateMember,
      memberId: victim.id,
      timestamp: '2026-10-19T10:00:08.000Z',
    })
    expect(elimRes.success).toBe(true)
    state = session.getState()!

    const memberAfter = state.teams.find((t) => t.id === activeTeamId)!.members.find((m) => m.id === victim.id)!
    expect(memberAfter.status).toBe(MemberStatus.Eliminated)

    // 11. Complete turn
    const completeRes = await session.executeAction({
      type: ActionType.CompleteTurn,
      timestamp: '2026-10-19T10:00:09.000Z',
    })
    expect(completeRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
  })

  it('timer expiration does NOT automatically judge answer or eliminate', async () => {
    const session = new GameSessionManager(`test_db_expire_${Date.now()}`)
    const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
    await session.startNewGame(initial, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
    await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

    const parseRes = parseQuestionCSV(testingQuestionBankCSV)
    const q = parseRes.questions[0]!
    await session.executeAction({ type: ActionType.AssignQuestion, questionId: q.id, timestamp: '2026-10-19T10:00:02.000Z' })
    await session.executeAction({ type: ActionType.StartTimer, timestamp: '2026-10-19T10:00:03.000Z' })

    // Expire timer
    const expireRes = await session.executeAction({
      type: ActionType.ExpireTimer,
      timestamp: '2026-10-19T10:00:35.000Z',
    })
    expect(expireRes.success).toBe(true)
    const state = session.getState()!

    // Verify: turn is in TimerExpired, awaiting organiser action!
    expect(state.currentTurn?.phase).toBe(TurnPhase.TimerExpired)
    // No member was eliminated!
    const activeTeam = state.teams.find((t) => t.id === state.currentTurn?.activeTeamId)!
    expect(activeTeam.members.every((m) => m.status === MemberStatus.Active)).toBe(true)
  })

  it('supports manual controls: editing timer duration and no elimination through session manager', async () => {
    const session = new GameSessionManager(`test_db_manual_${Date.now()}`)
    const initial = createInitialState({ teamCount: 4, membersPerTeam: 2 })
    await session.startNewGame(initial, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
    await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

    // Display question
    await session.executeAction({
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:02.000Z',
    })

    // Edit timer to 45 seconds
    const editTimerRes = await session.executeAction({
      type: ActionType.SetTimerDuration,
      durationMs: 45_000,
      timestamp: '2026-10-19T10:00:03.000Z',
    })
    expect(editTimerRes.success).toBe(true)
    let state = session.getState()!
    expect(state.currentTurn?.timer.totalDurationMs).toBe(45_000)

    // Judge answer wrong
    await session.executeAction({
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: '2026-10-19T10:00:10.000Z',
    })

    // Apply No Elimination
    const noElimRes = await session.executeAction({
      type: ActionType.NoElimination,
      timestamp: '2026-10-19T10:00:12.000Z',
    })
    expect(noElimRes.success).toBe(true)
    state = session.getState()!
    expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
  })
})
