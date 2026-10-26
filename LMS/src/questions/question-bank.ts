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
export interface QuestionFilter {
  domain?: string
  difficulty?: string
}

export function normalizeDomain(domain: string): string {
  const s = domain.trim().toLowerCase().replace(/[\s\/-]+/g, '_')
  if (s === 'cpdsa') return 'cp_dsa'
  if (s === 'aiml') return 'ai_ml'
  if (s === 'webdev') return 'web_dev'
  if (s === 'techtrivia') return 'tech_trivia'
  if (s === 'cybersecurity' || s === 'cybersec' || s === 'cyber_security' || s === 'cyber') return 'cbs'
  return s
}

export function selectRandomQuestion(
  bank: QuestionBankState,
  randomSourceOrFilter?: RandomSource | QuestionFilter,
  maybeFilter?: QuestionFilter,
): SelectQuestionResult {
  let randomSource: RandomSource = Math.random
  let filter: QuestionFilter | undefined

  if (typeof randomSourceOrFilter === 'function') {
    randomSource = randomSourceOrFilter
    filter = maybeFilter
  } else if (randomSourceOrFilter && typeof randomSourceOrFilter === 'object') {
    filter = randomSourceOrFilter
  }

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

  let candidates = unused

  // Filter by Domain (if specified and not 'all')
  if (filter?.domain && filter.domain.trim() !== '' && filter.domain.toLowerCase() !== 'all') {
    const targetDomain = normalizeDomain(filter.domain)
    candidates = candidates.filter(
      (q) => normalizeDomain(q.domain) === targetDomain,
    )
  }

  // Filter by Difficulty (if specified and not 'all')
  if (filter?.difficulty && filter.difficulty.trim() !== '' && filter.difficulty.toLowerCase() !== 'all') {
    candidates = candidates.filter(
      (q) => q.difficulty.toLowerCase() === filter.difficulty!.trim().toLowerCase(),
    )
  }

  if (candidates.length === 0) {
    const hasDomain = Boolean(filter?.domain && filter.domain.trim() !== '' && filter.domain.toLowerCase() !== 'all')
    const hasDiff = Boolean(filter?.difficulty && filter.difficulty.trim() !== '' && filter.difficulty.toLowerCase() !== 'all')

    let errorMsg = 'No unused questions remain matching the selected criteria. Please adjust your global domain or difficulty settings.'
    if (hasDomain && hasDiff) {
      errorMsg = `No unused questions remain matching domain "${filter!.domain}" and difficulty "${filter!.difficulty!.toUpperCase()}". Please adjust your global domain or difficulty settings.`
    } else if (hasDiff) {
      errorMsg = `No unused ${filter!.difficulty!.toUpperCase()} questions remain. Please adjust your global domain or difficulty settings.`
    } else if (hasDomain) {
      errorMsg = `No unused questions remain in domain "${filter!.domain}". Please adjust your global domain or difficulty settings.`
    }

    return {
      success: false,
      error: errorMsg,
      remainingCount: unused.length,
    }
  }

  const index = Math.floor(randomSource() * candidates.length)
  const selected = candidates[index]!

  return {
    success: true,
    question: selected,
  }
}

/**
 * Extracts all unique available domains from the loaded question bank.
 */
export function getAvailableDomains(bank: QuestionBankState): string[] {
  const domains = new Set<string>()
  for (const q of bank.questions) {
    if (q.domain) {
      domains.add(q.domain)
    }
  }
  return Array.from(domains).sort()
}

/**
 * Returns remaining unused count and total count matching given domain/difficulty filter.
 */
