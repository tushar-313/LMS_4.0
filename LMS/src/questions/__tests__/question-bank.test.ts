/**
 * Question Bank and CSV Parser Tests
 *
 * Uses the official LMS_4.0_Testing_Question_Bank.csv provided in the project root.
 */

import { describe, expect, it } from 'vitest'
import {
  parseCSVLine,
  parseQuestionCSV,
  computeStableQuestionId,
} from '../csv-parser'
import {
  createQuestionBankState,
  loadQuestions,
  getRemainingQuestionCount,
  selectRandomQuestion,
  markQuestionUsed,
  syncUsedQuestionsFromGameState,
} from '../question-bank'
import { QuestionDifficulty, QuestionDomain } from '../../engine/types'
import combinedQuestionBankCSV from '../../../LMS_4.0_Combined_Question_Bank.csv?raw'
import { loadBundledQuestionBank } from '../bundled-question-bank'

describe('CSV Parser', () => {
  it('parses valid CSV with exact column order', () => {
    const csv = `Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
Q1,Web Dev,Easy,"What is React?",Library,Framework,Language,DB,Library,"React is a JS library for UI"`

    const res = parseQuestionCSV(csv)
    expect(res.success).toBe(true)
    expect(res.validRows).toBe(1)
    expect(res.errors).toHaveLength(0)

    const q = res.questions[0]!
    expect(q.name).toBe('Q1')
    expect(q.domain).toBe(QuestionDomain.WebDev)
    expect(q.difficulty).toBe(QuestionDifficulty.Easy)
    expect(q.questionText).toBe('What is React?')
    expect(q.options).toEqual(['Library', 'Framework', 'Language', 'DB'])
    expect(q.correctAnswer).toBe('Library')
    expect(q.explanation).toBe('React is a JS library for UI')
  })

  it('rejects CSV with missing or reordered headers', () => {
    // Reordered headers: Difficulty before Domain
    const csv = `Name,Difficulty,Domain,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
Q1,Easy,Web Dev,Q,O1,O2,O3,O4,O1,Exp`

    const res = parseQuestionCSV(csv)
    expect(res.success).toBe(false)
    expect(res.questions).toHaveLength(0)
    expect(res.errors.length).toBeGreaterThan(0)
    expect(res.errors[0]!.message).toContain('Column 2 header should be "Domain"')
  })

  it('rejects CSV with extra unexpected columns like ID or Round', () => {
    const csv = `ID,Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
1,Q1,Web Dev,Easy,Q,O1,O2,O3,O4,O1,Exp`

    const res = parseQuestionCSV(csv)
    expect(res.success).toBe(false)
    expect(res.errors[0]!.message).toContain('Expected 10 columns')
  })

  it('handles empty content or empty rows gracefully', () => {
    expect(parseQuestionCSV('').success).toBe(false)
    expect(parseQuestionCSV('   \n\n  ').success).toBe(false)
  })

  it('correctly parses quoted fields with commas and escaped quotes', () => {
    const line = 'Q1,Web Dev,Easy,"A question, with a comma and ""quotes""",A,B,C,D,A,Exp'
    const fields = parseCSVLine(line)
    expect(fields[3]).toBe('A question, with a comma and "quotes"')
  })

  it('rejects rows where correct answer does not match any of the 4 options', () => {
    const csv = `Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
Q1,Web Dev,Easy,Q,Option A,Option B,Option C,Option D,Option E,Exp`

    const res = parseQuestionCSV(csv)
    expect(res.success).toBe(false)
    expect(res.errors.length).toBe(1)
    expect(res.errors[0]!.message).toContain('does not match any of the 4 options')
  })

  it('rejects rows with invalid domain or difficulty', () => {
    const csv = `Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
Q1,InvalidDomain,SuperHard,Q,A,B,C,D,A,Exp`

    const res = parseQuestionCSV(csv)
    expect(res.success).toBe(false)
    expect(res.errors[0]!.message).toContain('Unknown domain')
    expect(res.errors[0]!.message).toContain('Unknown difficulty')
  })

  it('generates deterministic stable runtime IDs', () => {
    const id1 = computeStableQuestionId('Q1', 'What is React?')
    const id2 = computeStableQuestionId('Q1', 'What is React?')
    const id3 = computeStableQuestionId('Q2', 'Different question')

    expect(id1).toBe(id2)
    expect(id1).not.toBe(id3)
  })


  it('successfully parses LMS_4.0_Combined_Question_Bank.csv (final competition bank)', () => {
    const res = parseQuestionCSV(combinedQuestionBankCSV)
    expect(res.success).toBe(true)
    expect(res.validRows).toBe(470)
    expect(res.errors).toHaveLength(0)

    // Verify first and last question
    expect(res.questions[0]!.name).toBe('1')
    expect(res.questions[0]!.domain).toBe(QuestionDomain.CPDSA)
    expect(res.questions[0]!.difficulty).toBe(QuestionDifficulty.Easy)
    expect(res.questions[0]!.correctAnswer).toBe('O(log n)')

    expect(res.questions[469]!.name).toBe('470')
    expect(res.questions[469]!.domain).toBe(QuestionDomain.Cybersecurity)
  })

  it('loads bundled question bank with all 470 final questions', () => {
    const bank = loadBundledQuestionBank()
    expect(getRemainingQuestionCount(bank)).toBe(470)
  })
})

