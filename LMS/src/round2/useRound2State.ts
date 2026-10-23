/**
 * Round 2 State Manager Hook
 *
 * Implements the lifecycle of Round 2:
 * 5 teams with 1,000 points -> Show Question -> Enter Bids -> Start Timer -> Time Up
 * -> Enter Chosen Options -> Submit (Add if correct, deduct if wrong) -> Leaderboard -> Continue.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import type {
  Round2State,
  Round2Team,
  Round2Question,
  ChosenOption,
  OptionLetter,
  Round2HistoryEntry,
  Round2TeamResult,
} from './types'
import { loadBundledQuestionBank } from '../questions/bundled-question-bank'
import type { ParsedQuestion } from '../questions/csv-parser'

const STORAGE_KEY = 'lms4_round2_state'

const TEAM_COLORS = [
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Pink / Rose
  '#8b5cf6', // Violet
]

export function createInitialTeams(): Round2Team[] {
  // Check if Round 1 has qualified team names stored
  const defaultNames = ['Team 1', 'Team 2', 'Team 3', 'Team 4', 'Team 5']
  try {
    const rawR1 = localStorage.getItem('lms4_round1_qualified_teams')
    if (rawR1) {
      const parsed = JSON.parse(rawR1)
      if (Array.isArray(parsed) && parsed.length >= 5) {
        return parsed.slice(0, 5).map((t, idx) => ({
          id: t.id || `r2_team_${idx + 1}`,
          name: t.name || defaultNames[idx]!,
          score: 1000,
          currentBid: 0,
          chosenOption: null,
          isCorrect: null,
          lastDelta: null,
          color: TEAM_COLORS[idx % TEAM_COLORS.length]!,
        }))
      }
    }
  } catch {
    // Ignore fallback to defaults
  }

  return defaultNames.map((name, idx) => ({
    id: `r2_team_${idx + 1}`,
    name,
    score: 1000,
    currentBid: 0,
    chosenOption: null,
    isCorrect: null,
    lastDelta: null,
    color: TEAM_COLORS[idx % TEAM_COLORS.length]!,
  }))
}

export function convertParsedToRound2Question(pq: ParsedQuestion): Round2Question {
  const letters: OptionLetter[] = ['A', 'B', 'C', 'D']
  const options = pq.options.map((optText, idx) => ({
    label: (letters[idx] || 'A') as OptionLetter,
    text: optText,
  }))

  const rawCorrect = (pq.correctAnswer || '').trim()
  let correctOption: OptionLetter = 'A'

  if (['A', 'B', 'C', 'D'].includes(rawCorrect.toUpperCase())) {
    correctOption = rawCorrect.toUpperCase() as OptionLetter
  } else {
    const idx = pq.options.findIndex(
      (opt) => opt.trim().toLowerCase() === rawCorrect.toLowerCase(),
    )
    if (idx >= 0 && letters[idx]) {
      correctOption = letters[idx]!
    }
  }

  return {
    id: pq.id,
    questionText: pq.questionText,
    options,
    correctOption,
    explanation: pq.explanation,
    domain: pq.domain,
    difficulty: pq.difficulty,
  }
}

export function pickNextQuestion(
  usedIds: readonly string[],
  domain: string = 'all',
  difficulty: string = 'all',
): Round2Question | null {
  const bank = loadBundledQuestionBank()
  let pool = bank.questions.filter((q) => !usedIds.includes(q.id))

  if (domain !== 'all') {
    const filtered = pool.filter((q) => q.domain === domain)
    if (filtered.length > 0) pool = filtered
  }
  if (difficulty !== 'all') {
    const filtered = pool.filter((q) => q.difficulty === difficulty)
    if (filtered.length > 0) pool = filtered
  }

  if (pool.length === 0) {
    // Fallback: reset pool if all used
    pool = bank.questions
  }

  if (pool.length === 0) return null

  const randomIdx = Math.floor(Math.random() * pool.length)
  const chosen = pool[randomIdx]!
  return convertParsedToRound2Question(chosen)
}

export function useRound2State() {
  const [state, setState] = useState<Round2State>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as Round2State
        if (parsed.teams && parsed.teams.length === 5) {
          return parsed
        }
      }
    } catch {
      // Fallback
    }

    const teams = createInitialTeams()
    const firstQ = pickNextQuestion([])
    return {
      roundNumber: 1,
      phase: 'QUESTION_READING_TIMER',
      questionRevealed: false,
      teams,
      currentQuestion: firstQ,
      timerTotalSeconds: 30,
      timerRemainingSeconds: 30,
      timerStatus: 'idle',
      usedQuestionIds: firstQ ? [firstQ.id] : [],
      history: [],
      selectedDomain: 'all',
      selectedDifficulty: 'all',
    }
  })

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Save to localStorage on state change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch (e) {
      console.warn('Failed to save Round 2 state:', e)
    }
  }, [state])

  // Timer interval handling
  useEffect(() => {
    const isTimerActivePhase =
      state.phase === 'QUESTION_READING_TIMER' ||
      state.phase === 'QUESTION_BIDDING' ||
      state.phase === 'SOLVING_TIMER' ||
      state.phase === 'TIMER_RUNNING'

    if (state.timerStatus === 'running' && isTimerActivePhase) {
      timerRef.current = setInterval(() => {
        setState((prev) => {
          if (prev.timerRemainingSeconds <= 1) {
            if (timerRef.current) clearInterval(timerRef.current)

            // If question reading timer expires -> Advance to ENTER_BIDS
            if (prev.phase === 'QUESTION_READING_TIMER' || prev.phase === 'QUESTION_BIDDING') {
              return {
                ...prev,
                timerRemainingSeconds: 0,
                timerStatus: 'idle',
                phase: 'ENTER_BIDS',
              }
            }

            // If solving timer expires -> Advance to ANSWER_ENTRY
            return {
              ...prev,
              timerRemainingSeconds: 0,
              timerStatus: 'expired',
              phase: 'ANSWER_ENTRY',
            }
          }
          return {
            ...prev,
            timerRemainingSeconds: prev.timerRemainingSeconds - 1,
          }
        })
      }, 1000)
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [state.timerStatus, state.phase])

  // ─── Actions ──────────────────────────────────────────────────────────────

  const setTeamBid = useCallback((teamId: string, bid: number) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => (t.id === teamId ? { ...t, currentBid: Math.max(0, bid) } : t)),
    }))
  }, [])

  const setTeamName = useCallback((teamId: string, name: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => (t.id === teamId ? { ...t, name } : t)),
    }))
  }, [])

  const setTimerDuration = useCallback((seconds: number) => {
    setState((prev) => ({
      ...prev,
      timerTotalSeconds: seconds,
      timerRemainingSeconds: seconds,
    }))
  }, [])

  const addTimerSeconds = useCallback((extraSec: number = 60) => {
    setState((prev) => ({
      ...prev,
      timerTotalSeconds: prev.timerTotalSeconds + extraSec,
      timerRemainingSeconds: prev.timerRemainingSeconds + extraSec,
    }))
  }, [])

  const displayQuestion = useCallback(() => {
    setState((prev) => ({
      ...prev,
      questionRevealed: true,
      phase: 'QUESTION_READING_TIMER',
      timerRemainingSeconds: prev.timerTotalSeconds,
      timerStatus: 'running',
    }))
  }, [])

  const hideQuestion = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    setState((prev) => ({
      ...prev,
      questionRevealed: false,
      timerStatus: 'idle',
      timerRemainingSeconds: prev.timerTotalSeconds,
    }))
  }, [])

  const proceedToEnterBids = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    setState((prev) => ({
      ...prev,
      phase: 'ENTER_BIDS',
      timerStatus: 'idle',
    }))
  }, [])

  const startSolvingTimer = useCallback(() => {
    setState((prev) => ({
      ...prev,
      phase: 'SOLVING_TIMER',
      timerRemainingSeconds: prev.timerTotalSeconds,
      timerStatus: 'running',
    }))
  }, [])

  // startTimer acts as alias to startSolvingTimer
  const startTimer = useCallback(() => {
    startSolvingTimer()
  }, [startSolvingTimer])

  const pauseTimer = useCallback(() => {
    setState((prev) => ({
      ...prev,
      timerStatus: 'paused',
    }))
  }, [])

  const resumeTimer = useCallback(() => {
    setState((prev) => ({
      ...prev,
      timerStatus: 'running',
    }))
  }, [])

  const skipToAnswerEntry = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    setState((prev) => ({
      ...prev,
      timerStatus: 'expired',
      phase: 'ANSWER_ENTRY',
    }))
  }, [])

  const setTeamChosenOption = useCallback((teamId: string, option: ChosenOption) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => (t.id === teamId ? { ...t, chosenOption: option } : t)),
    }))
  }, [])

  const revealAnswersAndCalculateScores = useCallback(() => {
    setState((prev) => {
      if (!prev.currentQuestion) return prev
      if (prev.teams.some((t) => t.isCorrect !== null)) return prev

      const correct = prev.currentQuestion.correctOption
      const teamResults: Round2TeamResult[] = []

      const updatedTeams = prev.teams.map((t) => {
        const isCorrect = t.chosenOption === correct
        // If correct: add bidded points; if wrong or pass: deduct bidded points
        const delta = isCorrect ? t.currentBid : -t.currentBid
        const scoreAfter = t.score + delta

        teamResults.push({
          teamId: t.id,
          teamName: t.name,
          bid: t.currentBid,
          chosenOption: t.chosenOption,
          isCorrect,
          scoreBefore: t.score,
          scoreAfter,
          delta,
        })

        return {
          ...t,
          score: scoreAfter,
          isCorrect,
          lastDelta: delta,
        }
      })

      const newHistoryEntry: Round2HistoryEntry = {
        roundNumber: prev.roundNumber,
        timestamp: new Date().toISOString(),
        question: prev.currentQuestion,
        teamResults,
      }

      return {
        ...prev,
        teams: updatedTeams,
        history: [...prev.history, newHistoryEntry],
      }
    })
  }, [])

  const proceedToLeaderboard = useCallback(() => {
    setState((prev) => ({
      ...prev,
      phase: 'LEADERBOARD',
    }))
  }, [])

  const submitAnswersAndCalculateScores = useCallback(() => {
    revealAnswersAndCalculateScores()
  }, [revealAnswersAndCalculateScores])

  const proceedToNextRound = useCallback(() => {
    setState((prev) => {
      const nextQ = pickNextQuestion(
        prev.usedQuestionIds,
        prev.selectedDomain,
        prev.selectedDifficulty,
      )

      const resetTeams = prev.teams.map((t) => ({
        ...t,
        currentBid: 0,
        chosenOption: null,
        isCorrect: null,
      }))

      return {
        ...prev,
        roundNumber: prev.roundNumber + 1,
        phase: 'QUESTION_READING_TIMER',
        questionRevealed: false,
        teams: resetTeams,
        currentQuestion: nextQ,
        timerRemainingSeconds: prev.timerTotalSeconds,
        timerStatus: 'idle',
        usedQuestionIds: nextQ ? [...prev.usedQuestionIds, nextQ.id] : prev.usedQuestionIds,
      }
    })
  }, [])

  const changeQuestionFilter = useCallback((domain: string, difficulty: string) => {
    setState((prev) => {
      const nextQ = pickNextQuestion(prev.usedQuestionIds, domain, difficulty)
      return {
        ...prev,
        selectedDomain: domain,
        selectedDifficulty: difficulty,
        currentQuestion: nextQ ?? prev.currentQuestion,
        usedQuestionIds: nextQ ? [...prev.usedQuestionIds, nextQ.id] : prev.usedQuestionIds,
      }
    })
  }, [])

  const swapCurrentQuestion = useCallback(() => {
    setState((prev) => {
      const nextQ = pickNextQuestion(
        prev.usedQuestionIds,
        prev.selectedDomain,
        prev.selectedDifficulty,
      )
      return {
        ...prev,
        currentQuestion: nextQ ?? prev.currentQuestion,
        usedQuestionIds: nextQ ? [...prev.usedQuestionIds, nextQ.id] : prev.usedQuestionIds,
      }
    })
  }, [])

  const resetRound2 = useCallback(() => {
    const teams = createInitialTeams()
    const firstQ = pickNextQuestion([])
    const fresh: Round2State = {
      roundNumber: 1,
      phase: 'QUESTION_READING_TIMER',
      questionRevealed: false,
      teams,
      currentQuestion: firstQ,
      timerTotalSeconds: 30,
      timerRemainingSeconds: 30,
      timerStatus: 'idle',
      usedQuestionIds: firstQ ? [firstQ.id] : [],
      history: [],
      selectedDomain: 'all',
      selectedDifficulty: 'all',
    }
    setState(fresh)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
    } catch {
      // Ignore
    }
  }, [])

  return {
    state,
    displayQuestion,
    hideQuestion,
    proceedToEnterBids,
    startSolvingTimer,
    setTeamBid,
    setTeamName,
    setTimerDuration,
    addTimerSeconds,
    startTimer,
    pauseTimer,
    resumeTimer,
    skipToAnswerEntry,
    setTeamChosenOption,
    submitAnswersAndCalculateScores,
    revealAnswersAndCalculateScores,
    proceedToLeaderboard,
    proceedToNextRound,
    changeQuestionFilter,
    swapCurrentQuestion,
    resetRound2,
  }
}
