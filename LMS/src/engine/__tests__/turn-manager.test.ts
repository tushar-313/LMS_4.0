import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  startTurn,
  assignQuestionToTurn,
  updateTurnPhase,
  completeTurn,
  findNextEligibleTeam,
  eliminateMember,
  GamePhase,
  TurnPhase,
  createQuestionId,
} from '../index'

describe('Turn Manager', () => {
  it('rejects starting a turn if game is not in Round 1', () => {
    const state = createInitialState()
    expect(state.phase).toBe(GamePhase.Setup)

    const result = startTurn(state)
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toMatch(/Game must be in "round1"/)
  })

  it('rotates through active teams sequentially and circularly', () => {
    let state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
    state = { ...state, phase: GamePhase.Round1 }

    const t0 = state.teams[0]!.id
    const t1 = state.teams[1]!.id
    const t2 = state.teams[2]!.id

    // Turn 1 -> Team 0
    const turn1 = startTurn(state)
    expect(turn1.success).toBe(true)
    if (!turn1.success) return
    expect(turn1.state.currentTurn?.turnNumber).toBe(1)
    expect(turn1.state.currentTurn?.activeTeamId).toBe(t0)
    expect(turn1.state.currentTurn?.phase).toBe(TurnPhase.PreQuestion)

    // Complete Turn 1
    const comp1 = completeTurn(turn1.state)
    expect(comp1.success).toBe(true)
    if (!comp1.success) return

    // Turn 2 -> Team 1
    const turn2 = startTurn(comp1.state)
    expect(turn2.success).toBe(true)
    if (!turn2.success) return
    expect(turn2.state.currentTurn?.turnNumber).toBe(2)
    expect(turn2.state.currentTurn?.activeTeamId).toBe(t1)

    // Complete Turn 2
    const comp2 = completeTurn(turn2.state)
    if (!comp2.success) return

    // Turn 3 -> Team 2
    const turn3 = startTurn(comp2.state)
    expect(turn3.success).toBe(true)
    if (!turn3.success) return
    expect(turn3.state.currentTurn?.activeTeamId).toBe(t2)

    // Complete Turn 3
    const comp3 = completeTurn(turn3.state)
    if (!comp3.success) return

    // Turn 4 -> Wraps around back to Team 0!
    const turn4 = startTurn(comp3.state)
    expect(turn4.success).toBe(true)
    if (!turn4.success) return
    expect(turn4.state.currentTurn?.activeTeamId).toBe(t0)
    expect(turn4.state.currentTurn?.turnNumber).toBe(4)
  })

  it('skips eliminated teams automatically during rotation', () => {
    let state = createInitialState({ teamCount: 3, membersPerTeam: 1 })
    state = { ...state, phase: GamePhase.Round1 }

    const t0 = state.teams[0]!.id
    const t2 = state.teams[2]!.id

    // Eliminate Team 1 completely
    const elim = eliminateMember(state, state.teams[1]!.members[0]!.id)
    if (!elim.success) return
    state = elim.state

    // Start Turn 1 -> Team 0
    const turn1 = startTurn(state)
    if (!turn1.success) return
    expect(turn1.state.currentTurn?.activeTeamId).toBe(t0)

    const comp1 = completeTurn(turn1.state)
    if (!comp1.success) return

    // Start Turn 2 -> should skip Team 1 and go straight to Team 2!
    const turn2 = startTurn(comp1.state)
    expect(turn2.success).toBe(true)
    if (!turn2.success) return
    expect(turn2.state.currentTurn?.activeTeamId).toBe(t2)
  })

  it('assigns questions and advances turn phases validly', () => {
    let state = createInitialState({ teamCount: 2 })
    state = { ...state, phase: GamePhase.Round1 }

    const res = startTurn(state)
    if (!res.success) return
    let turn = res.state.currentTurn!

    // Assign question: moves to QuestionActive
    const qId = createQuestionId('q-1')
    turn = assignQuestionToTurn(turn, qId)
    expect(turn.currentQuestionId).toBe(qId)
    expect(turn.phase).toBe(TurnPhase.QuestionActive)

    // Move to AwaitingJudgment
    const step1 = updateTurnPhase(turn, TurnPhase.AwaitingJudgment)
    expect(step1.success).toBe(true)
    if (!step1.success) return

    // Move to AnswerWrong
    const step2 = updateTurnPhase(step1.turn, TurnPhase.AnswerWrong)
    expect(step2.success).toBe(true)
    if (!step2.success) return

    // Move to EliminationPending
    const step3 = updateTurnPhase(step2.turn, TurnPhase.EliminationPending)
    expect(step3.success).toBe(true)
    if (!step3.success) return

    // Move to TurnComplete
    const step4 = updateTurnPhase(step3.turn, TurnPhase.TurnComplete)
    expect(step4.success).toBe(true)
  })

  it('rejects invalid phase transitions', () => {
    let state = createInitialState({ teamCount: 2 })
    state = { ...state, phase: GamePhase.Round1 }

    const res = startTurn(state)
    if (!res.success) return
    const turn = res.state.currentTurn! // PreQuestion

    // Cannot jump directly from PreQuestion to EliminationPending
    const bad = updateTurnPhase(turn, TurnPhase.EliminationPending)
    expect(bad.success).toBe(false)
    if (bad.success) return
    expect(bad.error).toMatch(/Invalid turn phase transition/)
  })

  it('returns null when finding next team if no active teams remain', () => {
    let state = createInitialState({ teamCount: 1, membersPerTeam: 1 })
    state = { ...state, phase: GamePhase.Round1 }

    // Eliminate only member
    const elim = eliminateMember(state, state.teams[0]!.members[0]!.id)
    if (!elim.success) return

    const next = findNextEligibleTeam(elim.state)
    expect(next).toBeNull()
  })

  it('rejects starting turn for a team whose members are all eliminated', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 1 })
    state = { ...state, phase: GamePhase.Round1 }

    const deadTeamId = state.teams[0]!.id
    const elim = eliminateMember(state, state.teams[0]!.members[0]!.id)
    expect(elim.success).toBe(true)
    if (!elim.success) return

    const attempt = startTurn(elim.state, deadTeamId)
    expect(attempt.success).toBe(false)
    if (attempt.success) return
    expect(attempt.error).toMatch(/has all members eliminated/i)
  })
})
