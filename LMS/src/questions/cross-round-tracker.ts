/**
 * Cross-Round Question Tracker & Bank Deduplication Service
 *
 * Ensures that Round 1 and Round 2 share the same unified question bank
 * and that NO question used in Round 1 is ever repeated in Round 2 (and vice versa).
 */

import type { ParsedQuestion } from './csv-parser'
import {
  type QuestionBankState,
  loadQuestions,
  deriveUsedQuestionIdsFromState,
} from './question-bank'
import { loadBundledQuestionBank } from './bundled-question-bank'

export const ROUND1_USED_KEY = 'lms4_round1_used_questions'
export const ROUND2_USED_KEY = 'lms4_round2_used_questions'
export const CUSTOM_QUESTIONS_KEY = 'lms4_custom_questions'

function getStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage
  }
  return null
}

function safeGetArray(key: string): string[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    }
  } catch (e) {
    console.warn(`[CrossRoundTracker] Failed to read ${key}:`, e)
  }
  return []
}

function safeSetArray(key: string, items: string[]): void {
  const storage = getStorage()
  if (!storage) return
  try {
    const unique = Array.from(new Set(items))
    storage.setItem(key, JSON.stringify(unique))
  } catch (e) {
    console.warn(`[CrossRoundTracker] Failed to write ${key}:`, e)
  }
}

/**
 * Returns all question IDs that have been used in Round 1.
 */
export function getRound1UsedQuestionIds(): string[] {
  return safeGetArray(ROUND1_USED_KEY)
}

/**
 * Records question IDs as used in Round 1.
 */
export function recordRound1UsedQuestionIds(ids: readonly string[]): void {
  if (!ids || ids.length === 0) return
  const existing = safeGetArray(ROUND1_USED_KEY)
  const combined = Array.from(new Set([...existing, ...ids]))
  safeSetArray(ROUND1_USED_KEY, combined)
}

/**
 * Returns all question IDs that have been used in Round 2.
 */
export function getRound2UsedQuestionIds(): string[] {
  const ids = new Set<string>(safeGetArray(ROUND2_USED_KEY))
  // Also check if Round 2 state in localStorage has used questions
  const storage = getStorage()
  if (storage) {
    try {
      const raw = storage.getItem('lms4_round2_state')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed?.usedQuestionIds)) {
          parsed.usedQuestionIds.forEach((id: unknown) => {
            if (typeof id === 'string' && id.trim().length > 0) ids.add(id)
          })
        }
      }
    } catch {}
  }
  return Array.from(ids)
}

/**
 * Records question IDs as used in Round 2.
 */
export function recordRound2UsedQuestionIds(ids: readonly string[]): void {
  if (!ids || ids.length === 0) return
  const existing = safeGetArray(ROUND2_USED_KEY)
  const combined = Array.from(new Set([...existing, ...ids]))
  safeSetArray(ROUND2_USED_KEY, combined)
}

/**
 * Returns the combined set of all question IDs used across Round 1 and Round 2.
 * Any question in this list MUST NOT be selected or repeated in either round.
 */
export function getAllUsedQuestionIds(): string[] {
  const r1 = getRound1UsedQuestionIds()
  const r2 = getRound2UsedQuestionIds()
  return Array.from(new Set([...r1, ...r2]))
}

/**
 * Returns any custom questions added by the host.
 */
export function getSharedCustomQuestions(): ParsedQuestion[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(CUSTOM_QUESTIONS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
    }
  } catch (e) {
    console.warn('[CrossRoundTracker] Failed to read custom questions:', e)
  }
  return []
}

/**
 * Saves a custom question so both Round 1 and Round 2 can access it.
 */
export function saveSharedCustomQuestion(question: ParsedQuestion): void {
  const storage = getStorage()
  if (!storage) return
  try {
    const existing = getSharedCustomQuestions()
    const filtered = existing.filter((q) => q.id !== question.id)
    storage.setItem(CUSTOM_QUESTIONS_KEY, JSON.stringify([question, ...filtered]))
  } catch (e) {
    console.warn('[CrossRoundTracker] Failed to save custom question:', e)
  }
}

/**
 * Loads the unified question bank containing:
 * 1. All bundled competition questions
 * 2. Any custom questions added across rounds
 * 3. Initialized with all cross-round used question IDs
 */
export function loadUnifiedQuestionBank(): QuestionBankState {
  const bundled = loadBundledQuestionBank()
  const custom = getSharedCustomQuestions()

  let allQuestions = bundled.questions
  if (custom.length > 0) {
    const customIds = new Set(custom.map((q) => q.id))
    allQuestions = [...custom, ...bundled.questions.filter((q) => !customIds.has(q.id))]
  }

  const bank = loadQuestions(allQuestions)
  const allUsed = getAllUsedQuestionIds()

  return {
    ...bank,
    usedQuestionIds: Array.from(new Set([...bank.usedQuestionIds, ...allUsed])),
  }
}

/**
 * Syncs Round 1 used questions from a Round 1 GameState object (including event history).
 */
export function syncRound1StateToSharedTracker(state: {
  eventHistory: readonly { type: string; payload?: Record<string, unknown> }[]
  currentTurn?: { currentQuestionId?: string | null } | null
}): string[] {
  const usedIds = deriveUsedQuestionIdsFromState(state as any)
  recordRound1UsedQuestionIds(usedIds)
  return usedIds
}

/**
 * Clears shared question tracking (used for tests or fresh tournament resets).
 */
export function clearSharedQuestionTracking(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(ROUND1_USED_KEY)
    storage.removeItem(ROUND2_USED_KEY)
    storage.removeItem(CUSTOM_QUESTIONS_KEY)
  } catch {}
}
