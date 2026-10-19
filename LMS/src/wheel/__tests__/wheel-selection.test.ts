/**
 * Wheel Selection Module Tests
 */

import { describe, expect, it } from 'vitest'
import {
  spinWheel,
  getEligibleMembersForWheel,
  savePendingWheelResult,
  getPendingWheelResult,
  clearPendingWheelResult,
} from '../wheel-selection'
import { createInitialState } from '../../engine/state-factory'
import { CardType, EffectStatus, GamePhase, MemberStatus, TurnPhase } from '../../engine/types'
import { createCardInstanceId, createEffectId } from '../../engine/id-factory'
import { applyAction } from '../../engine/game-engine'
import { ActionType } from '../../engine/types'

describe('Wheel Selection', () => {
  it('selects strictly from eligible, non-eliminated members using injected random source', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 4 })
    const team = state.teams[0]!

    // Member 0 is picked when random is 0
    const res0 = spinWheel(state, team.id, () => 0)
    expect(res0.success).toBe(true)
    if (res0.success) {
      expect(res0.selectedMember.id).toBe(team.members[0]!.id)
    }

    // Member 3 is picked when random is near 1
    const res3 = spinWheel(state, team.id, () => 0.999)
    expect(res3.success).toBe(true)
    if (res3.success) {
      expect(res3.selectedMember.id).toBe(team.members[3]!.id)
    }
  })

  it('excludes already eliminated and protected members', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 3 })
    const team = state.teams[0]!

    // Eliminate member 0
    state = {
      ...state,
      teams: state.teams.map((t) =>
        t.id === team.id
          ? {
              ...t,
              members: t.members.map((m, idx) =>
                idx === 0
                  ? { ...m, status: MemberStatus.Eliminated }
                  : idx === 1
                  ? { ...m, status: MemberStatus.Protected }
                  : m,
              ),
            }
          : t,
      ),
    }

    const updatedTeam = state.teams[0]!
    const eligible = getEligibleMembersForWheel(updatedTeam, state.activeEffects)
    expect(eligible).toHaveLength(1)
    expect(eligible[0]!.id).toBe(updatedTeam.members[2]!.id)

    // Spin must pick member 2
    const res = spinWheel(state, updatedTeam.id, () => 0.5)
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.selectedMember.id).toBe(updatedTeam.members[2]!.id)
    }
  })

  it('returns safe failure when no eligible members exist (never fabricates)', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    const team = state.teams[0]!

    state = {
      ...state,
      teams: state.teams.map((t) =>
        t.id === team.id
          ? {
              ...t,
              members: t.members.map((m) => ({ ...m, status: MemberStatus.Eliminated })),
            }
          : t,
      ),
    }

    const res = spinWheel(state, team.id)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error).toContain('No eligible members for elimination')
    }
  })

  it('excludes member protected by ProtectOne card effect', () => {
    const state = createInitialState({ teamCount: 2, membersPerTeam: 3 })
    const team = state.teams[0]!
    const protectedMember = team.members[0]!

    const effect = {
      id: createEffectId(),
      cardType: CardType.ProtectOne,
      cardInstanceId: createCardInstanceId(),
      sourceTeamId: team.id,
      targetTeamId: null,
      createdAtTurn: 1,
      expiresAtTurn: 1,
      status: EffectStatus.InProgress,
      data: {
        kind: 'protect_one' as const,
        protectedMemberId: protectedMember.id,
      },
    }

    const eligible = getEligibleMembersForWheel(team, [effect])
    expect(eligible).toHaveLength(2)
    expect(eligible.some((m) => m.id === protectedMember.id)).toBe(false)
  })

  it('blocks wheel spin when Shield card is active for the team', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 3 })
    const team = state.teams[0]!

    state = {
      ...state,
      currentTurn: {
        turnNumber: 1,
        activeTeamId: team.id,
        phase: TurnPhase.AnswerWrong,
        currentQuestionId: null,
        cardPlayedThisTurn: null,
        cardUsedThisTurn: true,
        timer: { ...state.teams[0]!.members[0]! as any, status: 'inactive' as any, totalDurationMs: 0, deadlineMs: null, remainingMs: 0, baseDurationMs: 0, modifiers: [] },
        submittedAnswer: null,
        answerJudgment: false,
        constraints: { answerAlone: false, soloMemberId: null, timerOverrideMs: null },
      },
      activeEffects: [
        {
          id: createEffectId(),
          cardType: CardType.Shield,
          cardInstanceId: createCardInstanceId(),
          sourceTeamId: team.id,
          targetTeamId: null,
          createdAtTurn: 1,
          expiresAtTurn: 1,
          status: EffectStatus.InProgress,
          data: { kind: 'generic' },
        },
      ],
    }

    const res = spinWheel(state, team.id)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error).toContain('protected by Shield')
    }
  })

  it('blocks wheel spin when Sacrifice card is active (team chooses instead)', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 3 })
    const team = state.teams[0]!

    state = {
      ...state,
      currentTurn: {
        turnNumber: 1,
        activeTeamId: team.id,
        phase: TurnPhase.AnswerWrong,
        currentQuestionId: null,
        cardPlayedThisTurn: null,
        cardUsedThisTurn: true,
        timer: { status: 'inactive' as any, totalDurationMs: 0, deadlineMs: null, remainingMs: 0, baseDurationMs: 0, modifiers: [] },
        submittedAnswer: null,
        answerJudgment: false,
        constraints: { answerAlone: false, soloMemberId: null, timerOverrideMs: null },
      },
      activeEffects: [
        {
          id: createEffectId(),
          cardType: CardType.Sacrifice,
          cardInstanceId: createCardInstanceId(),
          sourceTeamId: team.id,
          targetTeamId: null,
          createdAtTurn: 1,
          expiresAtTurn: 1,
          status: EffectStatus.InProgress,
          data: { kind: 'generic' },
        },
      ],
    }

    const res = spinWheel(state, team.id)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error).toContain('Sacrifice card is active')
    }
  })

  it('spinning does NOT automatically eliminate; organiser must apply EliminateMember through engine', () => {
    let state = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    state = { ...state, phase: GamePhase.Round1 }
    const team = state.teams[0]!

    const res = spinWheel(state, team.id, () => 0)
    expect(res.success).toBe(true)
    if (res.success) {
      // In the state, member is still active (not eliminated)!
      const memberInState = state.teams[0]!.members.find((m) => m.id === res.selectedMember.id)
      expect(memberInState?.status).toBe(MemberStatus.Active)

      // Organiser explicitly confirms elimination:
      const elimResult = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: res.selectedMember.id,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(elimResult.success).toBe(true)
      if (elimResult.success) {
        const afterElim = elimResult.state.teams[0]!.members.find((m) => m.id === res.selectedMember.id)
        expect(afterElim?.status).toBe(MemberStatus.Eliminated)
      }
    }
  })

  it('persists and restores pending wheel selection without rerolling across refresh', () => {
    const state = createInitialState({ teamCount: 1, membersPerTeam: 2 })
    const member = state.teams[0]!.members[0]!
    const gameId = 'game-test-123'
    const turnNumber = 5

    // Save pending
    savePendingWheelResult(gameId, turnNumber, member)

    // Restore pending
    const recovered = getPendingWheelResult(gameId, turnNumber)
    expect(recovered).not.toBeNull()
    expect(recovered?.id).toBe(member.id)
    expect(recovered?.name).toBe(member.name)

    // Clear pending
    clearPendingWheelResult(gameId, turnNumber)
    expect(getPendingWheelResult(gameId, turnNumber)).toBeNull()
  })
})
