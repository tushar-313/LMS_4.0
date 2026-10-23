/**
 * Round 2 — Bidding & Points Arena Types
 *
 * TantraFiesta '26 — Elevate, IIIT Nagpur
 *
 * Flow:
 * 1. 5 Teams start with 1,000 points initially.
 * 2. Show Question to all teams.
 * 3. Organiser enters the points bid by each team.
 * 4. Organiser starts the timer.
 * 5. Time's up -> New screen to enter the option chosen by each team.
 * 6. Submit -> Add bidded points if correct, deduct bidded points if wrong.
 * 7. Display Leaderboard -> Continue to next question.
 */

export type OptionLetter = 'A' | 'B' | 'C' | 'D'

export interface Round2Option {
  readonly label: OptionLetter
  readonly text: string
}

export interface Round2Question {
  readonly id: string
  readonly questionText: string
  readonly options: readonly Round2Option[]
  readonly correctOption: OptionLetter
  readonly explanation?: string
  readonly domain?: string
  readonly difficulty?: string
}

export type ChosenOption = OptionLetter | 'PASS' | null

export interface Round2Team {
  readonly id: string
  readonly name: string
  readonly score: number
  readonly currentBid: number
  readonly chosenOption: ChosenOption
  readonly isCorrect: boolean | null
  readonly lastDelta: number | null
  readonly color: string
}

export type Round2Phase =
  | 'QUESTION_READING_TIMER' // 1. Question displayed with timer (teams see question, no options)
  | 'ENTER_BIDS'             // 2. Screen opens for host to enter points bid by each team
  | 'SOLVING_TIMER'          // 3. Options A, B, C, D revealed with 2nd solving timer
  | 'ANSWER_ENTRY'           // 4. Time up; host inputs option chosen by each team
  | 'LEADERBOARD'            // 5. Scores calculated; live leaderboard displayed
  | 'QUESTION_BIDDING'       // Compatibility alias for QUESTION_READING_TIMER
  | 'TIMER_RUNNING'          // Compatibility alias for SOLVING_TIMER

export interface Round2TeamResult {
  readonly teamId: string
  readonly teamName: string
  readonly bid: number
  readonly chosenOption: ChosenOption
  readonly isCorrect: boolean
  readonly scoreBefore: number
  readonly scoreAfter: number
  readonly delta: number
}

export interface Round2HistoryEntry {
  readonly roundNumber: number
  readonly timestamp: string
  readonly question: Round2Question
  readonly teamResults: readonly Round2TeamResult[]
}

export interface Round2State {
  readonly roundNumber: number
  readonly phase: Round2Phase
  readonly questionRevealed: boolean
  readonly teams: readonly Round2Team[]
  readonly currentQuestion: Round2Question | null
  readonly timerTotalSeconds: number
  readonly timerRemainingSeconds: number
  readonly timerStatus: 'idle' | 'running' | 'paused' | 'expired'
  readonly usedQuestionIds: readonly string[]
  readonly history: readonly Round2HistoryEntry[]
  readonly selectedDomain: string
  readonly selectedDifficulty: string
}