describe('Question Bank Manager', () => {
  it('selects uniformly across all unused questions without domain/difficulty filtering', () => {
    const parseRes = parseQuestionCSV(combinedQuestionBankCSV)
    const bank = loadQuestions(parseRes.questions)
    expect(getRemainingQuestionCount(bank)).toBe(470)

    // Using controlled random sources
    const pickFirst = selectRandomQuestion(bank, () => 0)
    expect(pickFirst.success).toBe(true)
    if (pickFirst.success) {
      expect(pickFirst.question.name).toBe('1')
    }

    const pickLast = selectRandomQuestion(bank, () => 0.999)
    expect(pickLast.success).toBe(true)
    if (pickLast.success) {
      expect(pickLast.question.name).toBe('470')
    }

    // Filter by cbs / cybersecurity domain
    const pickCyber = selectRandomQuestion(bank, { domain: 'cbs' })
    expect(pickCyber.success).toBe(true)
    if (pickCyber.success) {
      expect(pickCyber.question.domain).toBe(QuestionDomain.Cybersecurity)
    }
  })

  it('prevents question repeats within a game', () => {
    const parseRes = parseQuestionCSV(combinedQuestionBankCSV)
    let bank = loadQuestions(parseRes.questions.slice(0, 3)) // 3 questions
    expect(getRemainingQuestionCount(bank)).toBe(3)

    // Pick 1st
    const r1 = selectRandomQuestion(bank, () => 0)
    expect(r1.success).toBe(true)
    if (r1.success) {
      bank = markQuestionUsed(bank, r1.question.id)
    }
    expect(getRemainingQuestionCount(bank)).toBe(2)

    // Pick 2nd
    const r2 = selectRandomQuestion(bank, () => 0)
    expect(r2.success).toBe(true)
    if (r2.success) {
      bank = markQuestionUsed(bank, r2.question.id)
    }
    expect(getRemainingQuestionCount(bank)).toBe(1)

    // Pick 3rd
    const r3 = selectRandomQuestion(bank, () => 0)
    expect(r3.success).toBe(true)
    if (r3.success) {
      bank = markQuestionUsed(bank, r3.question.id)
    }
    expect(getRemainingQuestionCount(bank)).toBe(0)

    // Next pick must fail with clear exhaustion message
    const r4 = selectRandomQuestion(bank, () => 0)
    expect(r4.success).toBe(false)
    if (!r4.success) {
      expect(r4.error).toContain('All 3 questions have been used')
    }
  })

  it('handles empty bank gracefully', () => {
    const bank = createQuestionBankState()
    const res = selectRandomQuestion(bank)
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error).toContain('No questions loaded')
    }
  })

  it('syncs used question IDs across state recovery', () => {
    const parseRes = parseQuestionCSV(combinedQuestionBankCSV)
    const bank = loadQuestions(parseRes.questions)
    const q1 = parseRes.questions[0]!
    const q2 = parseRes.questions[1]!

    // Simulated recovered GameState
    const dummyState = {
      eventHistory: [
        {
          type: 'question_revealed',
          payload: { questionId: q1.id },
        },
      ],
      currentTurn: {
        currentQuestionId: q2.id,
      },
    }

    const syncedBank = syncUsedQuestionsFromGameState(bank, dummyState)
    expect(syncedBank.usedQuestionIds).toContain(q1.id)
    expect(syncedBank.usedQuestionIds).toContain(q2.id)
    expect(getRemainingQuestionCount(syncedBank)).toBe(468)
  })
})
