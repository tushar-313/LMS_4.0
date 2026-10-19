/**
 * Card Definitions Registry & Organiser Catalogue
 *
 * Single source of truth for all 22 power cards in Last Man Standing 4.0.
 *
 * ARCHITECTURAL SPECIFICATION:
 * All 22 power cards are physical cards distributed to teams outside the website.
 * The website does not maintain or simulate private team card inventories.
 * This catalogue serves as the general organiser-facing reference showing
 * card names, tiers, rules, effects, and timing windows.
 */

import {
  ActivationWindow,
  CardTier,
  CardType,
} from '../types'
import type {
  CardDefinition,
} from '../types'

const W = ActivationWindow

export const CARD_DEFINITIONS: Readonly<Record<CardType, CardDefinition>> = {
  // ─── Green Tier 1: Survival Cards ──────────────────────────────────────────

  [CardType.PassItOn]: {
    type: CardType.PassItOn,
    tier: CardTier.Green,
    name: 'Pass It On',
    description:
      'Pass your current question to the next team. They must answer their own question and yours.',
    timingRule: 'When to play: before your team starts answering.',
    activationWindows: [W.BeforeQuestion, W.DuringQuestion],
    requiresTarget: false, // Target is implicitly the next active team in turn rotation
    requiresMemberSelection: false,
  },

  [CardType.ExtraTime]: {
    type: CardType.ExtraTime,
    tier: CardTier.Green,
    name: 'Extra Time',
    description: 'Get 60 extra seconds to answer your current question.',
    timingRule: 'When to play: after the question is read, before your time runs out.',
    activationWindows: [W.DuringQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.Shield]: {
    type: CardType.Shield,
    tier: CardTier.Green,
    name: 'Shield',
    description: 'If your team answers this question wrong, no one on your team is eliminated.',
    timingRule: 'When to play: before the question is read.',
    activationWindows: [W.BeforeQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.SkipOne]: {
    type: CardType.SkipOne,
    tier: CardTier.Green,
    name: 'Skip One',
    description: 'Skip your current question. No one answers it and no one is eliminated.',
    timingRule: 'When to play: before your team starts answering.',
    activationWindows: [W.BeforeQuestion, W.DuringQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.ProtectOne]: {
    type: CardType.ProtectOne,
    tier: CardTier.Green,
    name: 'Protect One',
    description: 'Pick one teammate. They cannot be eliminated this round.',
    timingRule: 'When to play: after a wrong answer, before the wheel spins.',
    activationWindows: [W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.Consultancy]: {
    type: CardType.Consultancy,
    tier: CardTier.Green,
    name: 'Consultancy',
    description:
      'For one question, your eliminated teammates can rejoin the discussion and help by voice. They stay eliminated.',
    timingRule: 'When to play: after the question is read.',
    activationWindows: [W.DuringQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.Sacrifice]: {
    type: CardType.Sacrifice,
    tier: CardTier.Green,
    name: 'Sacrifice',
    description:
      'After a wrong answer, your team chooses which member is eliminated, instead of the wheel deciding.',
    timingRule: 'When to play: after a wrong answer, before the wheel spins.',
    activationWindows: [W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.DoubleShot]: {
    type: CardType.DoubleShot,
    tier: CardTier.Green,
    name: 'Double Shot',
    description:
      'Your team is asked two questions. Get at least one right and no one is eliminated.',
    timingRule: 'When to play: before the question is read.',
    activationWindows: [W.BeforeQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  // ─── Blue Tier 2: Strategy & Comeback Cards ────────────────────────────────

  [CardType.SecondChance]: {
    type: CardType.SecondChance,
    tier: CardTier.Blue,
    name: 'Second Chance',
    description:
      'After a wrong answer, you get one more question. Answer it right and no one is eliminated.',
    timingRule: 'When to play: right after your team gives a wrong answer.',
    activationWindows: [W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.ReviveLight]: {
    type: CardType.ReviveLight,
    tier: CardTier.Blue,
    name: 'Revive Light',
    description: 'Bring back one eliminated teammate of your choice. They rejoin at once.',
    timingRule: 'When to play: before the next question is asked.',
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.TradeTheDead]: {
    type: CardType.TradeTheDead,
    tier: CardTier.Blue,
    name: 'Trade the Dead',
    description: 'Swap one of your alive members for one of your eliminated members.',
    timingRule: 'When to play: before your next question.',
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.Joker]: {
    type: CardType.Joker,
    tier: CardTier.Blue,
    name: 'Joker',
    description:
      "Swap your Tier 1 (green) card for a rival team's Tier 3 (red) card. Wasted if either team no longer holds that card.",
    timingRule: "When to play: before the rival team's question.",
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.StealTime]: {
    type: CardType.StealTime,
    tier: CardTier.Blue,
    name: 'Steal Time',
    description:
      'A rival team of your choice gets only 10 seconds on their next question. Your team gets 60 extra seconds on your next question.',
    timingRule: "When to play: before the rival team's next question.",
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.DoubleOrNothing]: {
    type: CardType.DoubleOrNothing,
    tier: CardTier.Blue,
    name: 'Double or Nothing',
    description:
      'One chosen member answers your next question alone, with no discussion. Right: revive one teammate. Wrong: lose one member, no shield.',
    timingRule: 'When to play: after the question is read.',
    activationWindows: [W.DuringQuestion, W.BeforeQuestion],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.Momentum]: {
    type: CardType.Momentum,
    tier: CardTier.Blue,
    name: 'Momentum',
    description:
      'Play right after a correct answer. If your team then answers its next two questions correctly in a row, revive one teammate. One wrong answer cancels it.',
    timingRule: 'When to play: right after a correct answer.',
    activationWindows: [W.AfterCorrectAnswer],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.Spy]: {
    type: CardType.Spy,
    tier: CardTier.Blue,
    name: 'Spy',
    description: "Secretly look at one rival team's unused Power Cards. It has no other effect.",
    timingRule: 'When to play: any time on your turn.',
    activationWindows: [W.AnyTimeDuringTurn, W.BeforeQuestion, W.DuringQuestion],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  // ─── Red Tier 3: High Impact Cards ─────────────────────────────────────────

  [CardType.Interception]: {
    type: CardType.Interception,
    tier: CardTier.Red,
    name: 'Interception',
    description:
      'When any rival team answers wrong, your team may answer that same question. Right: revive one teammate, or shield your team this round. Wrong: nothing happens, no penalty. Only one team may intercept, and it does not save the team that missed.',
    timingRule: 'When to play: right after a rival team answers wrong.',
    activationWindows: [W.Reactive, W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.TimeBomb]: {
    type: CardType.TimeBomb,
    tier: CardTier.Red,
    name: 'Time Bomb',
    description: "Cut a chosen rival team's timer in half on their next question.",
    timingRule: "When to play: before that rival team's next question.",
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.KnockKnock]: {
    type: CardType.KnockKnock,
    tier: CardTier.Red,
    name: 'Knock Knock',
    description:
      'Ask a tech question of your own (host approved, one clear answer) to a rival team. If they answer right, nothing happens. If they miss it, your team must answer it right to stay safe. If your team also misses, you lose one member.',
    timingRule: "When to play: before the rival team's question.",
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.Blackout]: {
    type: CardType.Blackout,
    tier: CardTier.Red,
    name: 'Blackout',
    description: 'A chosen rival team must answer their next question alone, with no discussion.',
    timingRule: "When to play: before that rival team's next question.",
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.IronWall]: {
    type: CardType.IronWall,
    tier: CardTier.Red,
    name: 'Iron Wall',
    description:
      "Your team is immune to all other teams' Power Card effects for the next 2 rounds. It does not stop normal eliminations.",
    timingRule: 'When to play: before a question, or at the start of your turn.',
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.TrickDemm]: {
    type: CardType.TrickDemm,
    tier: CardTier.Red,
    name: 'Trick Demm',
    description:
      'Pick a rival team. Their next question is swapped for a harder one, and your next question becomes an easier one.',
    timingRule: "When to play: before the rival team's next turn.",
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },
}

/**
 * Returns all 22 card definitions as an organiser-facing catalogue array.
 */
export function getCardCatalogue(): CardDefinition[] {
  return Object.values(CARD_DEFINITIONS)
}

/**
 * Get all card definitions for a given tier.
 */
export function getCardsByTier(tier: CardTier): CardDefinition[] {
  return Object.values(CARD_DEFINITIONS).filter((c) => c.tier === tier)
}

/**
 * Get the card definition for a given card type.
 */
export function getCardDefinition(type: CardType): CardDefinition {
  return CARD_DEFINITIONS[type]
}

/**
 * Validate that a card can be played in the given activation window.
 */
export function isValidActivationWindow(
  cardType: CardType,
  window: ActivationWindow,
): boolean {
  return CARD_DEFINITIONS[cardType].activationWindows.includes(window)
}