export function getFilterCounts(
  bank: QuestionBankState,
  filter?: QuestionFilter,
): { remaining: number; total: number } {
  let matchedTotal = bank.questions
  if (filter?.domain && filter.domain.toLowerCase() !== 'all') {
    matchedTotal = matchedTotal.filter((q) => q.domain.toLowerCase() === filter.domain!.toLowerCase())
  }
  if (filter?.difficulty && filter.difficulty.toLowerCase() !== 'all') {
    matchedTotal = matchedTotal.filter((q) => q.difficulty.toLowerCase() === filter.difficulty!.toLowerCase())
  }

  const unused = getUnusedQuestions(bank)
  let matchedUnused = unused
  if (filter?.domain && filter.domain.toLowerCase() !== 'all') {
    matchedUnused = matchedUnused.filter((q) => q.domain.toLowerCase() === filter.domain!.toLowerCase())
  }
  if (filter?.difficulty && filter.difficulty.toLowerCase() !== 'all') {
    matchedUnused = matchedUnused.filter((q) => q.difficulty.toLowerCase() === filter.difficulty!.toLowerCase())
  }

  return {
    remaining: matchedUnused.length,
    total: matchedTotal.length,
  }
}

/**
 * Returns counts of unused questions by difficulty.
 */
export function getRemainingDifficultyCounts(bank: QuestionBankState): Record<string, number> {
  const unused = getUnusedQuestions(bank)
  const counts: Record<string, number> = { easy: 0, medium: 0, hard: 0, all: unused.length }
  for (const q of unused) {
    const diff = q.difficulty.toLowerCase()
    counts[diff] = (counts[diff] ?? 0) + 1
  }
  return counts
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
 * IMPORTANT: In LMS 4.0, a question is ONLY marked as used AFTER it has been displayed
 * to the audience. Staging a question in PreQuestion, changing/re-picking it before display,
 * or skipping a turn/question before display does NOT mark the question as used.
 */
export function deriveUsedQuestionIdsFromState(state: {
  eventHistory: readonly { type: string; payload?: Record<string, unknown> }[]
  currentTurn?: {
    currentQuestionId?: QuestionId | null
    secondQuestionId?: QuestionId | null
    activeQuestionIndex?: number
    questionRevealed?: boolean
  } | null
}): string[] {
  const ids = new Set<string>()

  // 1. From event history: ONLY events where the question was actually displayed/revealed to the audience or answered
  for (const event of state.eventHistory) {
    if (!event.payload) continue

    const typeLower = (event.type || '').toLowerCase()
    const isDisplayOrAnswerEvent =
      typeLower === 'question_revealed' ||
      typeLower === 'question_answered' ||
      typeLower === 'question_passed' ||
      typeLower === 'pass_question' ||
      typeLower === 'second_chance' ||
      typeLower === 'second_chance_granted'

    if (isDisplayOrAnswerEvent) {
      if (typeof event.payload.questionId === 'string' && event.payload.questionId) {
        ids.add(event.payload.questionId)
      }
      if (typeof event.payload.chosenQuestionId === 'string' && event.payload.chosenQuestionId) {
        ids.add(event.payload.chosenQuestionId)
      }
      if (typeof event.payload.firstQuestionId === 'string' && event.payload.firstQuestionId) {
        ids.add(event.payload.firstQuestionId)
      }
      if (typeof event.payload.secondQuestionId === 'string' && event.payload.secondQuestionId) {
        ids.add(event.payload.secondQuestionId)
      }
    }
  }

  // 2. From current active turn: the currently assigned/staged question(s) are held in-use while the turn is active
  if (state.currentTurn?.currentQuestionId) {
    ids.add(state.currentTurn.currentQuestionId)
  }
  if (state.currentTurn?.secondQuestionId) {
    ids.add(state.currentTurn.secondQuestionId)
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
    currentTurn?: {
      currentQuestionId?: QuestionId | null
      secondQuestionId?: QuestionId | null
      activeQuestionIndex?: number
      questionRevealed?: boolean
    } | null
  },
): QuestionBankState {
  const stateUsedIds = deriveUsedQuestionIdsFromState(state)
  return {
    ...bank,
    usedQuestionIds: stateUsedIds,
  }
}


