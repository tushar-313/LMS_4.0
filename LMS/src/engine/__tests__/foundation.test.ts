/**
 * Foundation Tests
 *
 * Validates that the core type system, constants, ID factories,
 * and card definitions are correctly structured and usable.
 */

import { describe, expect, it } from 'vitest'
import {
  CARD_DEFINITIONS,
  CardTier,
  CardType,
  getCardsByTier,
  getCardDefinition,
  isValidActivationWindow,
  ActivationWindow,
  createTeamId,
  createMemberId,
  createQuestionId,
  createCardInstanceId,
  createEventId,
  createEffectId,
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
import type { TeamId, CardDefinition } from '..'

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

describe('Card Definitions', () => {
  it('should define exactly 22 card types', () => {
    const cardTypes = Object.values(CardType)
    expect(cardTypes).toHaveLength(22)
  })

  it('should have a definition for every card type', () => {
    for (const type of Object.values(CardType)) {
      expect(CARD_DEFINITIONS[type]).toBeDefined()
      expect(CARD_DEFINITIONS[type].type).toBe(type)
    }
  })

  it('should have 8 green cards', () => {
    const green = getCardsByTier(CardTier.Green)
    expect(green).toHaveLength(8)
    green.forEach((card: CardDefinition) => expect(card.tier).toBe(CardTier.Green))
  })

  it('should have 8 blue cards', () => {
    const blue = getCardsByTier(CardTier.Blue)
    expect(blue).toHaveLength(8)
    blue.forEach((card: CardDefinition) => expect(card.tier).toBe(CardTier.Blue))
  })

  it('should have 6 red cards', () => {
    const red = getCardsByTier(CardTier.Red)
    expect(red).toHaveLength(6)
    red.forEach((card: CardDefinition) => expect(card.tier).toBe(CardTier.Red))
  })

  it('should correctly report activation window validity', () => {
    // Shield is played before the question is read (verified by official rulebook)
    expect(
      isValidActivationWindow(CardType.Shield, ActivationWindow.BeforeQuestion),
    ).toBe(true)

    // Shield cannot be played after a correct answer
    expect(
      isValidActivationWindow(CardType.Shield, ActivationWindow.AfterCorrectAnswer),
    ).toBe(false)

    // ExtraTime can be played during a question
    expect(
      isValidActivationWindow(CardType.ExtraTime, ActivationWindow.DuringQuestion),
    ).toBe(true)
  })

  it('every card should have at least one activation window', () => {
    for (const def of Object.values(CARD_DEFINITIONS) as CardDefinition[]) {
      expect(def.activationWindows.length).toBeGreaterThan(0)
    }
  })

  it('every card should have a non-empty name and description', () => {
    for (const def of Object.values(CARD_DEFINITIONS) as CardDefinition[]) {
      expect(def.name.length).toBeGreaterThan(0)
      expect(def.description.length).toBeGreaterThan(0)
    }
  })

  it('getCardDefinition should return the correct definition', () => {
    const shield = getCardDefinition(CardType.Shield)
    expect(shield.name).toBe('Shield')
    expect(shield.tier).toBe(CardTier.Green)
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

  it('should generate unique card instance IDs', () => {
    const id = createCardInstanceId()
    expect(id.startsWith('card-')).toBe(true)
  })

  it('should generate unique event IDs', () => {
    const id = createEventId()
    expect(id.startsWith('event-')).toBe(true)
  })

  it('should generate unique effect IDs', () => {
    const id = createEffectId()
    expect(id.startsWith('effect-')).toBe(true)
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
