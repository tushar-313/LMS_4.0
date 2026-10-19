/**
 * Card Definitions Registry
 *
 * Static metadata for all 22 power cards in Last Man Standing 4.0.
 * This file is the single source of truth for card names, tiers,
 * activation windows, and targeting requirements.
 *
 * IMPORTANT: Activation windows are based on the prompt description.
 * Without the actual rulebook, some assignments are PROVISIONAL
 * and marked with comments. These must be verified against the
 * official rulebook before the event.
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
  // ─── Green Tier 1 ───────────────────────────────────────────────────────

  [CardType.PassItOn]: {
    type: CardType.PassItOn,
    tier: CardTier.Green,
    name: 'Pass It On',
    description:
      'Pass the current question to the next team, which must answer its own question and the passed question.',
    activationWindows: [W.BeforeQuestion, W.DuringQuestion], // PROVISIONAL: unclear if allowed mid-question
    requiresTarget: false, // target is implicitly the next team in order
    requiresMemberSelection: false,
  },

  [CardType.ExtraTime]: {
    type: CardType.ExtraTime,
    tier: CardTier.Green,
    name: 'Extra Time',
    description: 'Add 60 seconds to the current timer.',
    activationWindows: [W.DuringQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.Shield]: {
    type: CardType.Shield,
    tier: CardTier.Green,
    name: 'Shield',
    description: 'A wrong answer does not eliminate a member.',
    activationWindows: [W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.SkipOne]: {
    type: CardType.SkipOne,
    tier: CardTier.Green,
    name: 'Skip One',
    description: 'Skip the current question without answering or eliminating a member.',
    activationWindows: [W.BeforeQuestion, W.DuringQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.ProtectOne]: {
    type: CardType.ProtectOne,
    tier: CardTier.Green,
    name: 'Protect One',
    description:
      'Choose a teammate who is immune to elimination for the current round.',
    activationWindows: [W.BeforeQuestion, W.AnyTimeDuringTurn], // PROVISIONAL: timing unclear
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.Consultancy]: {
    type: CardType.Consultancy,
    tier: CardTier.Green,
    name: 'Consultancy',
    description:
      'Eliminated teammates may verbally assist with one question but remain eliminated.',
    activationWindows: [W.DuringQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.Sacrifice]: {
    type: CardType.Sacrifice,
    tier: CardTier.Green,
    name: 'Sacrifice',
    description:
      'After a wrong answer, choose an eliminated member instead of using the wheel.',
    activationWindows: [W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: true, // must select which eliminated member to sacrifice
  },

  [CardType.DoubleShot]: {
    type: CardType.DoubleShot,
    tier: CardTier.Green,
    name: 'Double Shot',
    description:
      'Answer two questions; at least one correct answer prevents elimination.',
    activationWindows: [W.BeforeQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  // ─── Blue Tier 2 ───────────────────────────────────────────────────────

  [CardType.SecondChance]: {
    type: CardType.SecondChance,
    tier: CardTier.Blue,
    name: 'Second Chance',
    description:
      'After a wrong answer, receive another question; a correct answer prevents elimination.',
    activationWindows: [W.AfterWrongAnswer],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.ReviveLight]: {
    type: CardType.ReviveLight,
    tier: CardTier.Blue,
    name: 'Revive Light',
    description: 'Revive one eliminated member.',
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.TradeTheDead]: {
    type: CardType.TradeTheDead,
    tier: CardTier.Blue,
    name: 'Trade the Dead',
    description: 'Exchange one active member for one eliminated member.',
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: false,
    requiresMemberSelection: true, // must select which active + which eliminated
  },

  [CardType.Joker]: {
    type: CardType.Joker,
    tier: CardTier.Blue,
    name: 'Joker',
    description:
      "Exchange the team's Tier 1 green card for a rival team's Tier 3 red card.",
    activationWindows: [W.AnyTimeDuringTurn], // PROVISIONAL: exact timing unclear
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.StealTime]: {
    type: CardType.StealTime,
    tier: CardTier.Blue,
    name: 'Steal Time',
    description:
      'The chosen rival receives 10 seconds on its next question; the activating team receives 60 extra seconds on its next question.',
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.DoubleOrNothing]: {
    type: CardType.DoubleOrNothing,
    tier: CardTier.Blue,
    name: 'Double or Nothing',
    description:
      'A selected member answers the next question alone. Correct: revive a teammate. Wrong: lose a member without Shield protection.',
    activationWindows: [W.BeforeQuestion],
    requiresTarget: false,
    requiresMemberSelection: true,
  },

  [CardType.Momentum]: {
    type: CardType.Momentum,
    tier: CardTier.Blue,
    name: 'Momentum',
    description:
      'After a correct answer, the next two questions must also be answered correctly in a row to revive one teammate. A wrong answer cancels the effect.',
    activationWindows: [W.AfterCorrectAnswer],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.Spy]: {
    type: CardType.Spy,
    tier: CardTier.Blue,
    name: 'Spy',
    description: "View a rival's unused cards without another effect.",
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  // ─── Red Tier 3 ────────────────────────────────────────────────────────

  [CardType.Interception]: {
    type: CardType.Interception,
    tier: CardTier.Red,
    name: 'Interception',
    description:
      'After a rival answers incorrectly, answer the same question. If correct, revive a teammate or shield for the round.',
    activationWindows: [W.Reactive],
    requiresTarget: false, // triggered reactively, source is self
    requiresMemberSelection: false,
  },

  [CardType.TimeBomb]: {
    type: CardType.TimeBomb,
    tier: CardTier.Red,
    name: 'Time Bomb',
    description: "Halve a chosen rival's timer on its next question.",
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.KnockKnock]: {
    type: CardType.KnockKnock,
    tier: CardTier.Red,
    name: 'Knock Knock',
    description:
      'Ask a host-approved technical question to a rival. If the rival misses, the activating team must answer correctly to stay safe.',
    activationWindows: [W.AnyTimeDuringTurn], // PROVISIONAL: complex multi-step
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.Blackout]: {
    type: CardType.Blackout,
    tier: CardTier.Red,
    name: 'Blackout',
    description:
      'A chosen rival must answer its next question alone without discussion.',
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },

  [CardType.IronWall]: {
    type: CardType.IronWall,
    tier: CardTier.Red,
    name: 'Iron Wall',
    description:
      "The team is immune to other teams' power-card effects for the next two rounds, but not to normal eliminations.",
    activationWindows: [W.AnyTimeDuringTurn, W.BeforeQuestion],
    requiresTarget: false,
    requiresMemberSelection: false,
  },

  [CardType.TrickDemm]: {
    type: CardType.TrickDemm,
    tier: CardTier.Red,
    name: 'Trick Demm',
    description:
      'The rival receives a harder question, while the activating team receives an easier question on its next turn.',
    activationWindows: [W.AnyTimeDuringTurn],
    requiresTarget: true,
    requiresMemberSelection: false,
  },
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
