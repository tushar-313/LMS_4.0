/**
 * Card Deck Generation and Dealing Engine
 *
 * Implements the official rulebook specification:
 * - 72 cards total: 8 green × 3, 8 blue × 3, 6 red × 4.
 * - Each team receives exactly 3 cards: 1 Green (Tier 1), 1 Blue (Tier 2), 1 Red (Tier 3).
 * - Cards are drawn blind (or deterministically configured in tests).
 */

import {
  CardTier,
  CardType,
} from '../types'
import type {
  CardInstance,
  CardInstanceId,
  GameState,
  TeamId,
} from '../types'
import { createCardInstanceId } from '../id-factory'

export const GREEN_CARD_TYPES: readonly CardType[] = [
  CardType.PassItOn,
  CardType.ExtraTime,
  CardType.Shield,
  CardType.SkipOne,
  CardType.ProtectOne,
  CardType.Consultancy,
  CardType.Sacrifice,
  CardType.DoubleShot,
]

export const BLUE_CARD_TYPES: readonly CardType[] = [
  CardType.SecondChance,
  CardType.ReviveLight,
  CardType.TradeTheDead,
  CardType.Joker,
  CardType.StealTime,
  CardType.DoubleOrNothing,
  CardType.Momentum,
  CardType.Spy,
]

export const RED_CARD_TYPES: readonly CardType[] = [
  CardType.Interception,
  CardType.TimeBomb,
  CardType.KnockKnock,
  CardType.Blackout,
  CardType.IronWall,
  CardType.TrickDemm,
]

/**
 * Creates the complete official 72-card physical deck:
 * - 8 green cards * 3 copies = 24 green cards
 * - 8 blue cards * 3 copies = 24 blue cards
 * - 6 red cards * 4 copies = 24 red cards
 * Total = 72 cards
 */
export function generateFullDeck(
  idGenerator?: (type: CardType, copyIndex: number) => CardInstanceId,
): CardInstance[] {
  const cards: CardInstance[] = []

  // Green cards: 8 types * 3 copies = 24 cards
  for (const cardType of GREEN_CARD_TYPES) {
    for (let c = 0; c < 3; c++) {
      const id = idGenerator ? idGenerator(cardType, c) : createCardInstanceId()
      cards.push({
        id,
        cardType,
        tier: CardTier.Green,
        ownerTeamId: '' as TeamId, // assigned when dealt
        originalOwnerTeamId: '' as TeamId,
        consumed: false,
        consumedAt: null,
        consumedAtTurn: null,
      })
    }
  }

  // Blue cards: 8 types * 3 copies = 24 cards
  for (const cardType of BLUE_CARD_TYPES) {
    for (let c = 0; c < 3; c++) {
      const id = idGenerator ? idGenerator(cardType, c) : createCardInstanceId()
      cards.push({
        id,
        cardType,
        tier: CardTier.Blue,
        ownerTeamId: '' as TeamId,
        originalOwnerTeamId: '' as TeamId,
        consumed: false,
        consumedAt: null,
        consumedAtTurn: null,
      })
    }
  }

  // Red cards: 6 types * 4 copies = 24 cards
  for (const cardType of RED_CARD_TYPES) {
    for (let c = 0; c < 4; c++) {
      const id = idGenerator ? idGenerator(cardType, c) : createCardInstanceId()
      cards.push({
        id,
        cardType,
        tier: CardTier.Red,
        ownerTeamId: '' as TeamId,
        originalOwnerTeamId: '' as TeamId,
        consumed: false,
        consumedAt: null,
        consumedAtTurn: null,
      })
    }
  }

  return cards
}

export interface DealOptions {
  /** Optional deterministic assignment for testing */
  deterministicAssignments?: Record<
    TeamId,
    { green: CardType; blue: CardType; red: CardType }
  >
  /** Custom seed or custom random function for reproducible shuffling */
  rng?: () => number
}

/**
 * Fisher-Yates array shuffle.
 */
function shuffle<T>(array: T[], rng: () => number = Math.random): T[] {
  const arr = [...array]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const temp = arr[i]!
    arr[i] = arr[j]!
    arr[j] = temp
  }
  return arr
}

/**
 * Deals 1 green, 1 blue, and 1 red card to each team in the game state.
 * Returns an updated GameState with card instances and team inventories populated.
 */
export function dealCardsToTeams(
  state: GameState,
  options: DealOptions = {},
): GameState {
  const rng = options.rng ?? Math.random
  const fullDeck = generateFullDeck()

  const greenDeck = shuffle(
    fullDeck.filter((c) => c.tier === CardTier.Green),
    rng,
  )
  const blueDeck = shuffle(
    fullDeck.filter((c) => c.tier === CardTier.Blue),
    rng,
  )
  const redDeck = shuffle(
    fullDeck.filter((c) => c.tier === CardTier.Red),
    rng,
  )

  const allAssignedCards: CardInstance[] = []
  const newTeams = state.teams.map((team) => {
    let greenCard: CardInstance
    let blueCard: CardInstance
    let redCard: CardInstance

    if (options.deterministicAssignments && options.deterministicAssignments[team.id]) {
      const { green, blue, red } = options.deterministicAssignments[team.id]!
      const gIdx = greenDeck.findIndex((c) => c.cardType === green)
      const bIdx = blueDeck.findIndex((c) => c.cardType === blue)
      const rIdx = redDeck.findIndex((c) => c.cardType === red)

      greenCard = (gIdx !== -1 ? greenDeck.splice(gIdx, 1)[0] : greenDeck.pop())!
      blueCard = (bIdx !== -1 ? blueDeck.splice(bIdx, 1)[0] : blueDeck.pop())!
      redCard = (rIdx !== -1 ? redDeck.splice(rIdx, 1)[0] : redDeck.pop())!
    } else {
      greenCard = greenDeck.pop()!
      blueCard = blueDeck.pop()!
      redCard = redDeck.pop()!
    }

    const assignedGreen: CardInstance = {
      ...greenCard,
      ownerTeamId: team.id,
      originalOwnerTeamId: team.id,
    }
    const assignedBlue: CardInstance = {
      ...blueCard,
      ownerTeamId: team.id,
      originalOwnerTeamId: team.id,
    }
    const assignedRed: CardInstance = {
      ...redCard,
      ownerTeamId: team.id,
      originalOwnerTeamId: team.id,
    }

    allAssignedCards.push(assignedGreen, assignedBlue, assignedRed)

    return {
      ...team,
      cardInventory: [assignedGreen.id, assignedBlue.id, assignedRed.id],
      consumedCards: [],
    }
  })

  // Retain unassigned cards in reserve
  const remainingReserve = [...greenDeck, ...blueDeck, ...redDeck]

  return {
    ...state,
    teams: newTeams,
    cards: [...allAssignedCards, ...remainingReserve],
  }
}
