/**
 * Bundled Question Bank
 *
 * Automatically loads and parses the default question bank CSV bundled with the application.
 * The CSV can be swapped with the final competition question bank without code changes to the dashboard.
 */

import bundledCSV from '../../LMS_4.0_Combined_Question_Bank.csv?raw'
import { parseQuestionCSV } from './csv-parser'
import {
  createQuestionBankState,
  loadQuestions,
  type QuestionBankState,
} from './question-bank'

/**
 * Returns the raw bundled CSV text.
 */
export function getBundledQuestionBankCSV(): string {
  return bundledCSV
}

/**
 * Parses and returns the initial QuestionBankState from the bundled CSV.
 */
export function loadBundledQuestionBank(): QuestionBankState {
  const result = parseQuestionCSV(bundledCSV)
  if (result.success) {
    return loadQuestions(result.questions)
  }
  console.error('Failed to parse bundled question bank CSV:', result.errors)
  return createQuestionBankState()
}
