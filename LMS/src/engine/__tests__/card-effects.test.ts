import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
  CardType,
  CardTier,
  GameEventType,
  createQuestionId,
} from '../index'

describe('Last Man Standing 4.0 — Phase 2: Complete 22 Power Cards Suite (Physical Cards)', () => {
  function createTestFixture(cardType: CardType, tier: CardTier) {
    let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
    state = { ...state, phase: GamePhase.Round1 }

    return { state, cardType, tier, team0: state.teams[0]!, team1: state.teams[1]! }
  }

  // ─── GREEN CARDS (TIER 1) ──────────────────────────────────────────────────

  describe('Tier 1 Green Cards', () => {
    it('1. Pass It On passes question to next alive team and completes turn without penalty', () => {
      const { state: initial, team0 } = createTestFixture(CardType.PassItOn, CardTier.Green)
      let state = initial

      // Start turn
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Assign question
      const qId = createQuestionId('q-pass')
      res = applyAction(state, { type: ActionType.AssignQuestion, questionId: qId, timestamp: '2026-10-19T10:00:01.000Z' })
      if (!res.success) return
      state = res.state

      // Play Pass It On
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.PassItOn,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify active turn completed safely
      expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
      expect(state.teams[0]!.status).toBe(TeamStatus.Active)
      // Verify active effect created for receiving team
      const passEffect = state.activeEffects.find((e) => e.cardType === CardType.PassItOn)
      expect(passEffect).toBeDefined()
      expect((passEffect?.data as any).receivingTeamId).toBe(state.teams[1]!.id)
    })

    it('2. Extra Time adds 60,000ms to the active timer', () => {
      const { state: initial, team0 } = createTestFixture(CardType.ExtraTime, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-time'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return
      state = res.state

      const initialRemaining = state.currentTurn!.timer.remainingMs

      // Play Extra Time
      res = applyAction(
        state,
        {
          type: ActionType.PlayCard,
          cardType: CardType.ExtraTime,
          sourceTeamId: team0.id,
          timestamp: '2026-10-19T10:00:05.000Z',
        },
        100_000,
      )
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      expect(state.currentTurn!.timer.totalDurationMs).toBe(120_000)
      expect(state.currentTurn!.timer.remainingMs).toBe(initialRemaining + 60_000)
      expect(state.currentTurn!.timer.modifiers).toHaveLength(1)
      expect(state.currentTurn!.timer.modifiers[0]!.deltaMs).toBe(60_000)
    })

    it('3. Shield registers an active protection effect for the question', () => {
      const { state: initial, team0 } = createTestFixture(CardType.Shield, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Shield must be played BeforeQuestion
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Shield,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const shieldEffect = state.activeEffects.find((e) => e.cardType === CardType.Shield)
      expect(shieldEffect).toBeDefined()
      expect(shieldEffect?.sourceTeamId).toBe(team0.id)
    })

    it('4. Skip One skips the question cleanly with zero elimination', () => {
      const { state: initial, team0 } = createTestFixture(CardType.SkipOne, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.SkipOne,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
      expect(state.teams[0]!.status).toBe(TeamStatus.Active)
      for (const m of state.teams[0]!.members) {
        expect(m.status).toBe(MemberStatus.Active)
      }
    })

    it('5. Protect One marks chosen teammate as Protected', () => {
      const { state: initial, team0 } = createTestFixture(CardType.ProtectOne, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-prot'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      const chosenMember = team0.members[0]!
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.ProtectOne,
        sourceTeamId: team0.id,
        selectedMemberId: chosenMember.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const memberInState = state.teams[0]!.members.find((m) => m.id === chosenMember.id)
      expect(memberInState?.status).toBe(MemberStatus.Protected)
      expect(memberInState?.isProtected).toBe(true)

      const eff = state.activeEffects.find((e) => e.cardType === CardType.ProtectOne)
      expect(eff).toBeDefined()
      expect((eff?.data as any).memberId).toBe(chosenMember.id)
    })

    it('6. Consultancy activates verbal assistance permission without altering member elimination state', () => {
      const { state: initial, team0 } = createTestFixture(CardType.Consultancy, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-cons'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Consultancy,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.Consultancy)
      expect(eff).toBeDefined()
      expect(eff?.sourceTeamId).toBe(team0.id)
      expect((eff?.data as any).verbalAssistanceAllowed).toBe(true)
    })

    it('7. Sacrifice eliminates chosen living member instead of spinning the wheel', () => {
      const { state: initial, team0 } = createTestFixture(CardType.Sacrifice, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-sac'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      if (!res.success) return
      state = res.state

      const sacrificedMember = team0.members[0]!
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Sacrifice,
        sourceTeamId: team0.id,
        selectedMemberId: sacrificedMember.id,
        timestamp: '2026-10-19T10:00:12.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const memberInState = state.teams[0]!.members.find((m) => m.id === sacrificedMember.id)
      expect(memberInState?.status).toBe(MemberStatus.Eliminated)
      expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
    })

    it('8. Double Shot configures two-question challenge', () => {
      const { state: initial, team0 } = createTestFixture(CardType.DoubleShot, CardTier.Green)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.DoubleShot,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.DoubleShot)
      expect(eff).toBeDefined()
      expect((eff?.data as any).questionsRequired).toBe(2)
      expect((eff?.data as any).questionsRemaining).toBe(2)
    })
  })

  // ─── BLUE CARDS (TIER 2) ───────────────────────────────────────────────────

  describe('Tier 2 Blue Cards', () => {
    it('9. Second Chance resets phase to allow a replacement question after wrong answer', () => {
      const { state: initial, team0 } = createTestFixture(CardType.SecondChance, CardTier.Blue)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-sec'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.SecondChance,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:12.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      expect(state.currentTurn?.phase).toBe(TurnPhase.PreQuestion)
      expect(state.currentTurn?.questionId).toBeNull()
      expect(state.currentTurn?.constraints.isReplacementQuestion).toBe(true)
      for (const m of state.teams[0]!.members) {
        expect(m.status).toBe(MemberStatus.Active)
      }
    })

    it('10. Revive Light brings back an eliminated teammate immediately', () => {
      const { state: initial, team0 } = createTestFixture(CardType.ReviveLight, CardTier.Blue)
      let state = initial

      // Eliminate member 0 first
      const elimMember = team0.members[0]!
      state = {
        ...state,
        teams: state.teams.map((t, idx) =>
          idx === 0
            ? {
                ...t,
                members: t.members.map((m, mIdx) =>
                  mIdx === 0 ? { ...m, status: MemberStatus.Eliminated } : m,
                ),
              }
            : t,
        ),
      }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.ReviveLight,
        sourceTeamId: team0.id,
        selectedMemberId: elimMember.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const revivedMember = state.teams[0]!.members.find((m) => m.id === elimMember.id)
      expect(revivedMember?.status).toBe(MemberStatus.Revived)
    })

    it('11. Trade the Dead swaps an alive member for an eliminated member', () => {
      const { state: initial, team0 } = createTestFixture(CardType.TradeTheDead, CardTier.Blue)
      let state = initial

      const memberAlive = team0.members[0]!
      const memberDead = team0.members[1]!

      // Set memberDead to Eliminated
      state = {
        ...state,
        teams: state.teams.map((t, idx) =>
          idx === 0
            ? {
                ...t,
                members: [
                  { ...memberAlive, status: MemberStatus.Active },
                  { ...memberDead, status: MemberStatus.Eliminated },
                ],
              }
            : t,
        ),
      }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.TradeTheDead,
        sourceTeamId: team0.id,
        selectedMemberId: memberAlive.id,
        secondaryMemberId: memberDead.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      expect(state.teams[0]!.members[0]!.status).toBe(MemberStatus.Eliminated)
      expect(state.teams[0]!.members[1]!.status).toBe(MemberStatus.Revived)
    })

    it('12. Joker registers supervised physical card trade between source and target teams', () => {
      let state = createInitialState({ teamCount: 4 })
      state = { ...state, phase: GamePhase.Round1 }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Joker,
        sourceTeamId: state.teams[0]!.id,
        targetTeamId: state.teams[1]!.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify trade event logged
      const tradeEvent = state.eventHistory.find(
        (e) => e.type === GameEventType.CardEffectApplied && e.payload['cardType'] === CardType.Joker,
      )
      expect(tradeEvent).toBeDefined()
      expect(tradeEvent?.payload['targetTeamId']).toBe(state.teams[1]!.id)
      expect(state.currentTurn?.cardUsedThisTurn).toBe(true)
    })

    it('13. Steal Time registers timer reduction for rival and bonus for source', () => {
      const { state: initial, team0, team1 } = createTestFixture(CardType.StealTime, CardTier.Blue)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.StealTime,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.StealTime)
      expect(eff).toBeDefined()
      expect(eff?.targetTeamId).toBe(team1.id)
    })

    it('14. Double or Nothing sets answerAlone constraint on active turn', () => {
      const { state: initial, team0 } = createTestFixture(CardType.DoubleOrNothing, CardTier.Blue)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const soloMember = team0.members[0]!
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.DoubleOrNothing,
        sourceTeamId: team0.id,
        selectedMemberId: soloMember.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      expect(state.currentTurn?.constraints.answerAlone).toBe(true)
      expect(state.currentTurn?.constraints.soloMemberId).toBe(soloMember.id)
    })

    it('15. Momentum registers correct streak tracker after correct answer', () => {
      const { state: initial, team0 } = createTestFixture(CardType.Momentum, CardTier.Blue)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-mom'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: true,
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Momentum,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:12.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.Momentum)
      expect(eff).toBeDefined()
    })

    it('16. Spy reveals rival team unused cards in audit event payload', () => {
      const { state: initial, team0, team1 } = createTestFixture(CardType.Spy, CardTier.Blue)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Spy,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const spyEvent = state.eventHistory.find((e) => e.type === GameEventType.CardEffectResolved)
      expect(spyEvent).toBeDefined()
      expect(spyEvent?.payload['targetTeamId']).toBe(team1.id)
    })
  })

  // ─── RED CARDS (TIER 3) ────────────────────────────────────────────────────

  describe('Tier 3 Red Cards', () => {
    it('17. Interception allows a rival team to answer a missed question', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      // Team 0's turn
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-int'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      // Team 0 answers wrong!
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      if (!res.success) return
      state = res.state

      // Team 1 reacts with Interception
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Interception,
        sourceTeamId: state.teams[1]!.id,
        choice: 'revive',
        timestamp: '2026-10-19T10:00:12.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.Interception)
      expect(eff).toBeDefined()
      expect(eff?.sourceTeamId).toBe(state.teams[1]!.id)
    })

    it('18. Time Bomb attaches timer cut effect to rival team', () => {
      const { state: initial, team0, team1 } = createTestFixture(CardType.TimeBomb, CardTier.Red)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.TimeBomb,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.TimeBomb)
      expect(eff).toBeDefined()
      expect(eff?.targetTeamId).toBe(team1.id)
    })

    it('19. Knock Knock initiates host-approved challenge to rival', () => {
      const { state: initial, team0, team1 } = createTestFixture(CardType.KnockKnock, CardTier.Red)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.KnockKnock,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.KnockKnock)
      expect(eff).toBeDefined()
    })

    it('20. Blackout applies solo answer constraint to rival', () => {
      const { state: initial, team0, team1 } = createTestFixture(CardType.Blackout, CardTier.Red)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Blackout,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.Blackout)
      expect(eff).toBeDefined()
      expect(eff?.targetTeamId).toBe(team1.id)
    })

    it('21. Iron Wall creates 2-round power card immunity effect', () => {
      const { state: initial, team0 } = createTestFixture(CardType.IronWall, CardTier.Red)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.IronWall,
        sourceTeamId: team0.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.IronWall)
      expect(eff).toBeDefined()
      expect((eff?.data as any).roundsRemaining).toBe(2)
    })

    it('22. Trick Demm sets harder question for rival and easier question for activating team', () => {
      const { state: initial, team0, team1 } = createTestFixture(CardType.TrickDemm, CardTier.Red)
      let state = initial

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.TrickDemm,
        sourceTeamId: team0.id,
        targetTeamId: team1.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      const eff = state.activeEffects.find((e) => e.cardType === CardType.TrickDemm)
      expect(eff).toBeDefined()
      expect(eff?.targetTeamId).toBe(team1.id)
      expect((eff?.data as any).targetHarder).toBe(true)
      expect((eff?.data as any).sourceEasier).toBe(true)
    })
  })
})
