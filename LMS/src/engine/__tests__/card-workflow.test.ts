import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  proposeCardPlay,
  getCardCatalogue,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
  CardType,
  CardTier,
  GameEventType,
  type PlayCardAction,
  type RejectCardPlayAction,
} from '../index'

describe('Last Man Standing 4.0 — Phase 2: Organiser Physical Card Workflow', () => {
  function setupGame() {
    let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
    state = { ...state, phase: GamePhase.Round1 }
    return state
  }

  describe('Organiser Reference Catalogue (Requirement 1)', () => {
    it('provides an organiser-facing catalogue of all 22 cards with names, tiers, effects, and timing rules', () => {
      const catalogue = getCardCatalogue()
      expect(catalogue).toHaveLength(22)

      for (const card of catalogue) {
        expect(card.type).toBeTruthy()
        expect(card.name).toBeTruthy()
        expect(card.tier).toMatch(/^(green|blue|red)$/)
        expect(card.description).toBeTruthy()
        expect(card.timingRule).toBeTruthy()
        expect(card.activationWindows.length).toBeGreaterThan(0)
      }

      // Check tier distribution: 8 Green, 8 Blue, 6 Red
      expect(catalogue.filter((c) => c.tier === CardTier.Green)).toHaveLength(8)
      expect(catalogue.filter((c) => c.tier === CardTier.Blue)).toHaveLength(8)
      expect(catalogue.filter((c) => c.tier === CardTier.Red)).toHaveLength(6)
    })
  })

  describe('Stage 1, 2, 3: Propose, Validate, and Preview (Pure and Non-Mutating)', () => {
    it('generates a full preview with consequences for a valid physical card proposal without mutating state', () => {
      let state = setupGame()

      // Start turn for Team 0
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const team0 = state.teams[0]!

      // Stage 1 & 2 & 3: Organiser selects announced card (e.g. Skip One)
      const preview = proposeCardPlay(state, {
        cardType: CardType.SkipOne,
        sourceTeamId: team0.id,
      })

      // Verification of Preview
      expect(preview.valid).toBe(true)
      expect(preview.cardType).toBe(CardType.SkipOne)
      expect(preview.sourceTeamName).toBe(team0.name)
      expect(preview.consequences).toBeDefined()
      expect(preview.consequences!.length).toBeGreaterThan(0)
      expect(preview.summaryOfEffect).toBeTruthy()

      // Requirement 6 & 8: Verify that proposal DID NOT mutate state or require inventory!
      expect(state.currentTurn?.cardUsedThisTurn).toBe(false)
      expect(state.eventHistory.some((e) => e.type === GameEventType.CardPlayed)).toBe(false)
    })

    it('does not reject a card solely because the software has no digital inventory record (Requirement 8)', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const team0 = state.teams[0]!

      // Team 0 has empty digital inventory in state.team
      expect(team0.cardInventory).toHaveLength(0)

      // Organiser proposes a physical card announced by the team
      const preview = proposeCardPlay(state, {
        cardType: CardType.Shield,
        sourceTeamId: team0.id,
      })

      // Proposal is valid despite 0 digital inventory
      expect(preview.valid).toBe(true)
      expect(preview.errors).toHaveLength(0)
    })

    it('enforces timing windows according to the official rulebook', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const team0 = state.teams[0]!

      // Shield must be played before question is read (BeforeQuestion)
      // Transition turn to QuestionActive
      state = {
        ...state,
        currentTurn: {
          ...state.currentTurn!,
          phase: TurnPhase.QuestionActive,
        },
      }

      const preview = proposeCardPlay(state, {
        cardType: CardType.Shield,
        sourceTeamId: team0.id,
      })

      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/cannot be played in the current window/)
    })

    it('enforces the rule: only one card per team per question', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const team0 = state.teams[0]!

      // Flag turn as already having used a card
      state = {
        ...state,
        currentTurn: {
          ...state.currentTurn!,
          cardUsedThisTurn: true,
        },
      }

      const preview = proposeCardPlay(state, {
        cardType: CardType.SkipOne,
        sourceTeamId: team0.id,
      })

      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/already played a power card on this question/)
    })

    it('protects rival teams who have an active Iron Wall effect from targeted cards', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const team0 = state.teams[0]!
      const team1 = state.teams[1]!

      state = {
        ...state,
        activeEffects: [
          {
            id: 'eff-iron-wall' as any,
            cardType: CardType.IronWall,
            cardInstanceId: 'card-iw' as any,
            sourceTeamId: team1.id,
            targetTeamId: null,
            createdAtTurn: 1,
            expiresAtTurn: null,
            status: 'in_progress' as any,
            data: { kind: 'iron_wall', roundsRemaining: 2 },
          },
        ],
      }

      // Team 0 attempts to play Joker targeting Team 1
      const preview = proposeCardPlay(state, {
        cardType: CardType.Joker,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
      })

      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/immune to rival power card effects due to active Iron Wall/)
    })
  })

  describe('Stage 4: Organiser Decision (Reject vs Confirm)', () => {
    it('rejecting a proposed card play leaves state untouched and records an audit cancellation event', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const team0 = state.teams[0]!

      // Organiser rejects the proposal
      const rejectAction: RejectCardPlayAction = {
        type: ActionType.RejectCardPlay,
        cardType: CardType.Shield,
        sourceTeamId: team0.id,
        reason: 'Host determined card was announced after timing window elapsed',
        timestamp: '2026-10-19T10:00:05.000Z',
      }

      res = applyAction(state, rejectAction)
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify turn was NOT consumed and turn state unchanged
      expect(state.currentTurn?.cardUsedThisTurn).toBe(false)

      // Verify audit history recorded the rejection with reason
      const cancelEvents = state.eventHistory.filter((e) => e.type === GameEventType.CardEffectCancelled)
      expect(cancelEvents.length).toBeGreaterThan(0)
      const lastCancel = cancelEvents[cancelEvents.length - 1]!
      expect(lastCancel.payload['reason']).toMatch(/timing window elapsed/)
    })

    it('confirming a proposed card play validates, executes effect, sets cardUsedThisTurn, and logs event', () => {
      let state = setupGame()

      // Start turn
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Organiser explicitly confirms playing physical Skip One
      const playAction: PlayCardAction = {
        type: ActionType.PlayCard,
        cardType: CardType.SkipOne,
        sourceTeamId: state.teams[0]!.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      }

      res = applyAction(state, playAction)
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // 1. Turn marked as having used a card
      expect(state.currentTurn?.cardUsedThisTurn).toBe(true)

      // 2. Turn is completed safely without elimination
      expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
      expect(state.teams[0]!.status).toBe(TeamStatus.Active)
      for (const m of state.teams[0]!.members) {
        expect(m.status).toBe(MemberStatus.Active)
      }

      // 3. Event logged
      const cardPlayedEvent = state.eventHistory.find((e) => e.type === GameEventType.CardPlayed)
      expect(cardPlayedEvent).toBeDefined()
      expect(cardPlayedEvent?.payload['cardType']).toBe(CardType.SkipOne)
    })
  })
})
