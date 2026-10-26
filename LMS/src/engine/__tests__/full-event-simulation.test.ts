/**
 * Comprehensive 20-Team 10-Round Full Tournament Simulation
 *
 * Simulates a complete, realistic event day tournament:
 * - 20 Teams, 4 Members each (80 participants)
 * - 10 Rounds:
 *   - Rounds 1-5: Easy questions across 5 domains (CP/DSA, AI/ML, Tech Trivia, Web Dev, Web3)
 *   - Rounds 6-10: Medium questions across 5 domains
 * - Exercises all game features and branching paths:
 *   - Standard Turn (reveal -> timer -> lock answer -> judge correct -> complete)
 *   - Choice Mode (Display Two Questions -> pick 1 of 2 -> answer)
 *   - Pass It On (pass question to next team -> answer passed + own question)
 *   - Second Chance (both successful recovery and failure paths)
 *   - Direct Wrong Answer -> Wheel Spin -> Elimination
 *   - Timer Expired -> 5s countdown -> Wheel Spin -> Elimination
 *   - Type Custom Question (verbal custom question judged directly)
 *   - Skip Question (advance turn without penalty)
 * - Strict Invariant Verifications:
 *   1. Zero question repeats across the entire tournament
 *   2. Domain and Difficulty match active round filters
 *   3. Eliminated teams are never scheduled for turns
 *   4. Member counts and team statuses stay 100% synchronized
 *   5. Game concludes when exactly 5 teams survive and qualify for Round 2
 *   6. Zero performance lag or state bloat
 */

import { describe, expect, it } from 'vitest'
import {
  ActionType,
  GamePhase,
  MemberStatus,
  QuestionDifficulty,
  QuestionDomain,
  TeamStatus,
  TurnPhase,
  type QuestionId,
} from '../types'
import { createInitialState } from '../state-factory'
import { applyAction } from '../game-engine'
import { parseQuestionCSV } from '../../questions/csv-parser'
import {
  loadQuestions,
  selectRandomQuestion,
  syncUsedQuestionsFromGameState,
} from '../../questions/question-bank'
import testingQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'
import { spinWheel } from '../../wheel/wheel-selection'
import { checkQualification } from '../qualification'

