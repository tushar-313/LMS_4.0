import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  eliminateMember,
  reviveMember,
  protectMember,
  getSurvivingMemberCount,
  getSurvivingMembers,
  getEliminatedMembers,
  isTeamAlive,
  MemberStatus,
  TeamStatus,
} from '../index'

describe('Elimination & Participant State', () => {
  it('eliminates an active member and updates survivor counts', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 4 })
    const team = state.teams[0]!
    const memberToEliminate = team.members[0]!

    expect(memberToEliminate.status).toBe(MemberStatus.Active)
    expect(getSurvivingMemberCount(team)).toBe(4)

    const result = eliminateMember(state, memberToEliminate.id, 'Wrong answer')

    expect(result.success).toBe(true)
    if (!result.success) return

    expect(result.teamEliminated).toBe(false)
    expect(result.member.status).toBe(MemberStatus.Eliminated)
    expect(result.member.eliminationCount).toBe(1)

    const updatedTeam = result.state.teams[0]!
    expect(getSurvivingMemberCount(updatedTeam)).toBe(3)
    expect(getSurvivingMembers(updatedTeam)).toHaveLength(3)
    expect(getEliminatedMembers(updatedTeam)).toHaveLength(1)
    expect(updatedTeam.status).toBe(TeamStatus.Active)
    expect(isTeamAlive(updatedTeam)).toBe(true)

    // Events emitted
    expect(result.events).toHaveLength(1)
    expect(result.events[0]?.type).toBe('member_eliminated')
  })

  it('rejects duplicate elimination of an already eliminated member', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    const memberId = state.teams[0]!.members[0]!.id

    const first = eliminateMember(state, memberId)
    expect(first.success).toBe(true)
    if (!first.success) return

    const second = eliminateMember(first.state, memberId)
    expect(second.success).toBe(false)
    if (second.success) return
    expect(second.error).toMatch(/already eliminated/)
  })

  it('rejects elimination of a protected member', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    const memberId = state.teams[0]!.members[0]!.id

    // Protect member
    const protectResult = protectMember(state, memberId)
    expect(protectResult.success).toBe(true)
    if (!protectResult.success) return

    // Attempt elimination
    const elimResult = eliminateMember(protectResult.state, memberId)
    expect(elimResult.success).toBe(false)
    if (elimResult.success) return
    expect(elimResult.error).toMatch(/protected from elimination/)
  })

  it('marks the team as Eliminated when the last surviving member is eliminated', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    const team = state.teams[0]!
    const m1 = team.members[0]!.id
    const m2 = team.members[1]!.id

    const step1 = eliminateMember(state, m1)
    expect(step1.success).toBe(true)
    if (!step1.success) return
    expect(step1.teamEliminated).toBe(false)

    const step2 = eliminateMember(step1.state, m2)
    expect(step2.success).toBe(true)
    if (!step2.success) return

    expect(step2.teamEliminated).toBe(true)
    const updatedTeam = step2.state.teams[0]!
    expect(updatedTeam.status).toBe(TeamStatus.Eliminated)
    expect(getSurvivingMemberCount(updatedTeam)).toBe(0)
    expect(isTeamAlive(updatedTeam)).toBe(false)

    // Should emit both member_eliminated and team_eliminated
    expect(step2.events).toHaveLength(2)
    expect(step2.events.some((e) => e.type === 'team_eliminated')).toBe(true)
  })

  it('revives an eliminated member and restores an eliminated team', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 1 })
    const m1 = state.teams[0]!.members[0]!.id

    // Eliminate only member
    const elim = eliminateMember(state, m1)
    if (!elim.success) return
    expect(elim.state.teams[0]!.status).toBe(TeamStatus.Eliminated)

    // Revive member
    const revive = reviveMember(elim.state, m1, 'Revive Light played')
    expect(revive.success).toBe(true)
    if (!revive.success) return

    expect(revive.teamRestored).toBe(true)
    expect(revive.member.status).toBe(MemberStatus.Revived)
    expect(revive.member.revivalCount).toBe(1)

    const restoredTeam = revive.state.teams[0]!
    expect(restoredTeam.status).toBe(TeamStatus.Active)
    expect(getSurvivingMemberCount(restoredTeam)).toBe(1)
    expect(isTeamAlive(restoredTeam)).toBe(true)
  })

  it('rejects revival of an active member', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    const activeMemberId = state.teams[0]!.members[0]!.id

    const result = reviveMember(state, activeMemberId)
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toMatch(/not eliminated/)
  })

  it('rejects actions on non-existent member ID', () => {
    const state = createInitialState()
    const bogusId = 'member-non-existent' as any

    const elim = eliminateMember(state, bogusId)
    expect(elim.success).toBe(false)

    const rev = reviveMember(state, bogusId)
    expect(rev.success).toBe(false)

    const prot = protectMember(state, bogusId)
    expect(prot.success).toBe(false)
  })
})
