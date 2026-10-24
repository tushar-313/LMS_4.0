import { describe, it, expect, beforeEach } from 'vitest'
import {
  recordRound1UsedQuestionIds,
  recordRound2UsedQuestionIds,
  getRound1UsedQuestionIds,
  getAllUsedQuestionIds,
  clearSharedQuestionTracking,
  loadUnifiedQuestionBank,
  saveSharedCustomQuestion,
  syncRound1StateToSharedTracker,
} from '../cross-round-tracker'
import { pickNextQuestion } from '../../round2/useRound2State'
import { selectRandomQuestion } from '../question-bank'
import { QuestionDomain, QuestionDifficulty } from '../../engine/types'

describe('Cross-Round Question Bank Sharing and Deduplication', () => {
  beforeEach(() => {
    localStorage.clear()
    clearSharedQuestionTracking()
  })

  it('1. Shares the identical question bank between Round 1 and Round 2', () => {
    const unifiedBank = loadUnifiedQuestionBank()
    expect(unifiedBank.questions.length).toBeGreaterThan(50)

    // Verify all domains exist in the unified bank
    const domains = new Set(unifiedBank.questions.map((q) => q.domain))
    expect(domains.size).toBeGreaterThanOrEqual(4)
  })

  it('2. Questions marked as used in Round 1 are NEVER selected in Round 2', () => {
    const bank = loadUnifiedQuestionBank()
    const firstTenQuestions = bank.questions.slice(0, 10)
    const r1UsedIds = firstTenQuestions.map((q) => q.id)

    // Simulate Round 1 having used these questions
    recordRound1UsedQuestionIds(r1UsedIds)

    expect(getRound1UsedQuestionIds()).toEqual(r1UsedIds)
    expect(getAllUsedQuestionIds()).toEqual(expect.arrayContaining(r1UsedIds))

    // Now pick 30 questions in Round 2
    const pickedR2Questions: string[] = []
    let currentUsedIds: string[] = []

    for (let i = 0; i < 30; i++) {
      const q = pickNextQuestion(currentUsedIds)
      expect(q).not.toBeNull()
      if (q) {
        // Assert question is NOT in Round 1's used list
        expect(r1UsedIds).not.toContain(q.id)
        // Assert question is NOT in Round 2's already picked list (no repeats)
        expect(pickedR2Questions).not.toContain(q.id)

        pickedR2Questions.push(q.id)
        currentUsedIds.push(q.id)
        recordRound2UsedQuestionIds([q.id])
      }
    }
  })

  it('3. Questions marked as used in Round 2 are NEVER selected in Round 1', () => {
    const bank = loadUnifiedQuestionBank()
    const firstFiveQuestions = bank.questions.slice(0, 5)
    const r2UsedIds = firstFiveQuestions.map((q) => q.id)

    // Simulate Round 2 having used these questions
    recordRound2UsedQuestionIds(r2UsedIds)

    const updatedBank = loadUnifiedQuestionBank()
    // Verify that Round 1 question selection excludes Round 2 used questions
    for (let i = 0; i < 20; i++) {
      const selection = selectRandomQuestion(updatedBank)
      expect(selection.success).toBe(true)
      if (selection.success) {
        expect(r2UsedIds).not.toContain(selection.question.id)
      }
    }
  })

  it('4. Custom questions added in Round 1 are instantly accessible in Round 2', () => {
    const customQ = {
      id: 'custom_cross_round_123',
      name: 'Cross-round custom Q',
      domain: QuestionDomain.WebDev,
      difficulty: QuestionDifficulty.Hard,
      questionText: 'What is cross-round question synchronization in LMS 4.0?',
      options: ['Feature A', 'Feature B', 'Feature C', 'Feature D'],
      correctAnswer: 'Feature A',
      explanation: 'Synchronizes question pools between rounds.',
    }

    saveSharedCustomQuestion(customQ as any)

    const bank = loadUnifiedQuestionBank()
    expect(bank.questions.some((q) => q.id === 'custom_cross_round_123')).toBe(true)
  })

  it('5. Syncs Round 1 event history to shared tracker ensuring no repeats', () => {
    const mockState = {
      eventHistory: [
        { type: 'QUESTION_ASSIGNED', payload: { questionId: 'q_hist_1' } },
        { type: 'PASS_QUESTION', payload: { questionId: 'q_hist_2' } },
        { type: 'SECOND_CHANCE', payload: { secondQuestionId: 'q_hist_3' } },
        { type: 'SKIP_QUESTION', payload: { skippedQuestionId: 'q_hist_4' } },
      ],
      currentTurn: { currentQuestionId: 'q_hist_5' },
    }

    const usedIds = syncRound1StateToSharedTracker(mockState)
    expect(usedIds).toEqual(
      expect.arrayContaining(['q_hist_1', 'q_hist_2', 'q_hist_3', 'q_hist_4', 'q_hist_5']),
    )

    const allUsed = getAllUsedQuestionIds()
    expect(allUsed).toContain('q_hist_1')
    expect(allUsed).toContain('q_hist_5')
  })
})
