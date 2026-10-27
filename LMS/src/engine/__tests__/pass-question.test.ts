import { describe, it, expect } from 'vitest'
import {
  createInitialState,
  applyAction,
  ActionType,
  TurnPhase,
  createQuestionId,
  isMemberAlive,
} from '../index'

describe('Pass It On feature', () => {
  it('allows a team to pass their question to the next team with no elimination', () => {
    let state = createInitialState({ teamCount: 6, membersPerTeam: 2 })

    // 1. Start game
    let res = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
    expect(res.success).toBe(true)
    state = res.state

    // 2. Start turn 1
    res = applyAction(state, {
      type: ActionType.StartTurn,
      timestamp: new Date().toISOString(),
    })
    expect(res.success).toBe(true)
    state = res.state

    // 3. Assign question to Team 1
    const q1Id = createQuestionId('q-test-pass-1')
    res = applyAction(state, {
      type: ActionType.AssignQuestion,
      questionId: q1Id,
      timestamp: new Date().toISOString(),
    })
    expect(res.success).toBe(true)
    state = res.state

    const team1Id = state.currentTurn?.activeTeamId!
    const team1Before = state.teams.find((t) => t.id === team1Id)
    const team1AliveBefore = team1Before?.members.filter(isMemberAlive).length

    // 4. Team 1 passes the question!
    const passResult = applyAction(state, {
      type: ActionType.PassQuestion,
      timestamp: new Date().toISOString(),
    })

    expect(passResult.success).toBe(true)
    state = passResult.state

    // 1. Team 1 suffered NO elimination
    const team1After = state.teams.find((t) => t.id === team1Id)
    const team1AliveAfter = team1After?.members.filter(isMemberAlive).length
    expect(team1AliveAfter).toBe(team1AliveBefore)

    // 2. Next team is now active with passed question
    const team2Turn = state.currentTurn
    expect(team2Turn).toBeDefined()
    expect(team2Turn?.activeTeamId).not.toBe(team1Id)
    expect(team2Turn?.isPassedTurn).toBe(true)
    expect(team2Turn?.passedQuestionId).toBe(q1Id)
    expect(team2Turn?.currentQuestionId).toBe(q1Id)
    expect(team2Turn?.activeQuestionIndex).toBe(1)
  })

  it('handles sequential answering: Q1 correct -> proceed to Q2 -> Q2 wrong -> eliminate Team 2 member', () => {
    let state = createInitialState({ teamCount: 6, membersPerTeam: 2 })

    let res = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    res = applyAction(state, {
      type: ActionType.StartTurn,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    const q1Id = createQuestionId('q-passed-q1')
    res = applyAction(state, {
      type: ActionType.AssignQuestion,
      questionId: q1Id,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Pass turn from Team 1 to Team 2
    res = applyAction(state, {
      type: ActionType.PassQuestion,
      timestamp: new Date().toISOString(),
    })
    expect(res.success).toBe(true)
    state = res.state

    const team2Id = state.currentTurn?.activeTeamId!
    const team2MembersBefore = state.teams.find((t) => t.id === team2Id)?.members.filter(isMemberAlive).length!

    // Display Q1
    res = applyAction(state, {
      type: ActionType.DisplayQuestion,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Team 2 answers Q1 correctly
    res = applyAction(state, {
      type: ActionType.SubmitAnswer,
      answerText: 'Correct Answer',
      timestamp: new Date().toISOString(),
    })
    state = res.state

    res = applyAction(state, {
      type: ActionType.JudgeAnswer,
      isCorrect: true,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    expect(state.currentTurn?.answerJudgment).toBe(true)

    // Now Team 2 proceeds to Question 2 (their own question)
    const q2Id = createQuestionId('q-own-q2')
    const proceedRes = applyAction(state, {
      type: ActionType.ProceedToSecondQuestion,
      secondQuestionId: q2Id,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })

    expect(proceedRes.success).toBe(true)
    state = proceedRes.state

    expect(state.currentTurn?.currentQuestionId).toBe(q2Id)
    expect(state.currentTurn?.activeQuestionIndex).toBe(2)
    expect(state.currentTurn?.phase).toBe(TurnPhase.QuestionActive)
    expect(state.currentTurn?.answerJudgment).toBeNull()

    // Team 2 answers Q2 incorrectly
    res = applyAction(state, {
      type: ActionType.SubmitAnswer,
      answerText: 'Wrong Answer',
      timestamp: new Date().toISOString(),
    })
    state = res.state

    res = applyAction(state, {
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Eliminate a member from Team 2
    const team2Member = state.teams.find((t) => t.id === team2Id)?.members[0]!
    const elimRes = applyAction(state, {
      type: ActionType.EliminateMember,
      memberId: team2Member.id,
      timestamp: new Date().toISOString(),
    })
    expect(elimRes.success).toBe(true)
    state = elimRes.state

    const team2MembersAfter = state.teams.find((t) => t.id === team2Id)?.members.filter(isMemberAlive).length!
    expect(team2MembersAfter).toBe(team2MembersBefore - 1)
  })

  it('handles sequential answering: Q1 wrong -> eliminate Team 2 member -> proceed to Q2 -> Q2 correct', () => {
    let state = createInitialState({ teamCount: 6, membersPerTeam: 2 })

    let res = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    res = applyAction(state, {
      type: ActionType.StartTurn,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    const q1Id = createQuestionId('q-passed-q1')
    res = applyAction(state, {
      type: ActionType.AssignQuestion,
      questionId: q1Id,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Pass turn from Team 1 to Team 2
    res = applyAction(state, {
      type: ActionType.PassQuestion,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    const team2Id = state.currentTurn?.activeTeamId!
    const team2MembersBefore = state.teams.find((t) => t.id === team2Id)?.members.filter(isMemberAlive).length!

    // Display Q1
    res = applyAction(state, {
      type: ActionType.DisplayQuestion,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Team 2 answers Q1 incorrectly
    res = applyAction(state, {
      type: ActionType.SubmitAnswer,
      answerText: 'Wrong Answer',
      timestamp: new Date().toISOString(),
    })
    state = res.state

    res = applyAction(state, {
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Eliminate member after Q1 wrong answer
    const memberToElim = state.teams.find((t) => t.id === team2Id)?.members[0]!
    res = applyAction(state, {
      type: ActionType.EliminateMember,
      memberId: memberToElim.id,
      timestamp: new Date().toISOString(),
    })
    expect(res.success).toBe(true)
    state = res.state

    expect(state.teams.find((t) => t.id === team2Id)?.members.filter(isMemberAlive).length).toBe(team2MembersBefore - 1)

    // Now Team 2 proceeds to Question 2 (their own question)
    const q2Id = createQuestionId('q-own-q2')
    const proceedRes = applyAction(state, {
      type: ActionType.ProceedToSecondQuestion,
      secondQuestionId: q2Id,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
    expect(proceedRes.success).toBe(true)
    state = proceedRes.state

    expect(state.currentTurn?.currentQuestionId).toBe(q2Id)
    expect(state.currentTurn?.activeQuestionIndex).toBe(2)

    // Team 2 answers Q2 correctly
    res = applyAction(state, {
      type: ActionType.SubmitAnswer,
      answerText: 'Correct Answer',
      timestamp: new Date().toISOString(),
    })
    state = res.state

    res = applyAction(state, {
      type: ActionType.JudgeAnswer,
      isCorrect: true,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Complete turn
    res = applyAction(state, {
      type: ActionType.CompleteTurn,
      timestamp: new Date().toISOString(),
    })
    state = res.state

    // Team 2 had only 1 elimination total (from Q1)
    const team2MembersFinal = state.teams.find((t) => t.id === team2Id)?.members.filter(isMemberAlive).length!
    expect(team2MembersFinal).toBe(team2MembersBefore - 1)
  })
})
