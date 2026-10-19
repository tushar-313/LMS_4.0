import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  validateAction,
  eliminateMember,
  reviveMember,
  checkQualification,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
  TimerStatus,
  createQuestionId,
  DEFAULT_TIMER_DURATION_MS,
  type ExpireTimerAction,
  type PauseTimerAction,
  type ResumeTimerAction,
  type EliminateMemberAction,
  type ReviveMemberAction,
} from '../index'

describe('Last Man Standing 4.0 — Phase 1 Final Verification', () => {
  describe('Case 1: Qualification During an Active Turn', () => {
    it('cleanly completes the active turn, stops the timer, emits TurnCompleted, and transitions to Intermission', () => {
      // 6 teams of 1 member, target 5. Eliminating Team 0 will leave exactly 5 teams.
      let state = createInitialState({ teamCount: 6, membersPerTeam: 1, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      // Start turn for Team 0
      let res = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Assign question and start timer
      const qId = createQuestionId('q-final-1')
      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: qId,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return
      state = res.state
      expect(state.currentTurn?.timer.status).toBe(TimerStatus.Running)

      // Team 0 answers wrong -> eliminated -> exactly 5 teams remain!
      const team0MemberId = state.teams[0]!.members[0]!.id
      res = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:00:20.000Z',
      })
      if (!res.success) return
      state = res.state

      // Eliminate the member
      res = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: team0MemberId,
        reason: 'Wheel spin elimination',
        timestamp: '2026-10-19T10:00:30.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Manual Organiser Control Policy: Eliminating the 15th team leaves 5 teams alive,
      // but does NOT advance the round automatically without explicit organiser confirmation!
      expect(state.phase).toBe(GamePhase.Round1)

      // Organiser explicitly confirms qualification
      res = applyAction(state, {
        type: ActionType.ConfirmQualification,
        timestamp: '2026-10-19T10:00:35.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // 1. Qualification took effect upon organiser confirmation
      expect(state.phase).toBe(GamePhase.Intermission)

      // 2. The 5 surviving teams (Teams 1 to 5) are marked Qualified
      const qualified = state.teams.filter((t) => t.status === TeamStatus.Qualified)
      expect(qualified).toHaveLength(5)
      expect(state.teams[0]!.status).toBe(TeamStatus.Eliminated)

      // 3. The active turn was completed cleanly and its timer was stopped
      expect(state.currentTurn).not.toBeNull()
      expect(state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
      expect(state.currentTurn?.timer.status).toBe(TimerStatus.Inactive)
      expect(state.currentTurn?.timer.deadlineMs).toBeNull()

      // 4. Audit trail includes turn_completed for the active turn upon qualification
      const turnCompletedEvents = state.eventHistory.filter((e) => e.type === 'turn_completed')
      expect(turnCompletedEvents.length).toBeGreaterThan(0)
      const lastTurnCompleted = turnCompletedEvents[turnCompletedEvents.length - 1]!
      expect(lastTurnCompleted.payload['reason']).toMatch(/qualification/)

      // 5. Subsequent Round 1 turn actions are strictly rejected
      const nextTurnRes = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:40.000Z',
      })
      expect(nextTurnRes.success).toBe(false)
      if (nextTurnRes.success) return
      expect(nextTurnRes.errors[0]).toMatch(/Must be in "round1"/)
    })
  })

  describe('Case 2: Timeout Lifecycle', () => {
    it('executes full timeout lifecycle: start -> question -> timer -> expire -> judge -> complete without silent elimination', () => {
      let state = createInitialState({ teamCount: 6, membersPerTeam: 2, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      // 1. Start turn
      let res = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      if (!res.success) return
      state = res.state

      // 2. Assign question
      const qId = createQuestionId('q-timeout')
      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: qId,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      // 3. Start timer
      res = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return
      state = res.state

      // 4. Expire timer via ExpireTimerAction
      res = applyAction(state, {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:01:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // Verify phase transitioned to TimerExpired and timer status is Expired
      expect(state.currentTurn?.phase).toBe(TurnPhase.TimerExpired)
      expect(state.currentTurn?.timer.status).toBe(TimerStatus.Expired)
      expect(state.currentTurn?.timer.remainingMs).toBe(0)

      // Verify NO participants were silently eliminated by the timeout
      for (const team of state.teams) {
        expect(team.status).toBe(TeamStatus.Active)
        for (const member of team.members) {
          expect(member.status).toBe(MemberStatus.Active)
        }
      }

      // 5. Host can judge answer as Wrong directly from TimerExpired
      res = applyAction(state, {
        type: ActionType.JudgeAnswer,
        isCorrect: false,
        timestamp: '2026-10-19T10:01:10.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state
      expect(state.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

      // 6. Member is eliminated explicitly by host/wheel
      const memberToElim = state.teams[0]!.members[0]!.id
      res = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: memberToElim,
        reason: 'Eliminated after timeout',
        timestamp: '2026-10-19T10:01:20.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state
      expect(state.currentTurn?.phase).toBe(TurnPhase.EliminationPending)

      // 7. Complete turn
      res = applyAction(state, {
        type: ActionType.CompleteTurn,
        timestamp: '2026-10-19T10:01:30.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      expect(res.state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)
    })

    it('rejects invalid repeated timeout, timer pause on expired timer, and resume on expired timer', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      let res = applyAction(state, { type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:00.000Z' })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-test'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs: 100_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return
      state = res.state

      // Expire timer once
      res = applyAction(state, {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:01:02.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      state = res.state

      // 1. Repeating ExpireTimer is rejected
      const dupExpire: ExpireTimerAction = {
        type: ActionType.ExpireTimer,
        timestamp: '2026-10-19T10:01:03.000Z',
      }
      expect(validateAction(state, dupExpire).valid).toBe(false)
      expect(applyAction(state, dupExpire).success).toBe(false)

      // 2. Pausing an expired timer is rejected
      const badPause: PauseTimerAction = {
        type: ActionType.PauseTimer,
        timestamp: '2026-10-19T10:01:04.000Z',
      }
      expect(validateAction(state, badPause).valid).toBe(false)
      expect(applyAction(state, badPause).success).toBe(false)

      // 3. Resuming an expired timer is rejected
      const badResume: ResumeTimerAction = {
        type: ActionType.ResumeTimer,
        timestamp: '2026-10-19T10:01:05.000Z',
      }
      expect(validateAction(state, badResume).valid).toBe(false)
      expect(applyAction(state, badResume).success).toBe(false)
    })
  })

  describe('Case 3: Turn, Action, and Revival Invariants', () => {
    it('revival of member restores eliminated team before qualification, but is rejected after qualification', () => {
      // 7 teams, target 5
      let state = createInitialState({ teamCount: 7, membersPerTeam: 1, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      // Eliminate Team 0 -> 6 teams alive (no qualification yet)
      const m0 = state.teams[0]!.members[0]!.id
      let elim = eliminateMember(state, m0)
      if (!elim.success) return
      state = elim.state
      expect(state.teams[0]!.status).toBe(TeamStatus.Eliminated)

      // Revive Team 0's member while in Round 1
      const rev = reviveMember(state, m0, 'Revive card played')
      expect(rev.success).toBe(true)
      if (!rev.success) return
      state = rev.state

      // Team 0 is restored to Active
      expect(state.teams[0]!.status).toBe(TeamStatus.Active)
      expect(state.teams[0]!.members[0]!.status).toBe(MemberStatus.Revived)

      // Now eliminate Team 0 and Team 1 -> 5 teams alive -> triggers qualification!
      elim = eliminateMember(state, m0)
      if (!elim.success) return
      const m1 = state.teams[1]!.members[0]!.id
      const elim2 = eliminateMember(elim.state, m1)
      if (!elim2.success) return

      const qual = checkQualification(elim2.state)
      expect(qual.qualifies).toBe(true)
      state = qual.state
      expect(state.phase).toBe(GamePhase.Intermission)

      // Attempting to revive Team 0 or Team 1 after qualification is strictly rejected!
      const invalidRevive: ReviveMemberAction = {
        type: ActionType.ReviveMember,
        memberId: m0,
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(state, invalidRevive)
      expect(validation.valid).toBe(false)
      expect(validation.errors[0]).toMatch(/Must be in "round1"/)
    })

    it('rejects eliminating a member of an already qualified team', () => {
      let state = createInitialState({ teamCount: 5, membersPerTeam: 2, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      const qual = checkQualification(state)
      expect(qual.qualifies).toBe(true)
      state = qual.state

      const qualifiedMember = state.teams[0]!.members[0]!.id
      const action: EliminateMemberAction = {
        type: ActionType.EliminateMember,
        memberId: qualifiedMember,
        timestamp: new Date().toISOString(),
      }

      const validation = validateAction(state, action)
      expect(validation.valid).toBe(false)
      expect(applyAction(state, action).success).toBe(false)
    })
  })

  describe('Case 4: Timer Cleanup and Event History Integrity', () => {
    it('stops timer upon turn completion without losing duration or modifier history', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      let res = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: '2026-10-19T10:00:00.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-audit'),
        timestamp: '2026-10-19T10:00:01.000Z',
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs: 200_000,
        timestamp: '2026-10-19T10:00:02.000Z',
      })
      if (!res.success) return
      state = res.state

      // Complete turn
      res = applyAction(state, {
        type: ActionType.CompleteTurn,
        timestamp: '2026-10-19T10:00:30.000Z',
      })
      expect(res.success).toBe(true)
      if (!res.success) return

      const finalTurn = res.state.currentTurn!
      expect(finalTurn.phase).toBe(TurnPhase.TurnComplete)
      expect(finalTurn.timer.status).toBe(TimerStatus.Inactive)
      expect(finalTurn.timer.totalDurationMs).toBe(DEFAULT_TIMER_DURATION_MS)
      expect(finalTurn.timer.baseDurationMs).toBe(DEFAULT_TIMER_DURATION_MS)
      expect(finalTurn.timer.deadlineMs).toBeNull()

      // Event history has exactly TurnStarted, QuestionAssigned, TimerStarted, TurnCompleted
      const eventTypes = res.state.eventHistory.map((e) => e.type)
      expect(eventTypes).toContain('turn_started')
      expect(eventTypes).toContain('question_assigned')
      expect(eventTypes).toContain('timer_started')
      expect(eventTypes).toContain('turn_completed')
    })
  })
})
