import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  proposeCardPlay,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  CardType,
  createQuestionId,
  EffectStatus,
  type RejectCardPlayAction,
} from '../index'

describe('Last Man Standing 4.0 — Phase 2 Independent Audit Suite', () => {
  function setupGame(teamCount = 4) {
    let state = createInitialState({ teamCount, membersPerTeam: 2 })
    state = { ...state, phase: GamePhase.Round1 }
    return state
  }

  // ─── 1. TIMING ACCURACY ─────────────────────────────────────────────────────

  describe('1. Timing Accuracy & Activation Windows', () => {
    it('Second Chance CANNOT be activated in BeforeQuestion, ONLY in AfterWrongAnswer', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // 1. Attempt to play Second Chance in PreQuestion (BeforeQuestion)
      const prePreview = proposeCardPlay(state, {
        cardType: CardType.SecondChance,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(prePreview.valid).toBe(false)
      expect(prePreview.errors[0]).toMatch(/cannot be played in the current window/i)
      expect(prePreview.errors[0]).toMatch(/right after your team gives a wrong answer/i)

      // 2. Transition through question assignment and wrong answer
      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q1'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      if (!res.success) return
      state = res.state

      // 3. Now in AnswerWrong (AfterWrongAnswer), Second Chance is valid
      const postPreview = proposeCardPlay(state, {
        cardType: CardType.SecondChance,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(postPreview.valid).toBe(true)
      expect(postPreview.errors).toHaveLength(0)
    })

    it('Shield CANNOT be activated during question or after wrong answer', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-shield'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      // Phase is QuestionActive — Shield cannot be played after question is read
      const preview = proposeCardPlay(state, {
        cardType: CardType.Shield,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/cannot be played in the current window/i)
      expect(preview.errors[0]).toMatch(/before the question is read/i)
    })

    it('Consultancy CANNOT be activated in PreQuestion, only after question is read', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // In PreQuestion, Consultancy is rejected
      const prePreview = proposeCardPlay(state, {
        cardType: CardType.Consultancy,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(prePreview.valid).toBe(false)
      expect(prePreview.errors[0]).toMatch(/cannot be played in the current window/i)

      // Assign question — phase becomes QuestionActive
      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-cons'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      const duringPreview = proposeCardPlay(state, {
        cardType: CardType.Consultancy,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(duringPreview.valid).toBe(true)
    })

    it('Double Shot CANNOT be activated during QuestionActive or AfterWrongAnswer', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-ds'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      // Cannot be played once question is read
      const preview = proposeCardPlay(state, {
        cardType: CardType.DoubleShot,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/before the question is read/i)
    })
  })

  // ─── 2. ONE CARD PER TEAM PER QUESTION ──────────────────────────────────────

  describe('2. One Card Per Team Per Question Policy', () => {
    it('prevents a team from playing a second card on the same question', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Play Skip One
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.SkipOne,
        sourceTeamId: state.teams[0]!.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Attempt to play a second card on the same question
      const secondProposal = proposeCardPlay(state, {
        cardType: CardType.Shield,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(secondProposal.valid).toBe(false)
      expect(secondProposal.errors[0]).toMatch(/already played a power card on this question/i)
    })

    it('a rejected proposal DOES NOT consume the team card opportunity', () => {
      let state = setupGame()
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Organiser rejects initial proposal
      const rejectAction: RejectCardPlayAction = {
        type: ActionType.RejectCardPlay,
        cardType: CardType.Shield,
        sourceTeamId: state.teams[0]!.id,
        reason: 'Host declined card request',
        timestamp: '2026-10-19T10:00:01.000Z',
      }
      res = applyAction(state, rejectAction)
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Turn cardUsedThisTurn remains false
      expect(state.currentTurn?.cardUsedThisTurn).toBe(false)

      // Proposing Skip One is still completely valid!
      const nextProposal = proposeCardPlay(state, {
        cardType: CardType.SkipOne,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(nextProposal.valid).toBe(true)

      // Executing confirmed Skip One succeeds
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.SkipOne,
        sourceTeamId: state.teams[0]!.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      expect(res.state.currentTurn?.cardUsedThisTurn).toBe(true)
    })

    it('prevents a rival team from playing more than one card on the same question', () => {
      let state = setupGame()
      // Team 0's turn
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-rival'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      if (!res.success) return
      state = res.state

      // Team 1 reacts with Interception
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.Interception,
        sourceTeamId: state.teams[1]!.id,
        choice: 'revive',
        timestamp: '2026-10-19T10:00:06.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Team 1 attempts to play another card on this same turn/question
      const secondProposal = proposeCardPlay(state, {
        cardType: CardType.Interception,
        sourceTeamId: state.teams[1]!.id,
      })
      expect(secondProposal.valid).toBe(false)
      expect(secondProposal.errors[0]).toMatch(/already played a power card on this question/i)
    })
  })

  // ─── 3. IRON WALL DURATION & IMMUNITY ───────────────────────────────────────

  describe('3. Iron Wall Duration and Comprehensive Immunity', () => {
    it('Iron Wall protects for exactly 2 rounds and expires when turn returns after 2 rounds', () => {
      let state = setupGame(3) // 3 teams: Team 0, Team 1, Team 2

      // Turn 1: Team 0 plays Iron Wall
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.PlayCard,
        cardType: CardType.IronWall,
        sourceTeamId: state.teams[0]!.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      res = applyAction(res.state, { type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:00:02.000Z' })
      if (!res.success) return
      state = res.state

      let eff = state.activeEffects.find((e) => e.cardType === CardType.IronWall)
      expect(eff).toBeDefined()
      expect(eff?.status).toBe(EffectStatus.InProgress)
      expect((eff?.data as any).roundsRemaining).toBe(2)

      // Turn 2: Team 1
      res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:01:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, { type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:01:05.000Z' })
      if (!res.success) return
      state = res.state

      // Turn 3: Team 2
      res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:02:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, { type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:02:05.000Z' })
      if (!res.success) return
      state = res.state

      // Turn 4: Turn returns to Team 0! Round 1 is complete.
      res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:03:00.000Z' })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      eff = state.activeEffects.find((e) => e.cardType === CardType.IronWall)
      expect((eff?.data as any).roundsRemaining).toBe(1)
      expect(eff?.status).toBe(EffectStatus.InProgress)

      // Complete Team 0 turn
      res = applyAction(state, { type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:03:05.000Z' })
      if (!res.success) return
      state = res.state

      // Turn 5: Team 1
      res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:04:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, { type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:04:05.000Z' })
      if (!res.success) return
      state = res.state

      // Turn 6: Team 2
      res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:05:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, { type: ActionType.CompleteTurn, timestamp: '2026-10-19T10:05:05.000Z' })
      if (!res.success) return
      state = res.state

      // Turn 7: Turn returns to Team 0 after Round 2!
      res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:06:00.000Z' })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      eff = state.activeEffects.find((e) => e.cardType === CardType.IronWall)
      expect((eff?.data as any).roundsRemaining).toBe(0)
      expect(eff?.status).toBe(EffectStatus.Expired)
    })

    it('Iron Wall protects from targeted rival cards', () => {
      let state = setupGame(3)
      // Attach active Iron Wall to Team 1
      state = {
        ...state,
        activeEffects: [
          {
            id: 'eff-iw' as any,
            cardType: CardType.IronWall,
            cardInstanceId: 'c-iw' as any,
            sourceTeamId: state.teams[1]!.id,
            targetTeamId: null,
            createdAtTurn: 1,
            expiresAtTurn: null,
            status: EffectStatus.InProgress,
            data: { kind: 'iron_wall', roundsRemaining: 2 },
          },
        ],
      }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Team 0 attempts Time Bomb targeting Team 1
      const timeBombProposal = proposeCardPlay(state, {
        cardType: CardType.TimeBomb,
        sourceTeamId: state.teams[0]!.id,
        targetTeamId: state.teams[1]!.id,
      })
      expect(timeBombProposal.valid).toBe(false)
      expect(timeBombProposal.errors[0]).toMatch(/immune to rival power card effects due to active Iron Wall/i)

      // Team 0 attempts Blackout targeting Team 1
      const blackoutProposal = proposeCardPlay(state, {
        cardType: CardType.Blackout,
        sourceTeamId: state.teams[0]!.id,
        targetTeamId: state.teams[1]!.id,
      })
      expect(blackoutProposal.valid).toBe(false)
      expect(blackoutProposal.errors[0]).toMatch(/immune to rival power card effects due to active Iron Wall/i)
    })

    it('Iron Wall causes Pass It On to skip immune team and pass to next non-immune team', () => {
      let state = setupGame(4)
      // Give Team 1 active Iron Wall
      state = {
        ...state,
        activeEffects: [
          {
            id: 'eff-iw' as any,
            cardType: CardType.IronWall,
            cardInstanceId: 'c-iw' as any,
            sourceTeamId: state.teams[1]!.id,
            targetTeamId: null,
            createdAtTurn: 1,
            expiresAtTurn: null,
            status: EffectStatus.InProgress,
            data: { kind: 'iron_wall', roundsRemaining: 2 },
          },
        ],
      }

      // Start turn for Team 0
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-pass-skip'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      // Team 0 plays Pass It On
      res = applyAction(state, {
        type: ActionType.PlayCard,
        cardType: CardType.PassItOn,
        sourceTeamId: state.teams[0]!.id,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify Pass It On passed to Team 2, skipping Team 1!
      const passEffect = state.activeEffects.find((e) => e.cardType === CardType.PassItOn)
      expect(passEffect).toBeDefined()
      expect((passEffect?.data as any).receivingTeamId).toBe(state.teams[2]!.id)
    })

    it('Iron Wall DOES NOT prevent normal member elimination', () => {
      let state = setupGame(2)
      // Team 0 has active Iron Wall
      state = {
        ...state,
        activeEffects: [
          {
            id: 'eff-iw' as any,
            cardType: CardType.IronWall,
            cardInstanceId: 'c-iw' as any,
            sourceTeamId: state.teams[0]!.id,
            targetTeamId: null,
            createdAtTurn: 1,
            expiresAtTurn: null,
            status: EffectStatus.InProgress,
            data: { kind: 'iron_wall', roundsRemaining: 2 },
          },
        ],
      }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-iw-elim'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      if (!res.success) return
      state = res.state

      // Normal wheel elimination proceeds
      const memberToElim = state.teams[0]!.members[0]!
      res = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: memberToElim.id,
        reason: 'Wheel spin elimination',
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      expect(res.success).toBe(true)
      expect(res.state.teams[0]!.members[0]!.status).toBe(MemberStatus.Eliminated)
    })
  })

  // ─── 4. CARD EFFECT CORRECTNESS ────────────────────────────────────────────

  describe('4. Card Effect Specific Guarantees', () => {
    it('Shield prevents member elimination while active on that question', () => {
      let state = setupGame(2)
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return

      // Play Shield BeforeQuestion
      res = applyAction(res.state, {
        type: ActionType.PlayCard,
        cardType: CardType.Shield,
        sourceTeamId: state.teams[0]!.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return

      // Assign question and judge wrong
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-shielded'),
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:05.000Z',
      })
      if (!res.success) return
      state = res.state

      // Organiser attempts to eliminate a member: BLOCKED by active Shield
      const member = state.teams[0]!.members[0]!
      res = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: member.id,
        reason: 'Attempted elimination despite shield',
        timestamp: '2026-10-19T10:00:10.000Z',
      })
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors[0]).toMatch(/protected by an active Shield card/i)
      expect(res.state.teams[0]!.members[0]!.status).toBe(MemberStatus.Active)
    })
  })

  // ─── 5. GAME-STATE SAFETY ───────────────────────────────────────────────────

  describe('5. Game-State Safety & Edge Cases', () => {
    it('cannot target a qualified team with offensive power cards', () => {
      let state = setupGame(3)
      // Mark Team 1 as Qualified
      state = {
        ...state,
        teams: state.teams.map((t, idx) => (idx === 1 ? { ...t, status: TeamStatus.Qualified } : t)),
      }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const preview = proposeCardPlay(state, {
        cardType: CardType.TimeBomb,
        sourceTeamId: state.teams[0]!.id,
        targetTeamId: state.teams[1]!.id,
      })
      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/has already qualified and cannot be targeted/i)
    })

    it('cannot target an eliminated team with power cards', () => {
      let state = setupGame(3)
      // Mark Team 1 as Eliminated
      state = {
        ...state,
        teams: state.teams.map((t, idx) => (idx === 1 ? { ...t, status: TeamStatus.Eliminated } : t)),
      }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      const preview = proposeCardPlay(state, {
        cardType: CardType.Blackout,
        sourceTeamId: state.teams[0]!.id,
        targetTeamId: state.teams[1]!.id,
      })
      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/already eliminated/i)
    })

    it('cannot select a member from another team for member-specific cards', () => {
      let state = setupGame(2)
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      // Team 0 attempts to select a member of Team 1 for Double or Nothing
      const rivalMember = state.teams[1]!.members[0]!
      const preview = proposeCardPlay(state, {
        cardType: CardType.DoubleOrNothing,
        sourceTeamId: state.teams[0]!.id,
        selectedMemberId: rivalMember.id,
      })
      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/does not belong to team/i)
    })

    it('cannot play power cards outside Round 1', () => {
      let state = createInitialState({ teamCount: 4 })
      // State is in Setup phase
      expect(state.phase).toBe(GamePhase.Setup)

      const preview = proposeCardPlay(state, {
        cardType: CardType.Shield,
        sourceTeamId: state.teams[0]!.id,
      })
      expect(preview.valid).toBe(false)
      expect(preview.errors[0]).toMatch(/Power cards can only be played in Round 1/i)
    })
  })
})
