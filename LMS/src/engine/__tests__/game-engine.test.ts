import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  validateAction,
  ActionType,
  GamePhase,
  TeamStatus,
  TurnPhase,
  createQuestionId,
  type StartTurnAction,
  type StartGameAction,
} from '../index'

describe('Game Engine (Central Dispatcher & Validator)', () => {
  it('validates and rejects invalid actions without mutating state', () => {
    const state = createInitialState({ teamCount: 6 })

    // Cannot start turn while in Setup
    const badTurnAction: StartTurnAction = {
      type: ActionType.StartTurn,
      timestamp: new Date().toISOString(),
    }
    const validation = validateAction(state, badTurnAction)
    expect(validation.valid).toBe(false)
    expect(validation.errors[0]).toMatch(/Must be in "round1"/)

    // Applying invalid action leaves state completely untouched
    const freezeCopy = JSON.stringify(state)
    const result = applyAction(state, badTurnAction)
    expect(result.success).toBe(false)
    expect(JSON.stringify(state)).toBe(freezeCopy)
  })

  it('preserves immutability on accepted actions', () => {
    const state = createInitialState({ teamCount: 6 })
    const originalEventCount = state.eventHistory.length

    const startAction: StartGameAction = {
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    }
    const result = applyAction(state, startAction)

    expect(result.success).toBe(true)
    if (!result.success) return

    // Original state is unmodified
    expect(state.phase).toBe(GamePhase.Setup)
    expect(state.eventHistory).toHaveLength(originalEventCount)

    // New state is updated
    expect(result.state.phase).toBe(GamePhase.Round1)
    expect(result.state.eventHistory).toHaveLength(originalEventCount + 1)
  })

  it('runs through a full question turn lifecycle cleanly', () => {
    let state = createInitialState({ teamCount: 6, membersPerTeam: 2 })

    // 1. Start game
    const res1 = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
    expect(res1.success).toBe(true)
    if (!res1.success) return
    state = res1.state

    // 2. Start turn
    const res2 = applyAction(state, {
      type: ActionType.StartTurn,
      timestamp: new Date().toISOString(),
    })
    expect(res2.success).toBe(true)
    if (!res2.success) return
    state = res2.state
    expect(state.currentTurn?.turnNumber).toBe(1)
    expect(state.currentTurn?.phase).toBe(TurnPhase.PreQuestion)

    // 3. Assign question
    const qId = createQuestionId('q-101')
    const res3 = applyAction(state, {
      type: ActionType.AssignQuestion,
      questionId: qId,
      timestamp: new Date().toISOString(),
    })
    expect(res3.success).toBe(true)
    if (!res3.success) return
    state = res3.state
    expect(state.currentTurn?.currentQuestionId).toBe(qId)
    expect(state.currentTurn?.phase).toBe(TurnPhase.QuestionActive)

    // 4. Start timer
    const res4 = applyAction(state, {
      type: ActionType.StartTimer,
      nowMs: 100_000,
      timestamp: new Date().toISOString(),
    })
    expect(res4.success).toBe(true)
    if (!res4.success) return
    state = res4.state
    expect(state.currentTurn?.timer.status).toBe('running')

    // 5. Submit answer
    const res5 = applyAction(state, {
      type: ActionType.SubmitAnswer,
      answerText: 'Binary Search Tree',
      nowMs: 120_000,
      timestamp: new Date().toISOString(),
    })
    expect(res5.success).toBe(true)
    if (!res5.success) return
    state = res5.state
    expect(state.currentTurn?.phase).toBe(TurnPhase.AwaitingJudgment)
    expect(state.currentTurn?.submittedAnswer).toBe('Binary Search Tree')
    expect(state.currentTurn?.timer.status).toBe('paused')

    // 6. Judge answer: CORRECT
    const res6 = applyAction(state, {
      type: ActionType.JudgeAnswer,
      isCorrect: true,
      timestamp: new Date().toISOString(),
    })
    expect(res6.success).toBe(true)
    if (!res6.success) return
    state = res6.state
    expect(state.currentTurn?.phase).toBe(TurnPhase.AnswerCorrect)
    expect(state.currentTurn?.answerJudgment).toBe(true)

    // 7. Complete turn
    const res7 = applyAction(state, {
      type: ActionType.CompleteTurn,
      timestamp: new Date().toISOString(),
    })
    expect(res7.success).toBe(true)
    if (!res7.success) return
    state = res7.state
    expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
  })

  describe('Integration: Multi-turn simulation to Qualification', () => {
    it('simulates survival gameplay until exactly 5 teams remain and triggers qualification', () => {
      // Start with 7 teams of 1 member each, qualification target 5
      let state = createInitialState({
        teamCount: 7,
        membersPerTeam: 1,
        qualificationTarget: 5,
      })

      // Start game
      let result = applyAction(state, {
        type: ActionType.StartGame,
        timestamp: new Date().toISOString(),
      })
      if (!result.success) return
      state = result.state

      // Turn 1: Team 0 answers wrong -> member eliminated -> Team 0 eliminated
      result = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })
      if (!result.success) return
      state = result.state
      expect(state.currentTurn?.activeTeamId).toBe(state.teams[0]!.id)

      result = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: new Date().toISOString(),
      })
      if (!result.success) return
      state = result.state

      // Eliminate Team 0's member
      const team0MemberId = state.teams[0]!.members[0]!.id
      result = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: team0MemberId,
        reason: 'Wheel spin elimination',
        timestamp: new Date().toISOString(),
      })
      expect(result.success).toBe(true)
      if (!result.success) return
      state = result.state

      // Team 0 is eliminated, 6 teams left (Target: 5) -> still Round 1
      expect(state.teams[0]!.status).toBe(TeamStatus.Eliminated)
      expect(state.phase).toBe(GamePhase.Round1)

      // Complete Turn 1
      result = applyAction(state, {
        type: ActionType.CompleteTurn,
        timestamp: new Date().toISOString(),
      })
      if (!result.success) return
      state = result.state

      // Turn 2: Starts automatically with Team 1 (since Team 0 is eliminated)
      result = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })
      if (!result.success) return
      state = result.state
      expect(state.currentTurn?.activeTeamId).toBe(state.teams[1]!.id)

      // Team 1 also misses and loses their member
      result = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: new Date().toISOString(),
      })
      if (!result.success) return
      state = result.state

      const team1MemberId = state.teams[1]!.members[0]!.id
      result = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: team1MemberId,
        reason: 'Wheel spin elimination',
        timestamp: new Date().toISOString(),
      })
      expect(result.success).toBe(true)
      if (!result.success) return
      state = result.state

      // Exactly 5 teams now remain! (Teams 2, 3, 4, 5, 6)
      // Manual Organiser Control Policy: Engine does NOT automatically advance round or qualify teams!
      expect(state.phase).toBe(GamePhase.Round1)

      // Organiser checks qualification status
      const checkRes = applyAction(state, {
        type: ActionType.CheckQualification,
        timestamp: new Date().toISOString(),
      })
      expect(checkRes.success).toBe(true)
      if (!checkRes.success) return
      expect(checkRes.warnings[0]).toMatch(/Qualification ready/)

      // Organiser explicitly confirms qualification
      result = applyAction(state, {
        type: ActionType.ConfirmQualification,
        timestamp: new Date().toISOString(),
      })
      expect(result.success).toBe(true)
      if (!result.success) return
      state = result.state

      expect(state.phase).toBe(GamePhase.Intermission)

      const qualifiedTeams = state.teams.filter((t) => t.status === TeamStatus.Qualified)
      expect(qualifiedTeams).toHaveLength(5)
      expect(qualifiedTeams.map((t) => t.id)).toEqual([
        state.teams[2]!.id,
        state.teams[3]!.id,
        state.teams[4]!.id,
        state.teams[5]!.id,
        state.teams[6]!.id,
      ])

      // Audit trail contains team qualified events
      const qualEvents = state.eventHistory.filter((e) => e.type === 'team_qualified')
      expect(qualEvents).toHaveLength(5)
    })

    it('adds seconds to the timer via AddTimerSeconds action', () => {
      let state = createInitialState({ teamCount: 6, membersPerTeam: 2 })
      state = applyAction(state, {
        type: ActionType.StartGame,
        timestamp: new Date().toISOString(),
      }).state
      state = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      }).state

      const nowMs = 1700000000000
      state = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs,
        timestamp: new Date().toISOString(),
      }).state

      const initialDeadline = state.currentTurn?.timer.deadlineMs!
      const initialRemaining = state.currentTurn?.timer.remainingMs!

      // Add 60 seconds
      const addRes = applyAction(state, {
        type: ActionType.AddTimerSeconds,
        seconds: 60,
        nowMs,
        timestamp: new Date().toISOString(),
      })

      expect(addRes.success).toBe(true)
      state = addRes.state
      expect(state.currentTurn?.timer.remainingMs).toBe(initialRemaining + 60_000)
      expect(state.currentTurn?.timer.deadlineMs).toBe(initialDeadline + 60_000)
    })
  })
})
