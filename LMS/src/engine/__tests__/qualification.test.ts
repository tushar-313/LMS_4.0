import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  checkQualification,
  isAlreadyQualified,
  eliminateMember,
  GamePhase,
  TeamStatus,
} from '../index'

describe('Qualification Engine', () => {
  it('does NOT qualify while surviving teams exceed qualification target', () => {
    // 7 teams, target 5
    const state = createInitialState({ teamCount: 7, membersPerTeam: 1, qualificationTarget: 5 })
    const result = checkQualification(state)

    expect(result.qualifies).toBe(false)
    expect(result.alreadyQualified).toBe(false)
    expect(result.qualifyingTeams).toHaveLength(0)
    expect(result.state.phase).toBe(GamePhase.Setup)
  })

  it('qualifies exactly 5 teams when team count reaches 5', () => {
    // Start with 7 teams, target 5
    let state = createInitialState({ teamCount: 7, membersPerTeam: 1, qualificationTarget: 5 })
    state = { ...state, phase: GamePhase.Round1 }

    // Eliminate Team 0
    const elim1 = eliminateMember(state, state.teams[0]!.members[0]!.id)
    if (!elim1.success) return
    state = elim1.state

    // Still 6 teams left -> no qualification yet
    const check1 = checkQualification(state)
    expect(check1.qualifies).toBe(false)

    // Eliminate Team 1
    const elim2 = eliminateMember(state, state.teams[1]!.members[0]!.id)
    if (!elim2.success) return
    state = elim2.state

    // Exactly 5 teams left!
    const check2 = checkQualification(state)
    expect(check2.qualifies).toBe(true)
    expect(check2.alreadyQualified).toBe(false)
    expect(check2.qualifyingTeams).toHaveLength(5)
    expect(check2.state.phase).toBe(GamePhase.Intermission)

    // Verify all 5 surviving teams have Qualified status
    for (const team of check2.qualifyingTeams) {
      expect(team.status).toBe(TeamStatus.Qualified)
    }

    // Verify eliminated teams are not marked qualified
    expect(check2.state.teams[0]!.status).toBe(TeamStatus.Eliminated)
    expect(check2.state.teams[1]!.status).toBe(TeamStatus.Eliminated)

    // Events emitted
    expect(check2.events).toHaveLength(6) // 5 TeamQualified + 1 PhaseChanged
    expect(check2.events.some((e) => e.type === 'phase_changed')).toBe(true)
  })

  it('is strictly idempotent and cannot qualify twice', () => {
    let state = createInitialState({ teamCount: 5, membersPerTeam: 1, qualificationTarget: 5 })
    state = { ...state, phase: GamePhase.Round1 }

    const first = checkQualification(state)
    expect(first.qualifies).toBe(true)
    expect(first.alreadyQualified).toBe(false)
    expect(first.events.length).toBeGreaterThan(0)
    expect(isAlreadyQualified(first.state)).toBe(true)

    // Calling it again on the qualified state
    const second = checkQualification(first.state)
    expect(second.qualifies).toBe(true)
    expect(second.alreadyQualified).toBe(true)
    expect(second.events).toHaveLength(0) // No duplicate events generated!
  })

  it('handles edge case where surviving count drops below target with provisional policy note', () => {
    // Start with 6 teams and target 5 (valid initial state)
    let state = createInitialState({ teamCount: 6, membersPerTeam: 1, qualificationTarget: 5 })
    state = { ...state, phase: GamePhase.Round1 }

    // Eliminate Team 0 and Team 1, leaving 4 surviving teams (below target 5)
    const elim1 = eliminateMember(state, state.teams[0]!.members[0]!.id)
    if (!elim1.success) return
    const elim2 = eliminateMember(elim1.state, state.teams[1]!.members[0]!.id)
    if (!elim2.success) return

    const result = checkQualification(elim2.state)

    expect(result.qualifies).toBe(true)
    expect(result.qualifyingTeams).toHaveLength(4)
    expect(result.policyNote).toBeDefined()
    expect(result.policyNote).toMatch(/PROVISIONAL POLICY/)
  })
})
