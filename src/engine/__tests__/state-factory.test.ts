import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  validateStateOptions,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TOTAL_TEAMS,
  MEMBERS_PER_TEAM,
  QUALIFICATION_TARGET,
  DEFAULT_TIMER_DURATION_MS,
} from '../index'

describe('State Factory', () => {
  describe('Standard 20-team configuration', () => {
    it('initializes 20 teams with 4 members each (80 total participants)', () => {
      const state = createInitialState()

      expect(state.teams).toHaveLength(TOTAL_TEAMS)
      expect(state.turnOrder).toHaveLength(TOTAL_TEAMS)
      expect(state.phase).toBe(GamePhase.Setup)
      expect(state.currentTurn).toBeNull()
      expect(state.qualificationTarget).toBe(QUALIFICATION_TARGET)
      expect(state.defaultTimerDurationMs).toBe(DEFAULT_TIMER_DURATION_MS)

      let totalMembers = 0
      const allMemberIds = new Set<string>()
      const allTeamIds = new Set<string>()

      for (const team of state.teams) {
        expect(allTeamIds.has(team.id)).toBe(false)
        allTeamIds.add(team.id)

        expect(team.status).toBe(TeamStatus.Active)
        expect(team.members).toHaveLength(MEMBERS_PER_TEAM)

        for (const member of team.members) {
          expect(allMemberIds.has(member.id)).toBe(false)
          allMemberIds.add(member.id)

          expect(member.teamId).toBe(team.id)
          expect(member.status).toBe(MemberStatus.Active)
          expect(member.eliminationCount).toBe(0)
          expect(member.revivalCount).toBe(0)
          totalMembers++
        }
      }

      expect(totalMembers).toBe(80)
      expect(allMemberIds.size).toBe(80)
      expect(allTeamIds.size).toBe(20)
    })

    it('records the GameStarted initial audit event', () => {
      const state = createInitialState()
      expect(state.eventHistory).toHaveLength(1)
      expect(state.eventHistory[0]?.type).toBe('game_started')
    })
  })

  describe('Configurable / Smaller configurations for unit testing', () => {
    it('supports 6 teams with 2 members each and qualification target of 3', () => {
      const state = createInitialState({
        teamCount: 6,
        membersPerTeam: 2,
        qualificationTarget: 3,
        defaultTimerDurationMs: 45_000,
      })

      expect(state.teams).toHaveLength(6)
      expect(state.turnOrder).toHaveLength(6)
      expect(state.qualificationTarget).toBe(3)
      expect(state.defaultTimerDurationMs).toBe(45_000)

      for (const team of state.teams) {
        expect(team.members).toHaveLength(2)
      }
    })

    it('supports custom team and member names', () => {
      const state = createInitialState({
        teamCount: 2,
        membersPerTeam: 2,
        qualificationTarget: 1,
        teamNames: ['Alpha', 'Beta'],
        memberNamesByTeam: [
          ['Alice', 'Bob'],
          ['Charlie', 'Dana'],
        ],
      })

      expect(state.teams[0]?.name).toBe('Alpha')
      expect(state.teams[0]?.members[0]?.name).toBe('Alice')
      expect(state.teams[0]?.members[1]?.name).toBe('Bob')

      expect(state.teams[1]?.name).toBe('Beta')
      expect(state.teams[1]?.members[0]?.name).toBe('Charlie')
      expect(state.teams[1]?.members[1]?.name).toBe('Dana')
    })
  })

  describe('Validation of invalid configurations', () => {
    it('rejects teamCount < 1', () => {
      expect(() => validateStateOptions({ teamCount: 0 })).toThrow(/Invalid teamCount/)
      expect(() => validateStateOptions({ teamCount: -5 })).toThrow(/Invalid teamCount/)
    })

    it('rejects membersPerTeam < 1', () => {
      expect(() => validateStateOptions({ membersPerTeam: 0 })).toThrow(/Invalid membersPerTeam/)
    })

    it('rejects qualificationTarget < 1', () => {
      expect(() => validateStateOptions({ qualificationTarget: 0 })).toThrow(/Invalid qualificationTarget/)
    })

    it('rejects qualificationTarget > teamCount', () => {
      expect(() =>
        validateStateOptions({ teamCount: 4, qualificationTarget: 5 }),
      ).toThrow(/qualificationTarget \(5\) cannot exceed teamCount \(4\)/)
    })

    it('rejects invalid defaultTimerDurationMs', () => {
      expect(() => validateStateOptions({ defaultTimerDurationMs: 0 })).toThrow(/Invalid defaultTimerDurationMs/)
      expect(() => validateStateOptions({ defaultTimerDurationMs: -100 })).toThrow(/Invalid defaultTimerDurationMs/)
    })
  })
})
