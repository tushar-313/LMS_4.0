/**
 * CSV Parser for LMS 4.0 Question Bank
 *
 * Parses CSV files with the exact column order:
 * Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
 *
 * No extra columns (ID, Round, Source, etc.) are required or expected.
 * Validates each row and reports malformed rows clearly.
 */

import type { QuestionId } from '../engine/types'
import { QuestionDifficulty, QuestionDomain } from '../engine/types'
import { createQuestionId } from '../engine/id-factory'

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ParsedQuestion {
  /** Runtime-generated ID (not from CSV) */
  readonly id: QuestionId
  /** CSV "Name" column */
  readonly name: string
  readonly domain: QuestionDomain
  readonly difficulty: QuestionDifficulty
  readonly questionText: string
  readonly options: readonly string[]
  readonly correctAnswer: string
  readonly explanation: string
}

export interface CSVParseResult {
  readonly success: boolean
  readonly questions: ParsedQuestion[]
  readonly errors: CSVRowError[]
  readonly totalRows: number
  readonly validRows: number
}

export interface CSVRowError {
  readonly row: number
  readonly message: string
  readonly rawContent?: string
}

// ─── CSV Column Mapping ─────────────────────────────────────────────────────

const EXPECTED_HEADERS = [
  'Name',
  'Domain',
  'Difficulty',
  'Question',
  'Option1',
  'Option2',
  'Option3',
  'Option4',
  'Correct Answer',
  'Explanation',
] as const

const EXPECTED_COLUMN_COUNT = EXPECTED_HEADERS.length

// ─── Domain & Difficulty Mapping ────────────────────────────────────────────

const DOMAIN_MAP: Record<string, QuestionDomain> = {
  'ai/ml': QuestionDomain.AIML,
  'ai_ml': QuestionDomain.AIML,
  'aiml': QuestionDomain.AIML,
  'ai ml': QuestionDomain.AIML,
  'web dev': QuestionDomain.WebDev,
  'web_dev': QuestionDomain.WebDev,
  'webdev': QuestionDomain.WebDev,
  'web development': QuestionDomain.WebDev,
  'cp/dsa': QuestionDomain.CPDSA,
  'cp_dsa': QuestionDomain.CPDSA,
  'cpdsa': QuestionDomain.CPDSA,
  'cp dsa': QuestionDomain.CPDSA,
  'web3': QuestionDomain.Web3,
  'tech trivia': QuestionDomain.TechTrivia,
  'tech_trivia': QuestionDomain.TechTrivia,
  'techtrivia': QuestionDomain.TechTrivia,
  'cybersecurity': QuestionDomain.Cybersecurity,
  'cybersec': QuestionDomain.Cybersecurity,
  'cbs': QuestionDomain.Cybersecurity,
  'cyber security': QuestionDomain.Cybersecurity,
  'cyber_security': QuestionDomain.Cybersecurity,
  'cyber': QuestionDomain.Cybersecurity,
}

const DIFFICULTY_MAP: Record<string, QuestionDifficulty> = {
  'easy': QuestionDifficulty.Easy,
  'medium': QuestionDifficulty.Medium,
  'hard': QuestionDifficulty.Hard,
}

// ─── Stable Runtime ID Generator ───────────────────────────────────────────

export function computeStableQuestionId(name: string, questionText: string): string {
  let hash = 0
  const str = `${name.trim().toLowerCase()}|${questionText.trim().toLowerCase()}`
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash |= 0
  }
  return `q-${Math.abs(hash).toString(36)}`
}

// ─── CSV Line Parser (handles quoted fields) ────────────────────────────────

export function parseCSVLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]!
    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"'
          i++ // skip escaped quote
        } else {
          inQuotes = false
        }
      } else {
        current += char
      }
    } else {
      if (char === '"') {
        inQuotes = true
      } else if (char === ',') {
        fields.push(current.trim())
        current = ''
      } else {
        current += char
      }
    }
  }
  fields.push(current.trim())
  return fields
}

// ─── Main Parser ────────────────────────────────────────────────────────────

