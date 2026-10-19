/**
 * Question Bank Manager
 *
 * Manages loaded questions, usage tracking, and automatic random selection.
 *
 * DESIGN:
 * - Questions are loaded from CSV and given runtime IDs.
 * - Used questions are tracked by their runtime ID.
 * - Random selection is uniform across ALL unused questions (no domain/difficulty filtering).
 * - Used-question tracking persists through game state serialization.
 * - The random source is injectable for deterministic testing.
 */

import type { ParsedQuestion } from './csv-parser'
import type { QuestionId } from '../engine/types'

// ─── Types ──────────────────────────────────────────────────────────────────

export interface QuestionBankState {
  /** All loaded questions (immutable after load) */
  readonly questions: ParsedQuestion[]
  /** Set of question IDs that have been used in this game */
  readonly usedQuestionIds: string[]
}

export interface QuestionSelectionResult {
  readonly success: true
  readonly question: ParsedQuestion
}

export interface QuestionSelectionFailure {
  readonly success: false
  readonly error: string
  readonly remainingCount: number
}

export type SelectQuestionResult = QuestionSelectionResult | QuestionSelectionFailure

/** Injectable random source: returns a number in [0, 1) */
export type RandomSource = () => number

// ─── Question Bank ──────────────────────────────────────────────────────────

/**
 * Creates an initial empty question bank state.
 */
export function createQuestionBankState(): QuestionBankState {
  return {
    questions: [],
    usedQuestionIds: [],
  }
}

/**
 * Loads questions into the bank, replacing any previous questions.
 * Resets the used-question tracking.
 */
export function loadQuestions(
  questions: ParsedQuestion[],
): QuestionBankState {
  return {
    questions: [...questions],
    usedQuestionIds: [],
  }
}

/**
 * Gets all unused questions in the bank.
 */
export function getUnusedQuestions(bank: QuestionBankState): ParsedQuestion[] {
  const usedSet = new Set(bank.usedQuestionIds)
  return bank.questions.filter((q) => !usedSet.has(q.id))
}

/**
 * Returns the count of remaining unused questions.
 */
export function getRemainingQuestionCount(bank: QuestionBankState): number {
  return getUnusedQuestions(bank).length
}

/**
 * Selects a random unused question from the bank.
 *
 * Selection is uniformly random across ALL unused questions.
 * No domain or difficulty filtering is applied.
 *
 * @param bank - Current question bank state
 * @param randomSource - Injectable random source (defaults to Math.random)
 * @returns Selection result with the question, or a failure with a clear message
 */
export function selectRandomQuestion(
  bank: QuestionBankState,
  randomSource: RandomSource = Math.random,
): SelectQuestionResult {
  if (bank.questions.length === 0) {
    return {
      success: false,
      error: 'No questions loaded. Please load a question bank CSV first.',
      remainingCount: 0,
    }
  }

  const unused = getUnusedQuestions(bank)

  if (unused.length === 0) {
    return {
      success: false,
      error: `All ${bank.questions.length} questions have been used. No unused questions remain.`,
      remainingCount: 0,
    }
  }

  const index = Math.floor(randomSource() * unused.length)
  const selected = unused[index]!

  return {
    success: true,
    question: selected,
  }
}

/**
 * Marks a question as used. Returns updated bank state.
 */
export function markQuestionUsed(
  bank: QuestionBankState,
  questionId: QuestionId,
): QuestionBankState {
  if (bank.usedQuestionIds.includes(questionId)) {
    return bank // Already marked
  }
  return {
    ...bank,
    usedQuestionIds: [...bank.usedQuestionIds, questionId],
  }
}

/**
 * Finds a question by its runtime ID.
 */
export function findQuestionById(
  bank: QuestionBankState,
  questionId: QuestionId,
): ParsedQuestion | null {
  return bank.questions.find((q) => q.id === questionId) ?? null
}

/**
 * Extracts all used question IDs from a GameState's event history and active turn.
 */
export function deriveUsedQuestionIdsFromState(state: {
  eventHistory: readonly { type: string; payload?: Record<string, unknown> }[]
  currentTurn?: { currentQuestionId?: QuestionId | null } | null
}): string[] {
  const ids = new Set<string>()

  // 1. From event history
  for (const event of state.eventHistory) {
    if (event.type === 'question_assigned' && event.payload && typeof event.payload.questionId === 'string') {
      ids.add(event.payload.questionId)
    }
  }

  // 2. From current active turn
  if (state.currentTurn?.currentQuestionId) {
    ids.add(state.currentTurn.currentQuestionId)
  }

  return Array.from(ids)
}

/**
 * Synchronizes the question bank's used IDs with a restored or current GameState.
 */
export function syncUsedQuestionsFromGameState(
  bank: QuestionBankState,
  state: {
    eventHistory: readonly { type: string; payload?: Record<string, unknown> }[]
    currentTurn?: { currentQuestionId?: QuestionId | null } | null
  },
): QuestionBankState {
  const stateUsedIds = deriveUsedQuestionIdsFromState(state)
  const combined = new Set([...bank.usedQuestionIds, ...stateUsedIds])
  return {
    ...bank,
    usedQuestionIds: Array.from(combined),
  }
}

