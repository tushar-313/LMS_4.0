/**
 * Foundation Tests
 *
 * Validates that the core type system, constants, and ID factories
 * are correctly structured and usable.
 */

import { describe, expect, it } from 'vitest'
import {
  createTeamId,
  createMemberId,
  createQuestionId,
  createEventId,
  createTestId,
  TOTAL_TEAMS,
  MEMBERS_PER_TEAM,
  QUALIFICATION_TARGET,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TimerStatus,
  TurnPhase,
} from '..'
import type { TeamId } from '..'

describe('Constants', () => {
  it('should have correct team configuration', () => {
    expect(TOTAL_TEAMS).toBe(20)
    expect(MEMBERS_PER_TEAM).toBe(4)
    expect(TOTAL_TEAMS * MEMBERS_PER_TEAM).toBe(80)
    expect(QUALIFICATION_TARGET).toBe(5)
  })
})

describe('Enums', () => {
  it('should have all game phases', () => {
    expect(Object.values(GamePhase)).toHaveLength(5)
    expect(GamePhase.Setup).toBe('setup')
    expect(GamePhase.Round1).toBe('round1')
    expect(GamePhase.Intermission).toBe('intermission')
    expect(GamePhase.Tiles).toBe('tiles')
    expect(GamePhase.Finished).toBe('finished')
  })

  it('should have all member statuses', () => {
    expect(Object.values(MemberStatus)).toHaveLength(4)
  })

  it('should have all team statuses', () => {
    expect(Object.values(TeamStatus)).toHaveLength(3)
  })

  it('should have all timer statuses', () => {
    expect(Object.values(TimerStatus)).toHaveLength(4)
  })

  it('should have all turn phases', () => {
    expect(Object.values(TurnPhase)).toHaveLength(8)
  })
})

describe('ID Factory', () => {
  it('should generate unique team IDs', () => {
    const id1 = createTeamId()
    const id2 = createTeamId()
    expect(id1).not.toBe(id2)
    expect(id1.startsWith('team-')).toBe(true)
  })

  it('should generate unique member IDs', () => {
    const id1 = createMemberId()
    const id2 = createMemberId()
    expect(id1).not.toBe(id2)
    expect(id1.startsWith('member-')).toBe(true)
  })

  it('should generate unique question IDs', () => {
    const id = createQuestionId()
    expect(id.startsWith('q-')).toBe(true)
  })

  it('should generate unique event IDs', () => {
    const id = createEventId()
    expect(id.startsWith('event-')).toBe(true)
  })

  it('should accept explicit IDs', () => {
    const id = createTeamId('team-alpha')
    expect(id).toBe('team-alpha')
  })

  it('should create deterministic test IDs', () => {
    const id = createTestId<TeamId>('team', 1)
    expect(id).toBe('team-test-001')

    const id2 = createTestId<TeamId>('team', 42)
    expect(id2).toBe('team-test-042')
  })
})