export function parseQuestionCSV(csvContent: string): CSVParseResult {
  const errors: CSVRowError[] = []
  const questions: ParsedQuestion[] = []

  if (!csvContent || csvContent.trim().length === 0) {
    return {
      success: false,
      questions: [],
      errors: [{ row: 0, message: 'CSV content is empty.' }],
      totalRows: 0,
      validRows: 0,
    }
  }

  const lines = csvContent.split(/\r?\n/).filter((line) => line.trim().length > 0)

  if (lines.length === 0) {
    return {
      success: false,
      questions: [],
      errors: [{ row: 0, message: 'CSV content is empty after trimming.' }],
      totalRows: 0,
      validRows: 0,
    }
  }

  // Parse and validate header
  const headerFields = parseCSVLine(lines[0]!)
  const headerNormalized = headerFields.map((h) => h.toLowerCase().trim().replace(/^\ufeff/, ''))
  const expectedNormalized = EXPECTED_HEADERS.map((h) => h.toLowerCase())

  // Check that headers match (order matters)
  const VALID_FIRST_COL = ['name', 'sr no', 'sr. no', 'srno', 'sr_no', 'id', '#']
  let headersValid = true
  if (headerFields.length !== EXPECTED_COLUMN_COUNT) {
    errors.push({
      row: 1,
      message: `Expected ${EXPECTED_COLUMN_COUNT} columns (${EXPECTED_HEADERS.join(',')}), but found ${headerFields.length} columns.`,
      rawContent: lines[0],
    })
    headersValid = false
  } else {
    for (let i = 0; i < EXPECTED_COLUMN_COUNT; i++) {
      if (i === 0) {
        if (!VALID_FIRST_COL.includes(headerNormalized[0]!)) {
          errors.push({
            row: 1,
            message: `Column 1 header should be "Name" or "Sr No" but found "${headerFields[0]}".`,
            rawContent: lines[0],
          })
          headersValid = false
        }
      } else if (headerNormalized[i] !== expectedNormalized[i]) {
        errors.push({
          row: 1,
          message: `Column ${i + 1} header should be "${EXPECTED_HEADERS[i]}" but found "${headerFields[i]}".`,
          rawContent: lines[0],
        })
        headersValid = false
      }
    }
  }

  if (!headersValid) {
    return {
      success: false,
      questions: [],
      errors,
      totalRows: lines.length - 1,
      validRows: 0,
    }
  }

  // Parse data rows
  const dataRows = lines.slice(1)

  for (let i = 0; i < dataRows.length; i++) {
    const rowNum = i + 2 // 1-based, accounting for header
    const line = dataRows[i]!
    const fields = parseCSVLine(line)

    if (fields.length !== EXPECTED_COLUMN_COUNT) {
      errors.push({
        row: rowNum,
        message: `Expected ${EXPECTED_COLUMN_COUNT} fields but found ${fields.length}.`,
        rawContent: line,
      })
      continue
    }

    const [name, domainRaw, difficultyRaw, questionText, opt1, opt2, opt3, opt4, correctAnswer, explanation] = fields as [
      string, string, string, string, string, string, string, string, string, string
    ]

    // Validate non-empty required fields
    const rowErrors: string[] = []

    if (!name) rowErrors.push('Name is empty')
    if (!domainRaw) rowErrors.push('Domain is empty')
    if (!difficultyRaw) rowErrors.push('Difficulty is empty')
    if (!questionText) rowErrors.push('Question is empty')
    if (!opt1) rowErrors.push('Option1 is empty')
    if (!opt2) rowErrors.push('Option2 is empty')
    if (!opt3) rowErrors.push('Option3 is empty')
    if (!opt4) rowErrors.push('Option4 is empty')
    if (!correctAnswer) rowErrors.push('Correct Answer is empty')
    if (!explanation) rowErrors.push('Explanation is empty')

    // Validate domain
    const domain = DOMAIN_MAP[domainRaw.toLowerCase().trim()]
    if (!domain && domainRaw) {
      rowErrors.push(`Unknown domain "${domainRaw}". Expected one of: AI/ML, Web Dev, CP/DSA, Web3, Tech Trivia, Cybersecurity (cbs)`)
    }

    // Validate difficulty
    const difficulty = DIFFICULTY_MAP[difficultyRaw.toLowerCase().trim()]
    if (!difficulty && difficultyRaw) {
      rowErrors.push(`Unknown difficulty "${difficultyRaw}". Expected: Easy, Medium, Hard`)
    }

    // Validate correct answer matches one of the options
    const options = [opt1, opt2, opt3, opt4]
    if (correctAnswer && !options.includes(correctAnswer)) {
      rowErrors.push(
        `Correct Answer "${correctAnswer}" does not match any of the 4 options: "${opt1}", "${opt2}", "${opt3}", "${opt4}"`,
      )
    }

    if (rowErrors.length > 0) {
      errors.push({
        row: rowNum,
        message: rowErrors.join('; '),
        rawContent: line,
      })
      continue
    }

    // Generate stable runtime ID from question content so references persist across reloads
    const stableId = computeStableQuestionId(name, questionText)
    questions.push({
      id: createQuestionId(stableId),
      name,
      domain: domain!,
      difficulty: difficulty!,
      questionText,
      options: [opt1, opt2, opt3, opt4],
      correctAnswer,
      explanation,
    })
  }

  return {
    success: questions.length > 0,
    questions,
    errors,
    totalRows: dataRows.length,
    validRows: questions.length,
  }
}
