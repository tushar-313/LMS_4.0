/**
 * Manual Controls & Card Removal Verification Tests
 *
 * Validates:
 * 1. Question hidden initially until Display Question
 * 2. Display Two Questions functionality
 * 3. Edit Timer duration during event (running & paused)
 * 4. No Elimination functionality
 * 5. Skip Question functionality (skips turn, advances to next eligible team, skips dead teams)
 * 6. Spin Wheel Again (reroll without auto-elimination)
 * 7. Eliminate Without Wheel (manual elimination without wheel spin)
 * 8. Timer expiry never auto-eliminates or auto-advances
 */

import { describe, expect, it } from 'vitest'
import {
  ActionType,
  MemberStatus,
  TimerStatus,
  TurnPhase,
} from '../types'
import { createInitialState } from '../state-factory'
import { applyAction } from '../game-engine'
import { parseQuestionCSV } from '../../questions/csv-parser'
import { loadQuestions, selectRandomQuestion } from '../../questions/question-bank'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'
import { spinWheel } from '../../wheel/wheel-selection'

describe('Manual Controls & Core Flow Verification', () => {
  const bank = loadQuestions(parseQuestionCSV(testingQuestionBankCSV).questions)

  function setupGameWithTurn(teamCount = 4, membersPerTeam = 4) {
    const state = createInitialState({ teamCount, membersPerTeam })
    const startRes = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: '2026-10-19T10:00:00.000Z',
    })
    const tRes = applyAction(startRes.state, {
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:01.000Z',
    })
    const q = bank.questions[0]!
    const assignRes = applyAction(tRes.state, {
      type: ActionType.AssignQuestion,
      questionId: q.id,
      timestamp: '2026-10-19T10:00:02.000Z',
    })
    return { state: assignRes.state, question: q }
  }

  it('1. Question remains hidden until organiser triggers DisplayQuestion, which starts timer', () => {
    const { state } = setupGameWithTurn()
    expect(state.currentTurn?.questionRevealed).toBe(false)
    expect(state.currentTurn?.timer.status).toBe(TimerStatus.Inactive)

    // Trigger DisplayQuestion
    const displayRes = applyAction(state, {
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    expect(displayRes.success).toBe(true)
    const turn = displayRes.state.currentTurn!
    expect(turn.questionRevealed).toBe(true)
    expect(turn.phase).toBe(TurnPhase.QuestionActive)
    expect(turn.timer.status).toBe(TimerStatus.Running)
    expect(turn.timer.deadlineMs).not.toBeNull()
  })

  it('2. Display Two Questions: assigns second question, reveals questions, and starts timer', () => {
    const { state } = setupGameWithTurn()
    const q2 = bank.questions[1]!

    const displayTwoRes = applyAction(state, {
      type: ActionType.DisplayTwoQuestions,
      secondQuestionId: q2.id,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    expect(displayTwoRes.success).toBe(true)
    const turn = displayTwoRes.state.currentTurn!
    expect(turn.questionRevealed).toBe(true)
    expect(turn.secondQuestionId).toBe(q2.id)
    expect(turn.phase).toBe(TurnPhase.QuestionActive)
    expect(turn.timer.status).toBe(TimerStatus.Running)
  })

  it('2b. Choose Question: team selects one of the two displayed questions to start timer and proceed', () => {
    const { state } = setupGameWithTurn()
    const q2 = bank.questions[1]!

    // Display two questions
    const displayRes = applyAction(state, {
      type: ActionType.DisplayTwoQuestions,
      secondQuestionId: q2.id,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    expect(displayRes.success).toBe(true)

    // Cannot choose an invalid question ID not in the displayed pair
    const invalidChoose = applyAction(displayRes.state, {
      type: ActionType.ChooseQuestion,
      chosenQuestionId: 'non_existent_q' as any,
      timestamp: '2026-10-19T10:00:06.000Z',
    })
    expect(invalidChoose.success).toBe(false)
    if (!invalidChoose.success) {
      expect(invalidChoose.errors[0]).toContain('does not match any displayed question')
    }

    // Team chooses Question 2
    const chooseRes = applyAction(displayRes.state, {
      type: ActionType.ChooseQuestion,
      chosenQuestionId: q2.id,
      timestamp: '2026-10-19T10:00:10.000Z',
    })
    expect(chooseRes.success).toBe(true)
    const turn = chooseRes.state.currentTurn!
    expect(turn.currentQuestionId).toBe(q2.id)
    expect(turn.secondQuestionId).toBeNull()
    expect(turn.phase).toBe(TurnPhase.QuestionActive)
    expect(turn.questionRevealed).toBe(true)
    expect(turn.timer.status).toBe(TimerStatus.Running)
    expect(turn.timer.remainingMs).toBe(turn.timer.totalDurationMs)
  })

  it('3. Edit Timer: safely updates duration during the event when running or paused', () => {
    const { state } = setupGameWithTurn()
    const displayRes = applyAction(state, {
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    let s = displayRes.state

    // Edit timer duration to 90 seconds while running
    const editRes1 = applyAction(s, {
      type: ActionType.SetTimerDuration,
      durationMs: 90_000,
      timestamp: '2026-10-19T10:00:06.000Z',
    })
    expect(editRes1.success).toBe(true)
    expect(editRes1.state.currentTurn?.timer.totalDurationMs).toBe(90_000)
    expect(editRes1.state.currentTurn?.timer.remainingMs).toBe(90_000)
    expect(editRes1.state.currentTurn?.timer.status).toBe(TimerStatus.Running)

    // Pause timer
    const pauseRes = applyAction(editRes1.state, {
      type: ActionType.PauseTimer,
      timestamp: '2026-10-19T10:00:10.000Z',
    })
    s = pauseRes.state
    expect(s.currentTurn?.timer.status).toBe(TimerStatus.Paused)

    // Edit timer duration to 45 seconds while paused
    const editRes2 = applyAction(s, {
      type: ActionType.SetTimerDuration,
      durationMs: 45_000,
      timestamp: '2026-10-19T10:00:15.000Z',
    })
    expect(editRes2.success).toBe(true)
    expect(editRes2.state.currentTurn?.timer.totalDurationMs).toBe(45_000)
    expect(editRes2.state.currentTurn?.timer.remainingMs).toBe(45_000)
    expect(editRes2.state.currentTurn?.timer.status).toBe(TimerStatus.Paused)
  })

  it('4. No Elimination: completes turn without eliminating anyone or spinning wheel', () => {
    const { state } = setupGameWithTurn()
    // Reveal question
    let s = applyAction(state, {
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    }).state

    // Host judges answer as wrong
    s = applyAction(s, {
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: '2026-10-19T10:00:10.000Z',
    }).state
    expect(s.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

    // Apply No Elimination
    const noElimRes = applyAction(s, {
      type: ActionType.NoElimination,
      reason: 'Organiser granted exception',
      timestamp: '2026-10-19T10:00:15.000Z',
    })
    expect(noElimRes.success).toBe(true)
    expect(noElimRes.state.currentTurn?.phase).toBe(TurnPhase.TurnComplete)

    // Verify all members of the active team are still Active
    const activeTeam = noElimRes.state.teams.find(
      (t) => t.id === s.currentTurn?.activeTeamId,
    )!
    for (const member of activeTeam.members) {
      expect(member.status).toBe(MemberStatus.Active)
    }

    // Now proceed to next turn normally via StartTurn
    const nextTurnRes = applyAction(noElimRes.state, {
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:20.000Z',
    })
    expect(nextTurnRes.success).toBe(true)
    expect(nextTurnRes.state.currentTurn?.turnNumber).toBe(2)
  })

  it('5. Skip Question: skips turn, marks question skipped, advances to next eligible team, skips fully eliminated teams', () => {
    const state = createInitialState({ teamCount: 3, membersPerTeam: 2 })
    let s = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: '2026-10-19T10:00:00.000Z',
    }).state

    // Eliminate all members of Team 1 so it becomes ineligible
    const team1Id = s.turnOrder[1]!
    s = {
      ...s,
      teams: s.teams.map((t) =>
        t.id === team1Id
          ? {
              ...t,
              status: MemberStatus.Eliminated as any,
              members: t.members.map((m) => ({ ...m, status: MemberStatus.Eliminated })),
            }
          : t,
      ),
    }

    // Start turn 1 for Team 0
    s = applyAction(s, {
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:01.000Z',
    }).state
    const team0Id = s.turnOrder[0]!
    expect(s.currentTurn?.activeTeamId).toBe(team0Id)

    const q0 = bank.questions[0]!
    s = applyAction(s, {
      type: ActionType.AssignQuestion,
      questionId: q0.id,
      timestamp: '2026-10-19T10:00:02.000Z',
    }).state

    // Skip Question on Team 0's turn
    const skipRes = applyAction(s, {
      type: ActionType.SkipQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    expect(skipRes.success).toBe(true)
    s = skipRes.state

    // 1. Should have skipped Team 1 (since all members eliminated) and moved straight to Team 2!
    const team2Id = s.turnOrder[2]!
    expect(s.currentTurn?.activeTeamId).toBe(team2Id)
    expect(s.currentTurn?.turnNumber).toBe(2)

    // 2. Question should be hidden for next team
    expect(s.currentTurn?.questionRevealed).toBe(false)

    // 3. Question skipped event logged
    const skipEvent = s.eventHistory.find((e) => e.type === 'question_skipped')
    expect(skipEvent).toBeDefined()
    expect(skipEvent?.payload.skippedQuestionId).toBe(q0.id)

    // 4. Team 0 members are untouched (no elimination)
    const team0 = s.teams.find((t) => t.id === team0Id)!
    for (const m of team0.members) {
      expect(m.status).toBe(MemberStatus.Active)
    }
  })

  it('6. Spin Again: rerolls wheel among eligible members without auto-eliminating', () => {
    const { state } = setupGameWithTurn()
    const activeTeamId = state.currentTurn!.activeTeamId

    // First spin
    const res1 = spinWheel(state, activeTeamId, () => 0)
    expect(res1.success).toBe(true)
    const member1 = res1.success ? res1.selectedMember : null

    // Spin again (reroll)
    const res2 = spinWheel(state, activeTeamId, () => 0.999)
    expect(res2.success).toBe(true)
    const member2 = res2.success ? res2.selectedMember : null

    expect(member1?.id).not.toBe(member2?.id)

    // Neither member was automatically eliminated
    const activeTeam = state.teams.find((t) => t.id === activeTeamId)!
    for (const m of activeTeam.members) {
      expect(m.status).toBe(MemberStatus.Active)
    }
  })

  it('7. Eliminate Without Wheel: allows manual member selection and elimination', () => {
    const { state } = setupGameWithTurn()
    const activeTeam = state.teams.find((t) => t.id === state.currentTurn!.activeTeamId)!
    const targetMember = activeTeam.members[1]!

    // Organiser eliminates targetMember manually without spinning wheel
    const elimRes = applyAction(state, {
      type: ActionType.EliminateMember,
      memberId: targetMember.id,
      timestamp: '2026-10-19T10:00:10.000Z',
    })
    expect(elimRes.success).toBe(true)

    const updatedTeam = elimRes.state.teams.find((t) => t.id === activeTeam.id)!
    const updatedMember = updatedTeam.members.find((m) => m.id === targetMember.id)!
    expect(updatedMember.status).toBe(MemberStatus.Eliminated)
    expect(updatedMember.eliminationCount).toBe(1)

    // Other members remain active
    expect(updatedTeam.members[0]!.status).toBe(MemberStatus.Active)
  })

  it('8. Timer expiry never auto-eliminates or advances turn automatically', () => {
    const { state } = setupGameWithTurn()
    let s = applyAction(state, {
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    }).state

    // Expire timer
    const expireRes = applyAction(s, {
      type: ActionType.ExpireTimer,
      timestamp: '2026-10-19T10:01:05.000Z',
    })
    expect(expireRes.success).toBe(true)
    s = expireRes.state

    // Timer marked expired
    expect(s.currentTurn?.timer.status).toBe(TimerStatus.Expired)
    // Turn is still current (not advanced)
    expect(s.currentTurn).not.toBeNull()
    // No automatic judgment
    expect(s.currentTurn?.answerJudgment).toBeNull()

    // No members eliminated
    const team = s.teams.find((t) => t.id === s.currentTurn?.activeTeamId)!
    for (const m of team.members) {
      expect(m.status).toBe(MemberStatus.Active)
    }
  })

  it('9. Second Chance: allows one extra question after wrong answer; if correct, no elimination', () => {
    const { state } = setupGameWithTurn()
    const q1Id = state.currentTurn!.currentQuestionId!
    const q2 = bank.questions.find((q) => q.id !== q1Id)!

    // Reveal question
    let s = applyAction(state, {
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    }).state

    // Team answers incorrectly
    s = applyAction(s, {
      type: ActionType.SubmitAnswer,
      answerText: 'wrong answer',
      timestamp: '2026-10-19T10:00:10.000Z',
    }).state
    s = applyAction(s, {
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: '2026-10-19T10:00:12.000Z',
    }).state
    expect(s.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)

    // Second chance with same question should fail
    const sameQRes = applyAction(s, {
      type: ActionType.SecondChance,
      nextQuestionId: q1Id,
      timestamp: '2026-10-19T10:00:15.000Z',
    })
    expect(sameQRes.success).toBe(false)
    if (!sameQRes.success) {
      expect(sameQRes.errors[0]).toMatch(/cannot be the same/i)
    }

    // Second chance with new question
    const scRes = applyAction(s, {
      type: ActionType.SecondChance,
      nextQuestionId: q2.id,
      timestamp: '2026-10-19T10:00:16.000Z',
    })
    expect(scRes.success).toBe(true)
    s = scRes.state

    // Turn is active again with new question, timer running, secondChanceUsed: true
    expect(s.currentTurn?.phase).toBe(TurnPhase.QuestionActive)
    expect(s.currentTurn?.currentQuestionId).toBe(q2.id)
    expect(s.currentTurn?.secondChanceUsed).toBe(true)
    expect(s.currentTurn?.questionRevealed).toBe(true)
    expect(s.currentTurn?.submittedAnswer).toBeNull()
    expect(s.currentTurn?.answerJudgment).toBeNull()
    expect(s.currentTurn?.timer.status).toBe(TimerStatus.Running)

    // Cannot use second chance again in same turn
    const scDuplicateRes = applyAction(s, {
      type: ActionType.SecondChance,
      nextQuestionId: bank.questions[2]!.id,
      timestamp: '2026-10-19T10:00:17.000Z',
    })
    expect(scDuplicateRes.success).toBe(false)

    // Team answers second question correctly
    s = applyAction(s, {
      type: ActionType.SubmitAnswer,
      answerText: q2.correctAnswer,
      timestamp: '2026-10-19T10:00:25.000Z',
    }).state
    s = applyAction(s, {
      type: ActionType.JudgeAnswer,
      isCorrect: true,
      timestamp: '2026-10-19T10:00:27.000Z',
    }).state
    expect(s.currentTurn?.phase).toBe(TurnPhase.AnswerCorrect)

    // Complete turn without elimination
    const completeRes = applyAction(s, {
      type: ActionType.CompleteTurn,
      timestamp: '2026-10-19T10:00:30.000Z',
    })
    expect(completeRes.success).toBe(true)
    const activeTeam = completeRes.state.teams.find((t) => t.id === s.currentTurn?.activeTeamId)!
    for (const m of activeTeam.members) {
      expect(m.status).toBe(MemberStatus.Active)
    }
  })

  it('10. Second Chance: if second answer is wrong, proceed with normal elimination', () => {
    const { state } = setupGameWithTurn()
    const q1Id = state.currentTurn!.currentQuestionId!
    const q2 = bank.questions.find((q) => q.id !== q1Id)!

    // Reveal question and judge wrong
    let s = applyAction(state, {
      type: ActionType.DisplayQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    }).state
    s = applyAction(s, {
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: '2026-10-19T10:00:10.000Z',
    }).state

    // Trigger Second Chance
    s = applyAction(s, {
      type: ActionType.SecondChance,
      nextQuestionId: q2.id,
      timestamp: '2026-10-19T10:00:15.000Z',
    }).state

    // Second answer is also wrong
    s = applyAction(s, {
      type: ActionType.JudgeAnswer,
      isCorrect: false,
      timestamp: '2026-10-19T10:00:20.000Z',
    }).state
    expect(s.currentTurn?.phase).toBe(TurnPhase.AnswerWrong)
    expect(s.currentTurn?.secondChanceUsed).toBe(true)

    // Organiser eliminates member
    const activeTeam = s.teams.find((t) => t.id === s.currentTurn?.activeTeamId)!
    const victim = activeTeam.members[0]!
    const elimRes = applyAction(s, {
      type: ActionType.EliminateMember,
      memberId: victim.id,
      timestamp: '2026-10-19T10:00:25.000Z',
    })
    expect(elimRes.success).toBe(true)
    const updatedVictim = elimRes.state.teams
      .find((t) => t.id === activeTeam.id)!
      .members.find((m) => m.id === victim.id)!
    expect(updatedVictim.status).toBe(MemberStatus.Eliminated)
  })

  it('11. Manual Member Status: mark any member Alive or Eliminated independently and reverse decisions', () => {
    const { state } = setupGameWithTurn()
    // Target a member from another team (Team 1) while Team 0 is active
    const otherTeam = state.teams.find((t) => t.id !== state.currentTurn?.activeTeamId)!
    const targetMember = otherTeam.members[0]!
    expect(targetMember.status).toBe(MemberStatus.Active)

    // 1. Manually eliminate target member
    const elimRes = applyAction(state, {
      type: ActionType.EliminateMember,
      memberId: targetMember.id,
      reason: 'Organiser manual correction',
      timestamp: '2026-10-19T10:00:10.000Z',
    })
    expect(elimRes.success).toBe(true)
    const mAfterElim = elimRes.state.teams
      .find((t) => t.id === otherTeam.id)!
      .members.find((m) => m.id === targetMember.id)!
    expect(mAfterElim.status).toBe(MemberStatus.Eliminated)

    // Active turn is unaffected
    expect(elimRes.state.currentTurn?.activeTeamId).toBe(state.currentTurn?.activeTeamId)
    expect(elimRes.state.currentTurn?.phase).toBe(state.currentTurn?.phase)

    // 2. Restore eliminated member to Alive (Revive)
    const reviveRes = applyAction(elimRes.state, {
      type: ActionType.ReviveMember,
      memberId: targetMember.id,
      reason: 'Reversing organiser mistake',
      timestamp: '2026-10-19T10:00:15.000Z',
    })
    expect(reviveRes.success).toBe(true)
    const mAfterRevive = reviveRes.state.teams
      .find((t) => t.id === otherTeam.id)!
      .members.find((m) => m.id === targetMember.id)!
    expect(mAfterRevive.status).toBe(MemberStatus.Revived) // Satisfies alive

    // 3. If all members of a team are eliminated, next turn skips that team
    let s = reviveRes.state
    for (const m of otherTeam.members) {
      const res = applyAction(s, {
        type: ActionType.EliminateMember,
        memberId: m.id,
        timestamp: '2026-10-19T10:00:20.000Z',
      })
      if (res.success) s = res.state
    }
    const otherTeamDead = s.teams.find((t) => t.id === otherTeam.id)!
    expect(otherTeamDead.members.every((m) => m.status === MemberStatus.Eliminated)).toBe(true)

    // Complete Team 0 turn and start next turn -> skips otherTeam
    s = applyAction(s, {
      type: ActionType.CompleteTurn,
      timestamp: '2026-10-19T10:00:25.000Z',
    }).state
    const nextTurnRes = applyAction(s, {
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:30.000Z',
    })
    expect(nextTurnRes.success).toBe(true)
    expect(nextTurnRes.state.currentTurn?.activeTeamId).not.toBe(otherTeam.id)
  })

  it('12. Question Difficulty: filters by difficulty and clearly reports when exhausted without repeating', () => {
    // Test Easy difficulty selection
    const easyRes = bank.questions.filter((q) => q.difficulty.toLowerCase() === 'easy')
    expect(easyRes.length).toBeGreaterThan(0)

    // Pick easy questions until exhausted
    let currentBank = bank
    const pickedEasyIds: string[] = []

    while (true) {
      const unusedEasy = currentBank.questions.filter(
        (q) => !currentBank.usedQuestionIds.includes(q.id) && q.difficulty.toLowerCase() === 'easy',
      )
      if (unusedEasy.length === 0) break

      const pick = unusedEasy[0]!
      pickedEasyIds.push(pick.id)
      currentBank = {
        ...currentBank,
        usedQuestionIds: [...currentBank.usedQuestionIds, pick.id],
      }
    }

    expect(pickedEasyIds.length).toBe(easyRes.length)

    // Now try to select another easy question from exhausted bank
    const exhaustedRes = selectRandomQuestion(currentBank, { difficulty: 'easy' })
    expect(exhaustedRes.success).toBe(false)
    if (!exhaustedRes.success) {
      expect(exhaustedRes.error).toContain('No unused EASY questions remain')
    }
  })
})
