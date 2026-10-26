/**
 * Round 2 State Manager Hook
 *
 * Implements the lifecycle of Round 2:
 * 5 teams with 1,000 points -> Show Question -> Enter Bids -> Start Timer -> Time Up
 * -> Enter Chosen Options -> Submit (Add if correct, deduct if wrong) -> Leaderboard -> Continue.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import {
  type Round2State,
  type Round2Team,
  type Round2Question,
  type ChosenOption,
  type OptionLetter,
  type Round2HistoryEntry,
  type Round2TeamResult,
  isRound2TeamOut,
  isMemberEliminated,
} from './types'
import {
  loadUnifiedQuestionBank,
  getAllUsedQuestionIds,
  recordRound2UsedQuestionIds,
  syncRound1StateToSharedTracker,
} from '../questions/cross-round-tracker'
import { loadActiveGame } from '../persistence/indexed-db'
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
      if (Array.isArray(parsed) && parsed.length > 0) {
        return defaultNames.map((defName, idx) => {
          const t = parsed[idx]
          if (t) {
            const tName = t.name || defName
            const members = Array.isArray(t.members) && t.members.length > 0
              ? t.members.slice(0, 4)
              : [`${tName} - Member 1`, `${tName} - Member 2`, `${tName} - Member 3`, `${tName} - Member 4`]
            const eliminatedMembers: string[] = Array.isArray(t.eliminatedMembers) ? t.eliminatedMembers : []
            const isEliminated = Boolean(
              t.isEliminated ||
              (members.length > 0 && members.every((m: string) => isMemberEliminated(eliminatedMembers, m)))
            )
            return {
              id: t.id || `r2_team_${idx + 1}`,
              name: tName,
              members,
              eliminatedMembers,
              isEliminated,
              score: 1000,
              currentBid: 0,
              chosenOption: null,
              isCorrect: null,
              lastDelta: null,
              color: TEAM_COLORS[idx % TEAM_COLORS.length]!,
            }
          }
          return {
            id: `r2_team_${idx + 1}`,
            name: defName,
            members: [
              `${defName} - Member 1`,
              `${defName} - Member 2`,
              `${defName} - Member 3`,
              `${defName} - Member 4`,
            ],
            eliminatedMembers: [],
            isEliminated: false,
            score: 1000,
            currentBid: 0,
            chosenOption: null,
            isCorrect: null,
            lastDelta: null,
            color: TEAM_COLORS[idx % TEAM_COLORS.length]!,
          }
        })
      }
    }
  } catch {
    // Ignore fallback to defaults
  }

  return defaultNames.map((name, idx) => ({
    id: `r2_team_${idx + 1}`,
    name,
    members: [`${name} - Member 1`, `${name} - Member 2`, `${name} - Member 3`, `${name} - Member 4`],
    eliminatedMembers: [],
    isEliminated: false,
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
  const bank = loadUnifiedQuestionBank()
  const crossUsed = getAllUsedQuestionIds()
  const allUsed = new Set<string>([...usedIds, ...crossUsed])

  let pool = bank.questions.filter((q) => !allUsed.has(q.id))

  if (domain !== 'all') {
    const filtered = pool.filter((q) => q.domain === domain)
    if (filtered.length > 0) pool = filtered
  }
  if (difficulty !== 'all') {
    const filtered = pool.filter((q) => q.difficulty === difficulty)
    if (filtered.length > 0) pool = filtered
  }

  // Fallback: If no unused questions in filtered domain/difficulty, check any unused in the bank
  if (pool.length === 0) {
    const anyUnused = bank.questions.filter((q) => !allUsed.has(q.id))
    if (anyUnused.length > 0) {
      pool = anyUnused
    } else {
      // True exhaustion: only reset as last resort if all questions across bank were exhausted
      pool = bank.questions
    }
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
    const allUsed = getAllUsedQuestionIds()
    const firstQ = pickNextQuestion(allUsed)
    if (firstQ) {
      recordRound2UsedQuestionIds([firstQ.id])
    }
    return {
      roundNumber: 1,
      phase: 'ENTER_BIDS',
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

  // Check IndexedDB on mount to ensure any Round 1 questions in persistence are imported
  useEffect(() => {
    let active = true
    loadActiveGame()
      .then((res) => {
        if (!active || !res.success || !res.record?.state) return
        const r1Used = syncRound1StateToSharedTracker(res.record.state)
        setState((prev) => {
          if (prev.currentQuestion && r1Used.includes(prev.currentQuestion.id)) {
            const nextQ = pickNextQuestion(
              prev.usedQuestionIds,
              prev.selectedDomain,
              prev.selectedDifficulty,
            )
            if (nextQ) {
              recordRound2UsedQuestionIds([nextQ.id])
              return {
                ...prev,
                currentQuestion: nextQ,
                usedQuestionIds: [...prev.usedQuestionIds, nextQ.id],
              }
            }
          }
          return prev
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Save to localStorage on state change with debounce to eliminate typing lag
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      } catch (e) {
        console.warn('Failed to save Round 2 state:', e)
      }
    }, 200)
    return () => clearTimeout(timer)
  }, [state])

  // Timer interval handling
  useEffect(() => {
    const isTimerActivePhase =
      state.phase === 'QUESTION_ACTIVE' ||
      state.phase === 'SOLVING_TIMER' ||
      state.phase === 'TIMER_RUNNING' ||
      state.phase === 'QUESTION_READING_TIMER'

    if (state.timerStatus === 'running' && isTimerActivePhase) {
      timerRef.current = setInterval(() => {
        setState((prev) => {
          if (prev.timerRemainingSeconds <= 1) {
            if (timerRef.current) clearInterval(timerRef.current)

            // When timer hits 0, mark expired so the 2-second Time's Up popup triggers
            return {
              ...prev,
              timerRemainingSeconds: 0,
              timerStatus: 'expired',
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
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        if (isRound2TeamOut(t)) return { ...t, currentBid: 0 }
        return { ...t, currentBid: Math.max(0, bid) }
      }),
    }))
  }, [])

  const eliminateMember = useCallback((teamId: string, memberName: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        const trimmed = memberName.trim()
        const norm = trimmed.toLowerCase()
        const existing = (t.eliminatedMembers || []).filter((em) => em.trim().toLowerCase() !== norm)
        const updatedElim = [...existing, trimmed]
        const validMembers = (t.members || []).filter((m) => m && m.trim().length > 0)
        const allOut =
          validMembers.length > 0 &&
          validMembers.every((m) => isMemberEliminated(updatedElim, m))
        return {
          ...t,
          eliminatedMembers: updatedElim,
          isEliminated: allOut ? true : Boolean(t.isEliminated),
          currentBid: allOut ? 0 : t.currentBid,
          chosenOption: allOut ? null : t.chosenOption,
        }
      }),
    }))
  }, [])

  const toggleMemberElimination = useCallback((teamId: string, memberName: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        const trimmed = memberName.trim()
        const norm = trimmed.toLowerCase()
        const isCurrentlyElim = isMemberEliminated(t.eliminatedMembers, trimmed)
        let updatedElim: string[]
        if (isCurrentlyElim) {
          updatedElim = (t.eliminatedMembers || []).filter((em) => em.trim().toLowerCase() !== norm)
        } else {
          updatedElim = [...(t.eliminatedMembers || []), trimmed]
        }
        const validMembers = (t.members || []).filter((m) => m && m.trim().length > 0)
        const allOut =
          validMembers.length > 0 &&
          validMembers.every((m) => isMemberEliminated(updatedElim, m))
        return {
          ...t,
          eliminatedMembers: updatedElim,
          isEliminated: allOut ? true : (isCurrentlyElim ? false : Boolean(t.isEliminated)),
          currentBid: allOut ? 0 : t.currentBid,
          chosenOption: allOut ? null : t.chosenOption,
        }
      }),
    }))
  }, [])

  const toggleTeamElimination = useCallback((teamId: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        const newStatus = !isRound2TeamOut(t)
        return {
          ...t,
          isEliminated: newStatus,
          eliminatedMembers: newStatus ? (t.members ? [...t.members] : []) : [],
          currentBid: newStatus ? 0 : t.currentBid,
          chosenOption: newStatus ? null : t.chosenOption,
        }
      }),
    }))
  }, [])

  const setTeamName = useCallback((teamId: string, name: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => (t.id === teamId ? { ...t, name } : t)),
    }))
  }, [])

  const setTeamMemberName = useCallback((teamId: string, memberIndex: number, memberName: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        const currentMembers = t.members && t.members.length > 0
          ? [...t.members]
          : [`${t.name} - Member 1`, `${t.name} - Member 2`, `${t.name} - Member 3`, `${t.name} - Member 4`]
        currentMembers[memberIndex] = memberName
        return { ...t, members: currentMembers }
      }),
    }))
  }, [])

  const setTeamRoster = useCallback((teamId: string, teamName: string, members: string[], eliminatedMembers?: string[]) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        const elim = eliminatedMembers !== undefined ? eliminatedMembers : (t.eliminatedMembers ?? [])
        const valid = members.filter((m) => m && m.trim().length > 0)
        const allOut = valid.length > 0 && valid.every((m) => elim.includes(m))
        return {
          ...t,
          name: teamName,
          members,
          eliminatedMembers: elim,
          isEliminated: allOut ? true : (t.isEliminated && allOut),
          currentBid: allOut ? 0 : t.currentBid,
        }
      }),
    }))
  }, [])

  const setAllTeams = useCallback((teams: Round2Team[]) => {
    setState((prev) => ({
      ...prev,
      teams,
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
      phase: 'QUESTION_ACTIVE',
      timerRemainingSeconds: prev.timerTotalSeconds,
      timerStatus: 'running',
    }))
  }, [])

  const hideQuestion = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    setState((prev) => ({
      ...prev,
      questionRevealed: false,
      phase: 'ENTER_BIDS',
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
      questionRevealed: true,
      phase: 'QUESTION_ACTIVE',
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
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t
        if (isRound2TeamOut(t)) return { ...t, chosenOption: null }
        return { ...t, chosenOption: option }
      }),
    }))
  }, [])

  const revealAnswersAndCalculateScores = useCallback(() => {
    setState((prev) => {
      if (!prev.currentQuestion) return prev
      if (prev.teams.some((t) => t.isCorrect !== null)) return prev

      const correct = prev.currentQuestion.correctOption
      const teamResults: Round2TeamResult[] = []

      const updatedTeams = prev.teams.map((t) => {
        if (isRound2TeamOut(t)) {
          teamResults.push({
            teamId: t.id,
            teamName: t.name,
            bid: 0,
            chosenOption: null,
            isCorrect: false,
            scoreBefore: t.score,
            scoreAfter: t.score,
            delta: 0,
          })
          return {
            ...t,
            currentBid: 0,
            chosenOption: null,
            isCorrect: null,
            lastDelta: 0,
          }
        }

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
      if (nextQ) {
        recordRound2UsedQuestionIds([nextQ.id])
      }

      const resetTeams = prev.teams.map((t) => ({
        ...t,
        currentBid: 0,
        chosenOption: null,
        isCorrect: null,
      }))

      return {
        ...prev,
        roundNumber: prev.roundNumber + 1,
        phase: 'ENTER_BIDS',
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
      if (nextQ) {
        recordRound2UsedQuestionIds([nextQ.id])
      }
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
      if (nextQ) {
        recordRound2UsedQuestionIds([nextQ.id])
      }
      return {
        ...prev,
        currentQuestion: nextQ ?? prev.currentQuestion,
        usedQuestionIds: nextQ ? [...prev.usedQuestionIds, nextQ.id] : prev.usedQuestionIds,
      }
    })
  }, [])

  const resetRound2 = useCallback(() => {
    const teams = createInitialTeams()
    const allUsed = getAllUsedQuestionIds()
    const firstQ = pickNextQuestion(allUsed)
    if (firstQ) {
      recordRound2UsedQuestionIds([firstQ.id])
    }
    const fresh: Round2State = {
      roundNumber: 1,
      phase: 'ENTER_BIDS',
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
    setTeamMemberName,
    setTeamRoster,
    setAllTeams,
    setTimerDuration,
    addTimerSeconds,
    startTimer,
    pauseTimer,
    resumeTimer,
    skipToAnswerEntry,
    setTeamChosenOption,
    eliminateMember,
    toggleMemberElimination,
    toggleTeamElimination,
    submitAnswersAndCalculateScores,
    revealAnswersAndCalculateScores,
    proceedToLeaderboard,
    proceedToNextRound,
    changeQuestionFilter,
    swapCurrentQuestion,
    resetRound2,
  }
}
