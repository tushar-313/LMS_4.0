import { describe, expect, it } from 'vitest'
import {
  CardTier,
  CardType,
  CARD_DEFINITIONS,
  getCardsByTier,
  getCardDefinition,
  generateFullDeck,
  GREEN_CARD_TYPES,
  BLUE_CARD_TYPES,
  RED_CARD_TYPES,
} from '../index'

describe('Last Man Standing 4.0 — Phase 2: Card Definitions & Deck Registry', () => {
  describe('Rulebook Verification: 22 Power Cards', () => {
    it('defines exactly 22 power cards matching the official rulebook', () => {
      const allCards = Object.values(CARD_DEFINITIONS)
      expect(allCards).toHaveLength(22)
    })

    it('contains exactly 8 Green (Tier 1) cards', () => {
      const greenCards = getCardsByTier(CardTier.Green)
      expect(greenCards).toHaveLength(8)
      expect(GREEN_CARD_TYPES).toHaveLength(8)
      const expectedGreen = [
        CardType.PassItOn,
        CardType.ExtraTime,
        CardType.Shield,
        CardType.SkipOne,
        CardType.ProtectOne,
        CardType.Consultancy,
        CardType.Sacrifice,
        CardType.DoubleShot,
      ]
      for (const type of expectedGreen) {
        const def = getCardDefinition(type)
        expect(def.tier).toBe(CardTier.Green)
        expect(def.name).toBeTruthy()
        expect(def.description).toBeTruthy()
        expect(def.activationWindows.length).toBeGreaterThan(0)
      }
    })

    it('contains exactly 8 Blue (Tier 2) cards', () => {
      const blueCards = getCardsByTier(CardTier.Blue)
      expect(blueCards).toHaveLength(8)
      expect(BLUE_CARD_TYPES).toHaveLength(8)
      const expectedBlue = [
        CardType.SecondChance,
        CardType.ReviveLight,
        CardType.TradeTheDead,
        CardType.Joker,
        CardType.StealTime,
        CardType.DoubleOrNothing,
        CardType.Momentum,
        CardType.Spy,
      ]
      for (const type of expectedBlue) {
        const def = getCardDefinition(type)
        expect(def.tier).toBe(CardTier.Blue)
        expect(def.name).toBeTruthy()
        expect(def.description).toBeTruthy()
        expect(def.activationWindows.length).toBeGreaterThan(0)
      }
    })

    it('contains exactly 6 Red (Tier 3) cards', () => {
      const redCards = getCardsByTier(CardTier.Red)
      expect(redCards).toHaveLength(6)
      expect(RED_CARD_TYPES).toHaveLength(6)
      const expectedRed = [
        CardType.Interception,
        CardType.TimeBomb,
        CardType.KnockKnock,
        CardType.Blackout,
        CardType.IronWall,
        CardType.TrickDemm,
      ]
      for (const type of expectedRed) {
        const def = getCardDefinition(type)
        expect(def.tier).toBe(CardTier.Red)
        expect(def.name).toBeTruthy()
        expect(def.description).toBeTruthy()
        expect(def.activationWindows.length).toBeGreaterThan(0)
      }
    })

    it('faithfully matches targeting and member selection requirements', () => {
      // Cards requiring rival target
      expect(CARD_DEFINITIONS[CardType.Joker].requiresTarget).toBe(true)
      expect(CARD_DEFINITIONS[CardType.StealTime].requiresTarget).toBe(true)
      expect(CARD_DEFINITIONS[CardType.Spy].requiresTarget).toBe(true)
      expect(CARD_DEFINITIONS[CardType.TimeBomb].requiresTarget).toBe(true)
      expect(CARD_DEFINITIONS[CardType.KnockKnock].requiresTarget).toBe(true)
      expect(CARD_DEFINITIONS[CardType.Blackout].requiresTarget).toBe(true)
      expect(CARD_DEFINITIONS[CardType.TrickDemm].requiresTarget).toBe(true)

      // Cards requiring member selection
      expect(CARD_DEFINITIONS[CardType.ProtectOne].requiresMemberSelection).toBe(true)
      expect(CARD_DEFINITIONS[CardType.Sacrifice].requiresMemberSelection).toBe(true)
      expect(CARD_DEFINITIONS[CardType.ReviveLight].requiresMemberSelection).toBe(true)
      expect(CARD_DEFINITIONS[CardType.TradeTheDead].requiresMemberSelection).toBe(true)
      expect(CARD_DEFINITIONS[CardType.DoubleOrNothing].requiresMemberSelection).toBe(true)

      // Cards that do NOT require targets
      expect(CARD_DEFINITIONS[CardType.Shield].requiresTarget).toBe(false)
      expect(CARD_DEFINITIONS[CardType.ExtraTime].requiresTarget).toBe(false)
      expect(CARD_DEFINITIONS[CardType.SkipOne].requiresTarget).toBe(false)
      expect(CARD_DEFINITIONS[CardType.IronWall].requiresTarget).toBe(false)
    })
  })

  describe('Official 72-Card Physical Deck Generation', () => {
    it('generates a full physical deck of exactly 72 cards with correct tier ratios', () => {
      const fullDeck = generateFullDeck()
      expect(fullDeck).toHaveLength(72)

      const green = fullDeck.filter((c) => c.tier === CardTier.Green)
      const blue = fullDeck.filter((c) => c.tier === CardTier.Blue)
      const red = fullDeck.filter((c) => c.tier === CardTier.Red)

      // 8 green * 3 copies = 24
      expect(green).toHaveLength(24)
      // 8 blue * 3 copies = 24
      expect(blue).toHaveLength(24)
      // 6 red * 4 copies = 24
      expect(red).toHaveLength(24)

      // Check each green card type has exactly 3 copies
      for (const type of GREEN_CARD_TYPES) {
        expect(green.filter((c) => c.cardType === type)).toHaveLength(3)
      }
      // Check each blue card type has exactly 3 copies
      for (const type of BLUE_CARD_TYPES) {
        expect(blue.filter((c) => c.cardType === type)).toHaveLength(3)
      }
      // Check each red card type has exactly 4 copies
      for (const type of RED_CARD_TYPES) {
        expect(red.filter((c) => c.cardType === type)).toHaveLength(4)
      }
    })
  })

  describe('Organiser Card Catalogue & Timing Rules', () => {
    it('provides all 22 cards in the organiser catalogue with explicit timing rules and descriptions', () => {
      const allCards = Object.values(CARD_DEFINITIONS)
      expect(allCards).toHaveLength(22)

      for (const card of allCards) {
        expect(card.name).toBeTruthy()
        expect(card.tier).toBeTruthy()
        expect(card.description).toBeTruthy()
        expect(card.timingRule).toBeTruthy()
        expect(card.activationWindows.length).toBeGreaterThan(0)
      }
    })

    it('faithfully specifies timing rules for pre-question and question cards', () => {
      // Pass It On & Skip One: Play before your team starts answering
      expect(CARD_DEFINITIONS[CardType.PassItOn].timingRule).toMatch(/before.*answering/i)
      expect(CARD_DEFINITIONS[CardType.SkipOne].timingRule).toMatch(/before.*answering/i)

      // Shield: Play before the question is read
      expect(CARD_DEFINITIONS[CardType.Shield].timingRule).toMatch(/before.*read/i)

      // Extra Time: Play while time runs out
      expect(CARD_DEFINITIONS[CardType.ExtraTime].timingRule).toMatch(/before your time runs out/i)

      // Interception: When a rival team answers wrong
      expect(CARD_DEFINITIONS[CardType.Interception].timingRule).toMatch(/rival team answers wrong/i)
    })
  })
})

