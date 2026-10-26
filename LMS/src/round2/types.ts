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
  readonly members?: readonly string[]
  readonly eliminatedMembers?: readonly string[]
  readonly isEliminated?: boolean
  readonly score: number
  readonly currentBid: number
  readonly chosenOption: ChosenOption
  readonly isCorrect: boolean | null
  readonly lastDelta: number | null
  readonly color: string
}

export function isMemberEliminated(
  eliminatedMembers: readonly string[] | undefined,
  memberName: string,
): boolean {
  if (!eliminatedMembers || !memberName) return false
  const target = memberName.trim().toLowerCase()
  return eliminatedMembers.some((em) => em && em.trim().toLowerCase() === target)
}

export function isRound2TeamOut(team: Round2Team): boolean {
  if (team.isEliminated) return true
  const validMembers = (team.members || []).filter((m) => m && m.trim().length > 0)
  if (validMembers.length === 0) {
    return Boolean(team.isEliminated)
  }
  return validMembers.every((m) => isMemberEliminated(team.eliminatedMembers, m))
}

export type Round2Phase =
  | 'ENTER_BIDS'             // 1. Before question: teams place bids without seeing question
  | 'QUESTION_ACTIVE'        // 2. Question displayed WITH options A, B, C, D and timer (as in Round 1)
  | 'ANSWER_ENTRY'           // 3. Time up: host selects options chosen by each team and locks answers
  | 'LEADERBOARD'            // 4. Scores updated; live leaderboard displayed
  // Compatibility aliases
  | 'QUESTION_READING_TIMER'
  | 'SOLVING_TIMER'
  | 'QUESTION_BIDDING'
  | 'TIMER_RUNNING'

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
