import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  applyAction,
  validateAction,
  startTurn,
  completeTurn,
  eliminateMember,
  reviveMember,
  checkQualification,
  getSurvivingMemberCount,
  isTimerExpired,
  createTimerState,
  startTimer,
  ActionType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
  TimerStatus,
  createQuestionId,
  type StartTurnAction,
  type AssignQuestionAction,
  type SubmitAnswerAction,
  type JudgeAnswerAction,
  type EliminateMemberAction,
  type CompleteTurnAction,
  type StartTimerAction,
  type PauseTimerAction,
  type ResumeTimerAction,
  type ConfirmQualificationAction,
} from '../index'

describe('Phase 1 Independent Audit — Invariants, Turn Lifecycle, Timer, & Qualification', () => {
  describe('1. State and Team Invariants', () => {
    it('ensures team survivor counts strictly match participant active statuses across mutations', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 4 })
      const team = state.teams[0]!

      expect(getSurvivingMemberCount(team)).toBe(4)
      expect(team.members.filter((m) => m.status === MemberStatus.Active)).toHaveLength(4)

      // Eliminate 2 members
      const m0 = team.members[0]!.id
      const m1 = team.members[1]!.id

      const r1 = eliminateMember(state, m0)
      if (!r1.success) return
      const r2 = eliminateMember(r1.state, m1)
      if (!r2.success) return
      state = r2.state

      const updatedTeam = state.teams[0]!
      expect(getSurvivingMemberCount(updatedTeam)).toBe(2)
      expect(updatedTeam.members.filter((m) => m.status === MemberStatus.Active)).toHaveLength(2)
      expect(updatedTeam.members.filter((m) => m.status === MemberStatus.Eliminated)).toHaveLength(2)
      expect(updatedTeam.status).toBe(TeamStatus.Active)

      // Revive 1 member
      const rev = reviveMember(state, m0)
      if (!rev.success) return
      state = rev.state

      const revivedTeam = state.teams[0]!
      expect(getSurvivingMemberCount(revivedTeam)).toBe(3)
      expect(revivedTeam.members.filter((m) => m.status === MemberStatus.Revived)).toHaveLength(1)
      expect(revivedTeam.members.filter((m) => m.status === MemberStatus.Active)).toHaveLength(2)
      expect(revivedTeam.members.filter((m) => m.status === MemberStatus.Eliminated)).toHaveLength(1)
    })

    it('rejects starting a turn for an eliminated team', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 1 })
      state = { ...state, phase: GamePhase.Round1 }

      const team0 = state.teams[0]!
      const elim = eliminateMember(state, team0.members[0]!.id)
      if (!elim.success) return
      state = elim.state

      expect(state.teams[0]!.status).toBe(TeamStatus.Eliminated)

      // Directly requesting turn for eliminated team must fail
      const action: StartTurnAction = {
        type: ActionType.StartTurn,
        teamId: team0.id,
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(state, action)
      expect(validation.valid).toBe(false)
      expect(validation.errors[0]).toMatch(/not eligible to take a turn/)

      const result = applyAction(state, action)
      expect(result.success).toBe(false)
    })

    it('guarantees invalid actions leave state and event history completely unmodified', () => {
      const state = createInitialState({ teamCount: 3 })
      const originalHistoryLength = state.eventHistory.length

      const invalidAction: StartTurnAction = {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      }
      // Invalid because state.phase is Setup
      const result = applyAction(state, invalidAction)

      expect(result.success).toBe(false)
      expect(result.state).toBe(state) // Exact object identity unchanged
      expect(result.state.eventHistory).toHaveLength(originalHistoryLength)
    })

    it('guarantees eventHistory is strictly append-only', () => {
      let state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
      const initialEventId = state.eventHistory[0]!.id

      // Action 1: Start Game
      const r1 = applyAction(state, {
        type: ActionType.StartGame,
        timestamp: new Date().toISOString(),
      })
      if (!r1.success) return
      state = r1.state
      expect(state.eventHistory).toHaveLength(2)
      expect(state.eventHistory[0]!.id).toBe(initialEventId)

      // Action 2: Start Turn
      const r2 = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })
      if (!r2.success) return
      state = r2.state
      expect(state.eventHistory).toHaveLength(3)
      expect(state.eventHistory[0]!.id).toBe(initialEventId)
    })
  })

  describe('2. Turn Lifecycle and State Machine Rigor', () => {
    it('rejects starting a new turn while an active turn is already in progress', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      // Start turn 1
      const turn1 = startTurn(state)
      expect(turn1.success).toBe(true)
      if (!turn1.success) return
      state = turn1.state
      expect(state.currentTurn?.phase).toBe(TurnPhase.PreQuestion)

      // Attempt to start turn 2 without completing turn 1
      const turn2 = startTurn(state)
      expect(turn2.success).toBe(false)
      if (turn2.success) return
      expect(turn2.error).toMatch(/is currently in progress/)

      // Validation check via game engine
      const action: StartTurnAction = {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(state, action)
      expect(validation.valid).toBe(false)
      expect(validation.errors[0]).toMatch(/is currently in progress/)
    })

    it('rejects completing a turn that is already completed', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      const turn1 = startTurn(state)
      if (!turn1.success) return
      state = turn1.state

      // Complete turn once
      const comp1 = completeTurn(state)
      expect(comp1.success).toBe(true)
      if (!comp1.success) return
      state = comp1.state

      // Attempt to complete again
      const comp2 = completeTurn(state)
      expect(comp2.success).toBe(false)
      if (comp2.success) return
      expect(comp2.error).toMatch(/already completed/)

      const action: CompleteTurnAction = {
        type: ActionType.CompleteTurn,
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(state, action)
      expect(validation.valid).toBe(false)
      expect(validation.errors[0]).toMatch(/already completed/)
    })

    it('rejects answer submission before a question is assigned', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      const turn1 = startTurn(state)
      if (!turn1.success) return
      state = turn1.state
      expect(state.currentTurn?.phase).toBe(TurnPhase.PreQuestion)
      expect(state.currentTurn?.currentQuestionId).toBeNull()

      const submitAction: SubmitAnswerAction = {
        type: ActionType.SubmitAnswer,
        answerText: 'Some Answer',
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(state, submitAction)
      expect(validation.valid).toBe(false)
      expect(validation.errors.some((e) => e.includes('no question has been assigned'))).toBe(true)

      const result = applyAction(state, submitAction)
      expect(result.success).toBe(false)
    })

    it('rejects judging an answer when turn is in PreQuestion', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      const turn1 = startTurn(state)
      if (!turn1.success) return
      state = turn1.state

      const judgeAction: JudgeAnswerAction = {
        type: ActionType.JudgeAnswer,
        isCorrect: true,
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(state, judgeAction)
      expect(validation.valid).toBe(false)
      expect(validation.errors[0]).toMatch(/does not allow transition/)

      const result = applyAction(state, judgeAction)
      expect(result.success).toBe(false)
    })

    it('stops active timer when turn is completed', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      let res = applyAction(state, {
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.AssignQuestion,
        questionId: createQuestionId('q-1'),
        timestamp: new Date().toISOString(),
      })
      if (!res.success) return
      state = res.state

      res = applyAction(state, {
        type: ActionType.StartTimer,
        nowMs: 1000,
        timestamp: new Date().toISOString(),
      })
      if (!res.success) return
      state = res.state
      expect(state.currentTurn?.timer.status).toBe(TimerStatus.Running)

      // Completing turn must stop the timer
      res = applyAction(state, {
        type: ActionType.CompleteTurn,
        timestamp: new Date().toISOString(),
      })
      expect(res.success).toBe(true)
      if (!res.success) return
      expect(res.state.currentTurn?.timer.status).toBe(TimerStatus.Inactive)
    })
  })

  describe('3. Timer Behavior and Edge Cases', () => {
    it('timer expiration does NOT automatically eliminate a participant', () => {
      const state = createInitialState({ teamCount: 3, membersPerTeam: 4 })
      const timer = createTimerState(60_000)
      const running = startTimer(timer, 1000)

      // Time advances 70 seconds
      const expired = isTimerExpired(running, 1000 + 70_000)
      expect(expired).toBe(true)

      // All members and teams remain 100% active
      for (const team of state.teams) {
        expect(team.status).toBe(TeamStatus.Active)
        for (const member of team.members) {
          expect(member.status).toBe(MemberStatus.Active)
        }
      }
    })

    it('rejects pausing a non-running timer or resuming a non-paused timer', () => {
      let state = createInitialState({ teamCount: 3 })
      state = { ...state, phase: GamePhase.Round1 }

      const turn = startTurn(state)
      if (!turn.success) return
      state = turn.state
      expect(state.currentTurn?.timer.status).toBe(TimerStatus.Inactive)

      // Pausing inactive timer is rejected
      const pauseAction: PauseTimerAction = {
        type: ActionType.PauseTimer,
        timestamp: new Date().toISOString(),
      }
      expect(validateAction(state, pauseAction).valid).toBe(false)
      expect(applyAction(state, pauseAction).success).toBe(false)

      // Resuming inactive timer is rejected
      const resumeAction: ResumeTimerAction = {
        type: ActionType.ResumeTimer,
        timestamp: new Date().toISOString(),
      }
      expect(validateAction(state, resumeAction).valid).toBe(false)
      expect(applyAction(state, resumeAction).success).toBe(false)
    })
  })

  describe('4. Qualification and Incompatible Phase Protection', () => {
    it('rejects Round 1 gameplay actions once the game has entered Intermission', () => {
      // 5 teams qualified, target 5 -> triggers qualification to Intermission
      let state = createInitialState({ teamCount: 5, membersPerTeam: 2, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      const qual = checkQualification(state)
      expect(qual.qualifies).toBe(true)
      state = qual.state
      expect(state.phase).toBe(GamePhase.Intermission)

      const timestamp = new Date().toISOString()

      // Cannot start turn in Intermission
      expect(
        validateAction(state, { type: ActionType.StartTurn, timestamp } as StartTurnAction).valid,
      ).toBe(false)

      // Cannot assign question in Intermission
      expect(
        validateAction(state, {
          type: ActionType.AssignQuestion,
          questionId: createQuestionId('q-test'),
          timestamp,
        } as AssignQuestionAction).valid,
      ).toBe(false)

      // Cannot start timer in Intermission
      expect(
        validateAction(state, { type: ActionType.StartTimer, timestamp } as StartTimerAction).valid,
      ).toBe(false)

      // Cannot submit answer in Intermission
      expect(
        validateAction(state, {
          type: ActionType.SubmitAnswer,
          answerText: 'Ans',
          timestamp,
        } as SubmitAnswerAction).valid,
      ).toBe(false)

      // Cannot judge answer in Intermission
      expect(
        validateAction(state, {
          type: ActionType.JudgeAnswer,
          isCorrect: true,
          timestamp,
        } as JudgeAnswerAction).valid,
      ).toBe(false)

      // Cannot eliminate member in Intermission
      const memberId = state.teams[0]!.members[0]!.id
      expect(
        validateAction(state, {
          type: ActionType.EliminateMember,
          memberId,
          timestamp,
        } as EliminateMemberAction).valid,
      ).toBe(false)

      // Cannot revive member in Intermission
      expect(
        validateAction(state, {
          type: ActionType.ReviveMember,
          memberId,
          timestamp,
        }).valid,
      ).toBe(false)
    })

    it('rejects eliminating a member of an already qualified team', () => {
      let state = createInitialState({ teamCount: 6, membersPerTeam: 2, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      // Eliminate Team 0 to trigger qualification for remaining 5 teams
      const elim = eliminateMember(state, state.teams[0]!.members[0]!.id)
      if (!elim.success) return
      const elim2 = eliminateMember(elim.state, elim.state.teams[0]!.members[1]!.id)
      if (!elim2.success) return

      const qual = checkQualification(elim2.state)
      expect(qual.qualifies).toBe(true)

      // Now state has teams 1..5 marked Qualified
      const qualifiedMemberId = qual.state.teams[1]!.members[0]!.id
      const action: EliminateMemberAction = {
        type: ActionType.EliminateMember,
        memberId: qualifiedMemberId,
        timestamp: new Date().toISOString(),
      }
      const validation = validateAction(qual.state, action)
      expect(validation.valid).toBe(false)
      expect(validation.errors.some((e) => e.includes('already qualified') || e.includes('phase'))).toBe(true)
    })

    it('strictly enforces manual organiser confirmation for qualification and rejects premature confirmation', () => {
      // 6 teams of 1 member each, target 5
      let state = createInitialState({ teamCount: 6, membersPerTeam: 1, qualificationTarget: 5 })
      state = { ...state, phase: GamePhase.Round1 }

      const timestamp = new Date().toISOString()

      // 1. Attempting to confirm qualification prematurely (6 teams alive > 5) is rejected
      const prematureConfirm: ConfirmQualificationAction = {
        type: ActionType.ConfirmQualification,
        timestamp,
      }
      const prematureValidation = validateAction(state, prematureConfirm)
      expect(prematureValidation.valid).toBe(false)
      expect(prematureValidation.errors[0]).toMatch(/6 alive teams remain \(threshold is 5\)/)

      const prematureResult = applyAction(state, prematureConfirm)
      expect(prematureResult.success).toBe(false)
      expect(state.phase).toBe(GamePhase.Round1)

      // 2. Eliminate Team 0 -> exactly 5 teams remain alive
      const elim = applyAction(state, {
        type: ActionType.EliminateMember,
        memberId: state.teams[0]!.members[0]!.id,
        timestamp,
      })
      expect(elim.success).toBe(true)
      if (!elim.success) return
      state = elim.state

      // 3. Proves Manual Organiser Control Policy: Game does NOT automatically advance round!
      expect(state.phase).toBe(GamePhase.Round1)
      expect(state.teams.filter((t) => t.status === TeamStatus.Active)).toHaveLength(5)
      expect(state.teams.filter((t) => t.status === TeamStatus.Qualified)).toHaveLength(0)

      // 4. Organiser reviews status (CheckQualification)
      const checkRes = applyAction(state, {
        type: ActionType.CheckQualification,
        timestamp,
      })
      expect(checkRes.success).toBe(true)
      if (!checkRes.success) return
      expect(checkRes.warnings[0]).toMatch(/Qualification ready/)

      // 5. Organiser explicitly confirms qualification
      const confirmRes = applyAction(state, {
        type: ActionType.ConfirmQualification,
        timestamp,
      })
      expect(confirmRes.success).toBe(true)
      if (!confirmRes.success) return
      state = confirmRes.state

      expect(state.phase).toBe(GamePhase.Intermission)
      expect(state.teams.filter((t) => t.status === TeamStatus.Qualified)).toHaveLength(5)

      // 6. Repeating ConfirmQualification in Intermission is rejected
      const repeatConfirm = applyAction(state, {
        type: ActionType.ConfirmQualification,
        timestamp,
      })
      expect(repeatConfirm.success).toBe(false)
      if (repeatConfirm.success) return
      expect(repeatConfirm.errors[0]).toMatch(/Must be in "round1"/)
    })
  })
})
