import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  validateAction,
  checkQualification,
  getSurvivingMemberCount,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
  TimerStatus,
  GameEventType,
  createQuestionId,
  createMemberId,
  type EliminateMemberAction,
  type ConfirmQualificationAction,
} from '../index'

describe('Last Man Standing 4.0 — Manual Organiser Control Policy Suite', () => {
  describe('Rule 1: Never automatically eliminate, revive, protect, or select a participant', () => {
    it('does not eliminate or change member status on turn start, question assign, timer start, or timer expiry', () => {
      let state = createInitialState({ teamCount: 4, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      // Initial active count
      const initialActiveCount = state.teams.reduce(
        (acc, t) => acc + t.members.filter((m) => m.status === MemberStatus.Active).length,
        0
      )
      expect(initialActiveCount).toBe(8)

      // 1. Start turn
      let res = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // 2. Assign question
      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-1'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // 3. Start timer
      res = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // 4. Timer expires
      res = applyAction(state, {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:01:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify every member across every team is STILL Active
      const currentActiveCount = state.teams.reduce(
        (acc, t) => acc + t.members.filter((m) => m.status === MemberStatus.Active).length,
        0
      )
      expect(currentActiveCount).toBe(initialActiveCount)
      for (const team of state.teams) {
        expect(getSurvivingMemberCount(team)).toBe(2)
        expect(team.status).toBe(TeamStatus.Active)
        for (const member of team.members) {
          expect(member.status).toBe(MemberStatus.Active)
        }
      }
    })

    it('requires explicit EliminateMemberAction, ReviveMemberAction, and ProtectMemberAction', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      const targetMemberId = state.teams[0]!.members[0]!.id

      // Explicit elimination
      const elimRes = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: targetMemberId,
        reason: 'Wheel spin selected by organiser',
        timestamp: '2026-10-19T10:05:00.000Z',
      })
      expect(elimRes.success).toBe(true)
      if (!elimRes.success) return
      state = elimRes.state

      expect(state.teams[0]!.members[0]!.status).toBe(MemberStatus.Eliminated)
      expect(getSurvivingMemberCount(state.teams[0]!)).toBe(1)

      // Explicit revival
      const revRes = applyAction(state, {
        type: ActionType.ReviveMember,
        memberId: targetMemberId,
        reason: 'Organiser applied revival card',
        timestamp: '2026-10-19T10:06:00.000Z',
      })
      expect(revRes.success).toBe(true)
      if (!revRes.success) return
      state = revRes.state

      expect(state.teams[0]!.members[0]!.status).toBe(MemberStatus.Revived)
      expect(getSurvivingMemberCount(state.teams[0]!)).toBe(2)

      // Explicit protection
      const protRes = applyAction(state, {
        type: ActionType.ProtectMember,
        memberId: targetMemberId,
        reason: 'Organiser confirmed shield card',
        timestamp: '2026-10-19T10:07:00.000Z',
      })
      expect(protRes.success).toBe(true)
      if (!protRes.success) return
      state = protRes.state

      expect(state.teams[0]!.members[0]!.status).toBe(MemberStatus.Protected)
    })
  })

  describe('Rule 2: Never automatically judge an answer or treat a timeout as a wrong answer', () => {
    it('transitions to TimerExpired phase on timeout and waits for organiser adjudication', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      // Setup turn and timer
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-judge'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      res = applyAction(res.state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return

      // Expire timer
      const timeoutRes = applyAction(res.state, {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:01:02.000Z',
      })
      expect(timeoutRes.success).toBe(true)
      if (!timeoutRes.success) return
      state = timeoutRes.state

      // 1. Turn phase is TimerExpired, NOT AnswerWrong or AnswerCorrect
      expect(state.currentTurn?.phase).toBe(TurnPhase.TimerExpired)
      // 2. Timer is marked Expired
      expect(state.currentTurn?.timer.status).toBe(TimerStatus.Expired)
      // 3. No answer judgment exists yet
      expect(state.currentTurn?.answerJudgment).toBeNull()

      // Organiser may judge it as Correct (e.g. host allows answer uttered just at the buzzer)
      const judgeCorrectRes = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: true,
        timestamp: '2026-10-19T10:01:10.000Z',
      })
      expect(judgeCorrectRes.success).toBe(true)
      if (!judgeCorrectRes.success) return
      expect(judgeCorrectRes.state.currentTurn?.phase).toBe(TurnPhase.AnswerCorrect)
      expect(judgeCorrectRes.state.currentTurn?.answerJudgment).toBe(true)

      // OR organiser may judge it as Wrong
      const judgeWrongRes = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:01:10.000Z',
      })
      expect(judgeWrongRes.success).toBe(true)
      if (!judgeWrongRes.success) return
      expect(judgeWrongRes.state.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)
      expect(judgeWrongRes.state.currentTurn?.answerJudgment).toBe(false)
    })
  })

  describe('Rule 4: Never automatically advance rounds or qualify teams without organiser confirmation', () => {
    it('calculates qualification status but retains Round1 phase until explicit ConfirmQualificationAction', () => {
      // 6 teams, target 5. Eliminating Team 0 drops alive count to 5.
      let state = createInitialState({ teamCount: 6, membersPerTeam: 1, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      const team0MemberId = state.teams[0]!.members[0]!.id

      // Member elimination drops alive teams to 5
      const elimRes = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: team0MemberId,
        reason: 'Eliminated',
        timestamp: '2026-10-19T10:10:00.000Z',
      })
      expect(elimRes.success).toBe(true)
      if (!elimRes.success) return
      state = elimRes.state

      // Team 0 is eliminated, 5 teams remain alive
      expect(state.teams[0]!.status).toBe(TeamStatus.Eliminated)
      const aliveTeams = state.teams.filter((t) => t.status === TeamStatus.Active)
      expect(aliveTeams).toHaveLength(5)

      // Engine status calculation detects qualification is eligible
      const qualCheck = checkQualification(state)
      expect(qualCheck.qualifies).toBe(true)
      expect(qualCheck.qualifyingTeams).toHaveLength(5)

      // BUT state is STILL in Round1! Teams are NOT automatically marked Qualified!
      expect(state.phase).toBe(GamePhase.Round1)
      for (const t of aliveTeams) {
        expect(t.status).toBe(TeamStatus.Active)
      }

      // An explicit ConfirmQualificationAction is mandatory to apply it
      const confirmAction: ConfirmQualificationAction = {
        type: ActionType.ConfirmQualification,
        timestamp: '2026-10-19T10:10:30.000Z',
      }
      const confirmRes = applyAction(state, confirmAction)
      expect(confirmRes.success).toBe(true)
      if (!confirmRes.success) return
      state = confirmRes.state

      // Now phase advances to Intermission and surviving teams are Qualified
      expect(state.phase).toBe(GamePhase.Intermission)
      const qualifiedTeams = state.teams.filter((t) => t.status === TeamStatus.Qualified)
      expect(qualifiedTeams).toHaveLength(5)
    })

    it('rejects ConfirmQualificationAction if qualification criteria are not met', () => {
      // 6 teams, target 5. All 6 are currently alive.
      let state = createInitialState({ teamCount: 6, membersPerTeam: 1, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      const confirmAction: ConfirmQualificationAction = {
        type: ActionType.ConfirmQualification,
        timestamp: '2026-10-19T10:10:00.000Z',
      }

      const val = validateAction(state, confirmAction)
      expect(val.valid).toBe(false)
      expect(val.errors[0]).toMatch(/Cannot confirm qualification/)

      const res = applyAction(state, confirmAction)
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors[0]).toMatch(/Cannot confirm qualification/)
      // State remains in Round1 untouched
      expect(state.phase).toBe(GamePhase.Round1)
    })
  })

  describe('Rule 5 & 10: Validation, transactional immutability, and rejection of invalid actions', () => {
    it('rejects invalid actions with clear errors and leaves state and eventHistory completely untouched', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
      state = { ...state, phase: GamePhase.Round1 }

      const initialHistoryLength = state.eventHistory.length
      const nonExistentMemberId = createMemberId('member-ghost-999')

      const invalidAction: EliminateMemberAction = {
        type: ActionType.EliminateMember,
        memberId: nonExistentMemberId,
        timestamp: '2026-10-19T10:15:00.000Z',
      }

      // Validate
      const val = validateAction(state, invalidAction)
      expect(val.valid).toBe(false)
      expect(val.errors.length).toBeGreaterThan(0)
      expect(val.errors[0]).toMatch(/does not exist/)

      // Apply
      const res = applyAction(state, invalidAction)
      expect(res.success).toBe(false)
      if (res.success) return
      expect(res.errors).toEqual(val.errors)
      // Transactional immutability check
      expect(res.state).toBe(state)
      expect(res.state.eventHistory.length).toBe(initialHistoryLength)
    })
  })

  describe('Rule 8: Audit Trail and Event History', () => {
    it('records all consequential actions in audit history with full details', () => {
      let state = createInitialState({ teamCount: 6, membersPerTeam: 1, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      // Start turn
      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:20:00.000Z' })
      if (!res.success) return
      // Assign question
      res = applyAction(res.state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-audit'),
        timestamp: '2026-10-19T10:20:01.000Z',
      })
      if (!res.success) return
      // Start timer
      res = applyAction(res.state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:20:02.000Z',
      })
      if (!res.success) return
      // Expire timer
      res = applyAction(res.state, {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:21:02.000Z',
      })
      if (!res.success) return
      // Judge answer
      res = applyAction(res.state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:21:10.000Z',
      })
      if (!res.success) return
      // Eliminate member
      const mId = res.state.teams[0]!.members[0]!.id
      res = applyAction(res.state, {
        type: ActionType.EliminateMember,
        memberId: mId,
        reason: 'Failed question after timeout',
        timestamp: '2026-10-19T10:21:20.000Z',
      })
      if (!res.success) return
      // Confirm qualification
      res = applyAction(res.state, {
        type: ActionType.ConfirmQualification,
        timestamp: '2026-10-19T10:21:30.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify audit history completeness
      const recordedTypes = state.eventHistory.map((e) => e.type)
      expect(recordedTypes).toContain(GameEventType.TurnStarted)
      expect(recordedTypes).toContain(GameEventType.QuestionAssigned)
      expect(recordedTypes).toContain(GameEventType.TimerStarted)
      expect(recordedTypes).toContain(GameEventType.TimerExpired)
      expect(recordedTypes).toContain(GameEventType.MemberEliminated)
      expect(recordedTypes).toContain(GameEventType.TurnCompleted)
      expect(recordedTypes).toContain(GameEventType.TeamQualified)

      // Check TeamQualified events: exactly 5 teams qualified
      const qualEvents = state.eventHistory.filter((e) => e.type === GameEventType.TeamQualified)
      expect(qualEvents).toHaveLength(5)
      for (const qe of qualEvents) {
        expect(qe.payload['teamId']).toBeDefined()
        expect(qe.payload['remainingTeamsCount']).toBe(5)
      }
    })
  })
})