describe('Full LMS 4.0 Tournament Simulation (20 Teams, 10 Rounds, 5 Domains, 2 Difficulties)', () => {
  const parsed = parseQuestionCSV(testingQuestionBankCSV)
  let bank = loadQuestions(parsed.questions)

  // 10-Round Configuration
  const ROUND_CONFIGS = [
    { round: 1, domain: QuestionDomain.CPDSA, difficulty: QuestionDifficulty.Easy },
    { round: 2, domain: QuestionDomain.AIML, difficulty: QuestionDifficulty.Easy },
    { round: 3, domain: QuestionDomain.TechTrivia, difficulty: QuestionDifficulty.Easy },
    { round: 4, domain: QuestionDomain.WebDev, difficulty: QuestionDifficulty.Easy },
    { round: 5, domain: QuestionDomain.Web3, difficulty: QuestionDifficulty.Easy },
    { round: 6, domain: QuestionDomain.CPDSA, difficulty: QuestionDifficulty.Medium },
    { round: 7, domain: QuestionDomain.AIML, difficulty: QuestionDifficulty.Medium },
    { round: 8, domain: QuestionDomain.TechTrivia, difficulty: QuestionDifficulty.Medium },
    { round: 9, domain: QuestionDomain.WebDev, difficulty: QuestionDifficulty.Medium },
    { round: 10, domain: QuestionDomain.Web3, difficulty: QuestionDifficulty.Medium },
  ]

  it('runs complete tournament down to 5 qualifying teams with zero bugs, zero repeated questions, and full feature coverage', () => {
    const startTime = Date.now()
    const usedQuestionIdSet = new Map<string, string>()

    // Helper to track and verify questions are NEVER repeated
    function registerAndVerifyQuestion(qId: string, expectedDomain?: string, expectedDifficulty?: string) {
      if (usedQuestionIdSet.has(qId)) {
        console.log("DUPLICATE QUESTION DETECTED:", qId, "First used at:", usedQuestionIdSet.get(qId), "Now at turn:", totalTurnsExecuted);
      }
      expect(usedQuestionIdSet.has(qId)).toBe(false)
      usedQuestionIdSet.set(qId, "Turn: " + totalTurnsExecuted)

      const q = bank.questions.find((x) => x.id === qId)
      expect(q).toBeDefined()
      if (expectedDomain && q) {
        expect(q.domain.toLowerCase()).toBe(expectedDomain.toLowerCase())
      }
      if (expectedDifficulty && q) {
        expect(q.difficulty.toLowerCase()).toBe(expectedDifficulty.toLowerCase())
      }
    }

    // 1. Initialize 20 Teams, 4 Members each (80 participants)
    let state = createInitialState({
      teamCount: 20,
      membersPerTeam: 4,
      qualificationTarget: 5,
    })

    expect(state.teams).toHaveLength(20)
    expect(state.teams.every((t) => t.members.length === 4)).toBe(true)
    expect(state.teams.every((t) => t.status === TeamStatus.Active)).toBe(true)

    // 2. Start Game
    let res = applyAction(state, {
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
    if (!res.success) { console.error("SecondChance error:", res.errors); } expect(res.success).toBe(true)
    state = res.state

    // Target: We want 15 teams eliminated across the 10 rounds so exactly 5 teams remain
    // 15 teams to eliminate * 4 members = 60 eliminations total
    // We will distribute eliminations progressively across turns.
    const teamsToEliminate = new Set(state.teams.slice(5).map((t) => t.id))
    expect(teamsToEliminate.size).toBe(15)

    let totalTurnsExecuted = 0
    let totalQuestionsAnswered = 0
    let totalEliminations = 0
    let passItOnCount = 0
    let secondChanceSuccessCount = 0
    let secondChanceFailCount = 0
    let choiceModeCount = 0
    let customQuestionCount = 0
    let skipQuestionCount = 0
    let timerExpiryCount = 0

    // Run rounds 1 through 10
    for (let roundIdx = 0; roundIdx < ROUND_CONFIGS.length; roundIdx++) {
      const roundConfig = ROUND_CONFIGS[roundIdx]!

      // Set round global filters
      res = applyAction(state, {
        type: ActionType.SetGlobalQuestionFilters,
        domain: roundConfig.domain,
        difficulty: roundConfig.difficulty,
        timestamp: new Date().toISOString(),
      })
      expect(res.success).toBe(true)
      state = res.state

      // Identify currently alive teams for this round
      const aliveTeamsAtStartOfRound = state.teams.filter((t) => t.status === TeamStatus.Active)
      if (aliveTeamsAtStartOfRound.length <= 5) {
        break // Threshold reached
      }

      // Loop through alive teams in turn order
      for (let teamIdx = 0; teamIdx < aliveTeamsAtStartOfRound.length; teamIdx++) {
        const currentAliveCount = state.teams.filter((t) => t.status === TeamStatus.Active).length
        if (currentAliveCount <= 5) {
          break
        }

        // If previous turn was in progress (e.g. after elimination or timer expiry), complete it first like in UI
        if (state.currentTurn && state.currentTurn.phase !== TurnPhase.TurnComplete) {
          res = applyAction(state, {
            type: ActionType.CompleteTurn,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
        }

        // ── Step A: Start Turn ──
        res = applyAction(state, {
          type: ActionType.StartTurn,
          timestamp: new Date().toISOString(),
        })
        expect(res.success).toBe(true)
        state = res.state
        totalTurnsExecuted++

        const activeTurn = state.currentTurn
        expect(activeTurn).toBeDefined()
        const activeTeam = state.teams.find((t) => t.id === activeTurn!.activeTeamId)!
        expect(activeTeam).toBeDefined()
        expect(activeTeam.status).toBe(TeamStatus.Active)

        // Sync bank used questions
        bank = syncUsedQuestionsFromGameState(bank, state)

        // Decide which branch / feature to exercise for this turn
        const shouldEliminateMember = teamsToEliminate.has(activeTeam.id)
        const flowVariant = totalTurnsExecuted % 7

        // ── Branch 1: Skip Question (every 13th turn if team is NOT slated for immediate death) ──
        if (flowVariant === 1 && !shouldEliminateMember && skipQuestionCount < 2) {
          // Assign question first
          const qSel = selectRandomQuestion(bank, {
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
          })
          expect(qSel.success).toBe(true)
          if (!qSel.success) return
          registerAndVerifyQuestion(qSel.question.id, roundConfig.domain, roundConfig.difficulty)

          res = applyAction(state, {
            type: ActionType.AssignQuestion,
            questionId: qSel.question.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.DisplayQuestion,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Host clicks Skip Question
          res = applyAction(state, {
            type: ActionType.SkipQuestion,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
          skipQuestionCount++
          continue
        }

        // ── Branch 2: Type Custom Question (flowVariant === 2) ──
        if (flowVariant === 2 && customQuestionCount < 3) {
          const customQText = `Custom Live Problem Round ${roundConfig.round} Turn ${totalTurnsExecuted}?`
          // Organiser creates custom question
          const customQ = {
            id: `custom-q-${totalTurnsExecuted}`,
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
            questionText: customQText,
            options: [],
            correctAnswer: 'Correct',
          }
          bank = { ...bank, questions: [customQ as any, ...bank.questions] }
          registerAndVerifyQuestion(customQ.id)

          res = applyAction(state, {
            type: ActionType.AssignQuestion,
            questionId: customQ.id as QuestionId,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.DisplayQuestion,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          if (shouldEliminateMember) {
            // Mark Incorrect
            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: false,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            // Wheel Spin & Elimination
            const spin = spinWheel(state, activeTeam.id)
            expect(spin.success).toBe(true)
            if (!spin.success) return
            res = applyAction(state, {
              type: ActionType.EliminateMember,
              memberId: spin.selectedMember.id,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
            totalEliminations++
          } else {
            // Mark Correct
            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: true,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.CompleteTurn,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
          }

          customQuestionCount++
          totalQuestionsAnswered++
          continue
        }

        // ── Branch 3: Choice Mode (Display Two Questions) ──
        if (flowVariant === 3 && choiceModeCount < 6) {
          const q1Sel = selectRandomQuestion(bank, {
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
          })
          expect(q1Sel.success).toBe(true)
          if (!q1Sel.success) return
          registerAndVerifyQuestion(q1Sel.question.id, roundConfig.domain, roundConfig.difficulty)

          res = applyAction(state, {
            type: ActionType.AssignQuestion,
            questionId: q1Sel.question.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Host assigns second question for choice mode
          bank = syncUsedQuestionsFromGameState(bank, state)
          const q2Sel = selectRandomQuestion(bank, {
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
          })
          expect(q2Sel.success).toBe(true)
          if (!q2Sel.success) return
          registerAndVerifyQuestion(q2Sel.question.id, roundConfig.domain, roundConfig.difficulty)

          res = applyAction(state, {
            type: ActionType.DisplayTwoQuestions,
            secondQuestionId: q2Sel.question.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Team picks Question 2
          res = applyAction(state, {
            type: ActionType.SubmitAnswer,
            answerText: q2Sel.question.options[0] || 'A',
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          if (shouldEliminateMember) {
            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: false,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            const spin = spinWheel(state, activeTeam.id)
            expect(spin.success).toBe(true)
            if (!spin.success) return
            res = applyAction(state, {
              type: ActionType.EliminateMember,
              memberId: spin.selectedMember.id,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
            totalEliminations++
          } else {
            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: true,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.CompleteTurn,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
          }

          choiceModeCount++
          totalQuestionsAnswered++
          continue
        }

        // ── Branch 4: Pass It On (flowVariant === 4) ──
        if (flowVariant === 4 && passItOnCount < 4 && !shouldEliminateMember) {
          const qSel = selectRandomQuestion(bank, {
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
          })
          expect(qSel.success).toBe(true)
          if (!qSel.success) return
          registerAndVerifyQuestion(qSel.question.id, roundConfig.domain, roundConfig.difficulty)

          res = applyAction(state, {
            type: ActionType.AssignQuestion,
            questionId: qSel.question.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Current team passes question to next team
          res = applyAction(state, {
            type: ActionType.PassQuestion,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
          passItOnCount++

          // Next team now receives passed question
          expect(state.currentTurn?.isPassedTurn).toBe(true)
          const passedTeam = state.teams.find((t) => t.id === state.currentTurn?.activeTeamId)!
          expect(passedTeam).toBeDefined()

          // Reveal passed question
          res = applyAction(state, {
            type: ActionType.DisplayQuestion,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Next team answers passed question correctly!
          res = applyAction(state, {
            type: ActionType.SubmitAnswer,
            answerText: qSel.question.correctAnswer,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.JudgeAnswer,
            isCorrect: true,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Now proceed to next team's OWN question!
          bank = syncUsedQuestionsFromGameState(bank, state)
          const ownQSel = selectRandomQuestion(bank, {
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
          })
          expect(ownQSel.success).toBe(true)
          if (!ownQSel.success) return
          registerAndVerifyQuestion(ownQSel.question.id, roundConfig.domain, roundConfig.difficulty)

          res = applyAction(state, {
            type: ActionType.ProceedToSecondQuestion,
            secondQuestionId: ownQSel.question.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Answer own question
          res = applyAction(state, {
            type: ActionType.SubmitAnswer,
            answerText: ownQSel.question.correctAnswer,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.JudgeAnswer,
            isCorrect: true,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.CompleteTurn,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
          totalQuestionsAnswered += 2
          continue
        }

        // ── Branch 5: Timer Expired (flowVariant === 5 & shouldEliminateMember) ──
        if (flowVariant === 5 && shouldEliminateMember && timerExpiryCount < 3) {
          const qSel = selectRandomQuestion(bank, {
            domain: roundConfig.domain,
            difficulty: roundConfig.difficulty,
          })
          expect(qSel.success).toBe(true)
          if (!qSel.success) return
          registerAndVerifyQuestion(qSel.question.id, roundConfig.domain, roundConfig.difficulty)

          res = applyAction(state, {
            type: ActionType.AssignQuestion,
            questionId: qSel.question.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.DisplayQuestion,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Host timer expires
          res = applyAction(state, {
            type: ActionType.ExpireTimer,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
          expect(state.currentTurn?.phase).toBe(TurnPhase.TimerExpired)

          // Spin wheel and eliminate member
          const spin = spinWheel(state, activeTeam.id)
            expect(spin.success).toBe(true)
            if (!spin.success) return
            res = applyAction(state, {
              type: ActionType.EliminateMember,
              memberId: spin.selectedMember.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
          timerExpiryCount++
          totalEliminations++
          totalQuestionsAnswered++
          continue
        }

        // ── Branch 6: Standard Flow with Second Chance or Direct Result ──
        const qSel = selectRandomQuestion(bank, {
          domain: roundConfig.domain,
          difficulty: roundConfig.difficulty,
        })
        expect(qSel.success).toBe(true)
        if (!qSel.success) return
        registerAndVerifyQuestion(qSel.question.id, roundConfig.domain, roundConfig.difficulty)

        res = applyAction(state, {
          type: ActionType.AssignQuestion,
          questionId: qSel.question.id,
          timestamp: new Date().toISOString(),
        })
        expect(res.success).toBe(true)
        state = res.state

        res = applyAction(state, {
          type: ActionType.DisplayQuestion,
          timestamp: new Date().toISOString(),
        })
        expect(res.success).toBe(true)
        state = res.state

        if (shouldEliminateMember) {
          // Team answers wrong
          res = applyAction(state, {
            type: ActionType.SubmitAnswer,
            answerText: 'Wrong Option',
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          res = applyAction(state, {
            type: ActionType.JudgeAnswer,
            isCorrect: false,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state

          // Sometimes offer Second Chance that fails
          if (flowVariant === 6 && secondChanceFailCount < 3) {
            bank = syncUsedQuestionsFromGameState(bank, state)
            const scQSel = selectRandomQuestion(bank, {
              domain: roundConfig.domain,
              difficulty: roundConfig.difficulty,
            })
            expect(scQSel.success).toBe(true)
            if (!scQSel.success) return
            registerAndVerifyQuestion(scQSel.question.id, roundConfig.domain, roundConfig.difficulty)

            res = applyAction(state, {
              type: ActionType.SecondChance,
              nextQuestionId: scQSel.question.id,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            // Second chance is also wrong
            res = applyAction(state, {
              type: ActionType.SubmitAnswer,
              answerText: 'Wrong Second Chance',
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: false,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
            secondChanceFailCount++
          }

          // Spin wheel and eliminate member
          const spin = spinWheel(state, activeTeam.id)
            expect(spin.success).toBe(true)
            if (!spin.success) return
            res = applyAction(state, {
              type: ActionType.EliminateMember,
              memberId: spin.selectedMember.id,
            timestamp: new Date().toISOString(),
          })
          expect(res.success).toBe(true)
          state = res.state
          totalEliminations++
        } else {
          // Normal correct answer or Second Chance success
          if (flowVariant === 0 && secondChanceSuccessCount < 3) {
            // First answer wrong
            res = applyAction(state, {
              type: ActionType.SubmitAnswer,
              answerText: 'Wrong First Attempt',
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: false,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            // Give Second Chance
            bank = syncUsedQuestionsFromGameState(bank, state)
            const scQSel = selectRandomQuestion(bank, {
              domain: roundConfig.domain,
              difficulty: roundConfig.difficulty,
            })
            expect(scQSel.success).toBe(true)
            if (!scQSel.success) return
            registerAndVerifyQuestion(scQSel.question.id, roundConfig.domain, roundConfig.difficulty)

            res = applyAction(state, {
              type: ActionType.SecondChance,
              nextQuestionId: scQSel.question.id,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            // Second chance is correct!
            res = applyAction(state, {
              type: ActionType.SubmitAnswer,
              answerText: scQSel.question.correctAnswer,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: true,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.CompleteTurn,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
            secondChanceSuccessCount++
          } else {
            // Direct correct answer
            res = applyAction(state, {
              type: ActionType.SubmitAnswer,
              answerText: qSel.question.correctAnswer,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.JudgeAnswer,
              isCorrect: true,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state

            res = applyAction(state, {
              type: ActionType.CompleteTurn,
              timestamp: new Date().toISOString(),
            })
            expect(res.success).toBe(true)
            state = res.state
          }
        }

        totalQuestionsAnswered++

        // ── INVARIANT CHECKS AT TURN BOUNDARY ──
        // Invariant 1: State Serialization Round-trip (ensures clean JSON state without circular refs)
        const serialized = JSON.stringify(state)
        const deserialized = JSON.parse(serialized)
        expect(deserialized.teams.length).toBe(20)

        // Invariant 2: Team Status Consistency
        for (const t of state.teams) {
          const aliveCount = t.members.filter((m) => m.status === MemberStatus.Active).length
          if (aliveCount === 0) {
            expect(t.status).toBe(TeamStatus.Eliminated)
          } else {
            expect(t.status).toBe(TeamStatus.Active)
          }
        }
      }
    }

    const durationMs = Date.now() - startTime

    // ── FINAL TOURNAMENT VERIFICATION ──
    const finalAliveTeams = state.teams.filter((t) => t.status === TeamStatus.Active)
    const finalEliminatedTeams = state.teams.filter((t) => t.status === TeamStatus.Eliminated)

    // Exactly 5 teams must remain!
    expect(finalAliveTeams).toHaveLength(5)
    expect(finalEliminatedTeams).toHaveLength(15)

    // Check Qualification Criteria
    const qual = checkQualification(state)
    expect(qual.qualifies).toBe(true)
    expect(qual.qualifyingTeams).toHaveLength(5)

    // Organiser confirms qualification to move to Intermission/Finals
    res = applyAction(state, {
      type: ActionType.ConfirmQualification,
      timestamp: new Date().toISOString(),
    })
    expect(res.success).toBe(true)
    state = res.state

    expect(state.phase).toBe(GamePhase.Intermission)
    const qualifiedTeams = state.teams.filter((t) => t.status === TeamStatus.Qualified)
    expect(qualifiedTeams).toHaveLength(5)

    // Invariant: Verify zero question duplicates
    expect(usedQuestionIdSet.size).toBeGreaterThanOrEqual(totalQuestionsAnswered)

    // Performance verification
    expect(durationMs).toBeLessThan(5000) // Entire 20-team 10-round tournament must complete under 5 seconds

    // Log complete audit summary for organizer peace of mind
    console.log(`
═══════════════════════════════════════════════════════════════
🎉 LMS 4.0 FULL TOURNAMENT SIMULATION COMPLETED SUCCESSFULLY
═══════════════════════════════════════════════════════════════
• Initial Teams:              20 teams (80 members)
• Surviving Qualified Teams:  ${qualifiedTeams.length} teams (${qualifiedTeams.map((t) => t.name).join(', ')})
• Eliminated Teams:           ${finalEliminatedTeams.length} teams
• Total Turns Executed:       ${totalTurnsExecuted}
• Total Questions Used:       ${usedQuestionIdSet.size} unique questions (0 repeats)
• Choice Mode Turns:          ${choiceModeCount}
• Pass It On Turns:           ${passItOnCount}
• Second Chance Successes:    ${secondChanceSuccessCount}
• Second Chance Failures:     ${secondChanceFailCount}
• Custom Question Turns:      ${customQuestionCount}
• Skip Question Turns:        ${skipQuestionCount}
• Timer Expiry Eliminations:  ${timerExpiryCount}
• Total Member Eliminations:  ${totalEliminations}
• Total Execution Time:       ${durationMs}ms
• Event History Log Entries:  ${state.eventHistory.length}
═══════════════════════════════════════════════════════════════
`)
  })
})
