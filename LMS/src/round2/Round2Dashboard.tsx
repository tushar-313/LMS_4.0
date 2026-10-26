/**
 * Round 2 — Bidding & Points Arena Dashboard
 *
 * TantraFiesta '26 — Elevate, IIIT Nagpur
 * Route: /round2
 *
 * Visual & Functional Design:
 * - Styled identically to Round 1 (clean slate-50/white theme, crisp typography, clean cards).
 * - Identical organizer controls (domain 'd:', difficulty 'l:', timer 't:', +60s, swap question).
 * - 5 Teams with 1,000 points baseline initial score.
 * - Step 1: Question displayed with A, B, C, D cards; Host enters points bid by each team.
 * - Step 2: Timer starts (with pause/resume, +60s, time's up alert).
 * - Step 3: Answer entry (host inputs chosen option for each team; live preview of +/- points).
 * - Step 4: Live Leaderboard (clean podium rankings, score changes, recap, and next question).
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useRound2State } from './useRound2State'
import { type OptionLetter, isRound2TeamOut, isMemberEliminated } from './types'
import { timerAudio } from '../dashboard/timer-audio'
import { WheelSection } from '../dashboard/WheelSection'
import {
  GamePhase,
  TurnPhase,
  TimerStatus,
  QuestionDomain,
  QuestionDifficulty,
  TeamStatus,
  MemberStatus,
} from '../engine/types'
import type { GameState, Team, TeamId, MemberId } from '../engine/types'

const DOMAIN_OPTIONS = [
  { id: 'all', code: 'all', label: 'All Domains' },
  { id: 'cp_dsa', code: 'cd', label: 'CP / DSA' },
  { id: 'ai_ml', code: 'am', label: 'AI / ML' },
  { id: 'tech_trivia', code: 'tt', label: 'Tech Trivia' },
  { id: 'web_dev', code: 'wd', label: 'Web Dev' },
  { id: 'web3', code: 'wt', label: 'Web3' },
  { id: 'cbs', code: 'cbs', label: 'CBS (Cybersec)' },
]

const DIFFICULTY_OPTIONS = [
  { id: 'all', code: 'all', label: 'All Difficulties' },
  { id: 'easy', code: 'e', label: 'Easy' },
  { id: 'medium', code: 'm', label: 'Medium' },
  { id: 'hard', code: 'h', label: 'Hard' },
]

const TIMER_OPTIONS = [
  { seconds: 10, label: '10s' },
  { seconds: 15, label: '15s' },
  { seconds: 20, label: '20s' },
  { seconds: 30, label: '30s' },
  { seconds: 45, label: '45s' },
  { seconds: 60, label: '60s' },
  { seconds: 90, label: '90s' },
  { seconds: 120, label: '120s' },
]

interface Round2TopTimerBannerProps {
  remainingSeconds: number
  timerStatus: 'idle' | 'running' | 'paused' | 'expired'
  fallbackSeconds?: number
  onPause?: () => void
  onResume?: () => void
  onAddSeconds?: (seconds: number) => void
  statusBadgeText?: string
  disabled?: boolean
  timeUpCountdown?: number | null
}

/**
 * TopTimerBanner identical in style, typography and responsiveness to Round 1
 */
const Round2TopTimerBanner: React.FC<Round2TopTimerBannerProps> = ({
  remainingSeconds,
  timerStatus,
  onPause,
  onResume,
  disabled,
  timeUpCountdown,
}) => {
  const isRunning = timerStatus === 'running'
  const isPaused = timerStatus === 'paused'
  const isTimeUpCounting = typeof timeUpCountdown === 'number'
  const isExpired = timerStatus === 'expired' || (isRunning && remainingSeconds === 0) || isTimeUpCounting

  let colorClasses = 'bg-emerald-50 border-emerald-400 text-emerald-800'
  if (isExpired) {
    colorClasses = 'bg-red-600 border-red-700 text-white animate-pulse shadow-md'
  } else if (remainingSeconds <= 5) {
    colorClasses = 'bg-red-50 border-red-400 text-red-600'
  } else if (remainingSeconds <= 15) {
    colorClasses = 'bg-amber-50 border-amber-400 text-amber-700'
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <div
        className={`px-3.5 sm:px-4 py-1 sm:py-1.5 rounded-xl border-2 shadow-xs flex items-center gap-2 transition-all ${colorClasses}`}
      >
        <span className="text-base sm:text-lg select-none">⏱️</span>
        <span className="font-mono font-black text-xl sm:text-2xl md:text-3xl tracking-tight">
          {remainingSeconds}s
        </span>
        {(isExpired || isPaused || isTimeUpCounting) && (
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/70 border border-current/20 text-slate-900">
            {isTimeUpCounting
              ? `TIME'S UP • ${timeUpCountdown}s`
              : (isExpired ? 'EXPIRED' : 'PAUSED')}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {isRunning && onPause && (
          <button
            type="button"
            disabled={disabled}
            onClick={onPause}
            className="px-3.5 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
            title="Pause Timer"
          >
            <span>⏸</span> Pause
          </button>
        )}
        {isPaused && onResume && (
          <button
            type="button"
            disabled={disabled}
            onClick={onResume}
            className="px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
            title="Resume Timer"
          >
            <span>▶</span> Resume
          </button>
        )}
      </div>
    </div>
  )
}

export interface Round2DashboardProps {
  initialRosterConfig?: boolean
}

export const Round2Dashboard: React.FC<Round2DashboardProps> = ({
  initialRosterConfig = true,
}) => {
  const {
    state,
    displayQuestion,
    hideQuestion,
    setTeamBid,
    setTeamName,
    setTeamMemberName,
    setTeamRoster,
    setTimerDuration,
    addTimerSeconds,
    pauseTimer,
    resumeTimer,
    skipToAnswerEntry,
    setTeamChosenOption,
    eliminateMember,
    toggleMemberElimination,
    toggleTeamElimination,
    revealAnswersAndCalculateScores,
    proceedToLeaderboard,
    proceedToNextRound,
    changeQuestionFilter,
    swapCurrentQuestion,
    resetRound2,
  } = useRound2State()

  const [isEditingRoster, setIsEditingRoster] = useState(initialRosterConfig)
  const [showConfidentialAnswer, setShowConfidentialAnswer] = useState(false)
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false)
  const [isControlsExpanded, setIsControlsExpanded] = useState(false)
  const [isFullScreen, setIsFullScreen] = useState(false)
  const [activeWheelTeamId, setActiveWheelTeamId] = useState<string | null>(null)
  const [eliminatedInThisRound, setEliminatedInThisRound] = useState<Record<string, string>>({})
  const controlsRef = useRef<HTMLDivElement>(null)

  const handleStartRoundFromRoster = useCallback(() => {
    setIsEditingRoster(false)
    setIsFullScreen(true)
    try {
      if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    } catch {}
  }, [])

  // Automatically collapse controls when clicking anywhere outside
  useEffect(() => {
    if (!isControlsExpanded) return

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (controlsRef.current && !controlsRef.current.contains(event.target as Node)) {
        setIsControlsExpanded(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [isControlsExpanded])

  const handleImportRound1Teams = useCallback(() => {
    try {
      const rawR1 = localStorage.getItem('lms4_round1_qualified_teams')
      if (rawR1) {
        const parsed = JSON.parse(rawR1)
        if (Array.isArray(parsed) && parsed.length > 0) {
          parsed.slice(0, 5).forEach((t, idx) => {
            const teamId = state.teams[idx]?.id || `r2_team_${idx + 1}`
            const teamName = t.name || `Team ${idx + 1}`
            const members = Array.isArray(t.members) && t.members.length > 0
              ? t.members.slice(0, 4)
              : [`${teamName} - Member 1`, `${teamName} - Member 2`, `${teamName} - Member 3`, `${teamName} - Member 4`]
            const eliminatedMembers = Array.isArray(t.eliminatedMembers) ? t.eliminatedMembers : []
            setTeamRoster(teamId, teamName, members, eliminatedMembers)
          })
        }
      }
    } catch (err) {
      console.error('Failed to import Round 1 teams:', err)
    }
  }, [state.teams, setTeamRoster])

  const handleResetRound2Roster = useCallback(() => {
    state.teams.forEach((t, idx) => {
      const defaultName = `Team ${idx + 1}`
      const defaultMembers = [
        `${defaultName} - Member 1`,
        `${defaultName} - Member 2`,
        `${defaultName} - Member 3`,
        `${defaultName} - Member 4`,
      ]
      setTeamRoster(t.id, defaultName, defaultMembers, [])
    })
  }, [state.teams, setTeamRoster])

  const toggleFullScreen = useCallback(() => {
    if (isFullScreen) {
      setIsFullScreen(false)
      try {
        if (typeof document !== 'undefined' && document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {})
        }
      } catch {}
    } else {
      setIsFullScreen(true)
      try {
        if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {})
        }
      } catch {}
    }
  }, [isFullScreen])

  // Native fullscreen & Esc key listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullScreen) {
        setIsFullScreen(false)
      }
    }
    const handleFsChange = () => {
      if (typeof document !== 'undefined') {
        if (!document.fullscreenElement && isFullScreen) {
          setIsFullScreen(false)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('fullscreenchange', handleFsChange)
    }
  }, [isFullScreen])

  const [timeUpCountdown, setTimeUpCountdown] = useState<number | null>(null)

  const {
    roundNumber,
    phase,
    teams,
    currentQuestion,
    timerTotalSeconds,
    timerRemainingSeconds,
    timerStatus,
    history,
    selectedDomain,
    selectedDifficulty,
  } = state

  // Sound effects: Audio countdown tone during final 5 seconds (5, 4, 3, 2, 1) matching Round 1
  useEffect(() => {
    const isQuestionPhase =
      phase === 'QUESTION_ACTIVE' ||
      phase === 'SOLVING_TIMER' ||
      phase === 'TIMER_RUNNING' ||
      phase === 'QUESTION_READING_TIMER'

    if (timerStatus === 'running' && isQuestionPhase && timerRemainingSeconds > 0) {
      timerAudio.tick(timerRemainingSeconds * 1000, true)
    } else {
      timerAudio.reset()
    }
  }, [phase, timerStatus, timerRemainingSeconds])

  // Track timer expiration in question phase to show 2-second Time's Up popup and sound buzzer
  useEffect(() => {
    const isQuestionPhase =
      phase === 'QUESTION_ACTIVE' ||
      phase === 'SOLVING_TIMER' ||
      phase === 'TIMER_RUNNING' ||
      phase === 'QUESTION_READING_TIMER'

    if (isQuestionPhase && timerStatus === 'expired' && timerRemainingSeconds === 0) {
      if (timeUpCountdown === null) {
        setTimeUpCountdown(2)
        timerAudio.playTimeUpBuzzer()
      }
    } else if (phase === 'ANSWER_ENTRY' || phase === 'LEADERBOARD' || phase === 'ENTER_BIDS') {
      if (timeUpCountdown !== null) {
        setTimeUpCountdown(null)
      }
    }
  }, [phase, timerStatus, timerRemainingSeconds, timeUpCountdown])

  // 2-second countdown ticker for Time's Up popup
  useEffect(() => {
    if (timeUpCountdown === null) return

    if (timeUpCountdown <= 0) {
      setTimeUpCountdown(null)
      skipToAnswerEntry()
      return
    }

    const timeout = setTimeout(() => {
      setTimeUpCountdown((prev) => (prev !== null ? prev - 1 : null))
    }, 1000)

    return () => clearTimeout(timeout)
  }, [timeUpCountdown, skipToAnswerEntry])

  const handleDisplayQuestion = useCallback(() => {
    timerAudio.initOrResume()
    setIsFullScreen(true)
    try {
      if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    } catch {}
    displayQuestion()
  }, [displayQuestion])

  const handleSkipToAnswerEntry = useCallback(() => {
    if (timeUpCountdown !== null) setTimeUpCountdown(null)
    timerAudio.playTimeUpBuzzer()
    skipToAnswerEntry()
  }, [timeUpCountdown, skipToAnswerEntry])

  const handleLockAnswers = useCallback(() => {
    timerAudio.initOrResume()
    revealAnswersAndCalculateScores()
    // Play celebratory chime if any team answered correctly, or error tone if none
    const anyCorrect = teams.some((t) => t.chosenOption === currentQuestion?.correctOption)
    if (anyCorrect) {
      timerAudio.playSuccessChime()
    } else {
      timerAudio.playErrorTone()
    }
  }, [revealAnswersAndCalculateScores, teams, currentQuestion])

  // Active (non-eliminated) teams
  const activeTeams = teams.filter((t) => !isRound2TeamOut(t))

  // Teams whose answer was incorrect on the current question
  const wrongTeams = teams.filter((t) => !isRound2TeamOut(t) && t.isCorrect === false)

  const teamsNeedingElimination = wrongTeams.filter((t) => {
    if (eliminatedInThisRound[t.id]) return false
    const validMembers = (t.members || []).filter((m) => m && m.trim().length > 0)
    const alive = validMembers.filter((m) => !isMemberEliminated(t.eliminatedMembers, m))
    return alive.length > 0
  })

  const wheelTeam = teams.find((t) => t.id === activeWheelTeamId) || null

  const synthTeam: Team | null = useMemo(() => {
    if (!wheelTeam) return null
    const validMembers =
      wheelTeam.members && wheelTeam.members.length > 0
        ? wheelTeam.members
        : [
            `${wheelTeam.name} - Member 1`,
            `${wheelTeam.name} - Member 2`,
            `${wheelTeam.name} - Member 3`,
            `${wheelTeam.name} - Member 4`,
          ]

    return {
      id: wheelTeam.id as TeamId,
      name: wheelTeam.name,
      members: validMembers.map((mName, mIdx) => ({
        id: `m_${wheelTeam.id}_${mIdx}` as MemberId,
        name: mName,
        teamId: wheelTeam.id as TeamId,
        status: isMemberEliminated(wheelTeam.eliminatedMembers, mName)
          ? MemberStatus.Eliminated
          : MemberStatus.Active,
        eliminationCount: isMemberEliminated(wheelTeam.eliminatedMembers, mName) ? 1 : 0,
        revivalCount: 0,
      })),
      status: isRound2TeamOut(wheelTeam) ? TeamStatus.Eliminated : TeamStatus.Active,
      eliminatedMemberCount: wheelTeam.eliminatedMembers?.length ?? 0,
      consecutiveWrongAnswers: 0,
      secondChanceAvailable: false,
    } as Team
  }, [wheelTeam])

  const synthState: GameState = useMemo(() => {
    return {
      gameId: `round2_q${roundNumber}`,
      phase: GamePhase.Round1,
      teams: synthTeam ? [synthTeam] : [],
      currentTurn: {
        turnNumber: roundNumber,
        activeTeamId: synthTeam?.id ?? ('none' as TeamId),
        phase: TurnPhase.QuestionActive,
        activeQuestionIndex: 1,
        questionState: {
          questionId: 'r2_q' as any,
          difficulty: QuestionDifficulty.Medium,
          domain: QuestionDomain.CPDSA,
          text: currentQuestion?.questionText ?? '',
          answer: currentQuestion?.correctOption ?? '',
          revealed: true,
          timeAllocatedSeconds: 30,
          timeRemainingSeconds: 0,
          timerStatus: TimerStatus.Expired,
        },
        isPassedTurn: false,
        secondChanceUsed: true,
      },
      settings: {} as any,
      usedQuestionIds: [],
    } as unknown as GameState
  }, [synthTeam, roundNumber, currentQuestion])

  const handleConfirmWheelElimination = useCallback(
    (memberId: string) => {
      if (!wheelTeam || !synthTeam) return
      const targetMember = synthTeam.members.find((m) => m.id === memberId)
      const memberName = targetMember ? targetMember.name : synthTeam.members[0]?.name
      if (memberName) {
        eliminateMember(wheelTeam.id, memberName)
        setEliminatedInThisRound((prev) => ({ ...prev, [wheelTeam.id]: memberName }))
      }
    },
    [wheelTeam, synthTeam, eliminateMember],
  )

  const handleNextWheelTeamOrDone = useCallback(() => {
    // Find next wrong team needing elimination
    const nextTeam = wrongTeams.find((t) => {
      if (t.id === activeWheelTeamId) return false
      if (eliminatedInThisRound[t.id]) return false
      const validMembers = (t.members || []).filter((m) => m && m.trim().length > 0)
      const alive = validMembers.filter((m) => !isMemberEliminated(t.eliminatedMembers, m))
      return alive.length > 0
    })

    if (nextTeam) {
      setActiveWheelTeamId(nextTeam.id)
    } else {
      setActiveWheelTeamId(null)
    }
  }, [wrongTeams, activeWheelTeamId, eliminatedInThisRound])

  const handleNoEliminationRound2 = useCallback(() => {
    if (!wheelTeam) return
    setEliminatedInThisRound((prev) => ({ ...prev, [wheelTeam.id]: 'NONE' }))
    handleNextWheelTeamOrDone()
  }, [wheelTeam, handleNextWheelTeamOrDone])

  const nextTeamWaiting = wrongTeams.find((t) => {
    if (t.id === activeWheelTeamId) return false
    if (eliminatedInThisRound[t.id]) return false
    const validMembers = (t.members || []).filter((m) => m && m.trim().length > 0)
    const alive = validMembers.filter((m) => !isMemberEliminated(t.eliminatedMembers, m))
    return alive.length > 0
  })

  const completeTurnButtonLabel = nextTeamWaiting
    ? `Next: ${nextTeamWaiting.name} Elimination →`
    : 'Done • Back to Dashboard →'

  const handleProceedToNextRound = useCallback(() => {
    setEliminatedInThisRound({})
    setActiveWheelTeamId(null)
    proceedToNextRound()
  }, [proceedToNextRound])

  // Sort teams for leaderboard: active teams by score descending first, eliminated teams at the bottom
  const sortedTeams = [...teams].sort((a, b) => {
    const aOut = isRound2TeamOut(a)
    const bOut = isRound2TeamOut(b)
    if (aOut && !bOut) return 1
    if (!aOut && bOut) return -1
    return b.score - a.score
  })

  const allBidsEntered = activeTeams.length > 0 && activeTeams.every((t) => t.currentBid > 0)
  const totalBiddedPoints = activeTeams.reduce((acc, t) => acc + t.currentBid, 0)
  const allAnswersSelected = activeTeams.length > 0
    ? activeTeams.every((t) => t.chosenOption !== null)
    : true

  if (isEditingRoster) {
    return (
      <div className="fixed inset-0 w-screen h-screen z-50 bg-slate-100 flex flex-col justify-between overflow-y-auto p-3 sm:p-5 lg:p-6 font-sans select-none animate-in fade-in duration-150">
        <div className="w-full max-w-[1550px] mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-4 sm:p-5 flex flex-col justify-between flex-1 min-h-0 space-y-4">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <a
                href="/"
                className="p-1.5 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all flex items-center gap-1 shadow-2xs"
                title="Return to Round 1 Dashboard"
              >
                <span>←</span>
                <span>Round 1</span>
              </a>
              <div>
                <span className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <span>👥</span> Configure 5 Team Names & Member Rosters (Round 2)
                </span>
                <p className="text-xs text-slate-600 mt-0.5">
                  Enter team names and all 4 members per team. Names appear during bidding, solving, answer verification, and leaderboard standings.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleImportRound1Teams}
                className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-300 rounded-lg text-xs font-bold shadow-2xs transition-colors cursor-pointer flex items-center gap-1"
                title="Import Qualified 5 Teams & Members from Round 1"
              >
                <span>📥</span> Import from Round 1
              </button>
              <button
                type="button"
                onClick={handleResetRound2Roster}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded-lg text-xs font-bold shadow-2xs transition-colors cursor-pointer flex items-center gap-1"
                title="Restore default team roster"
              >
                <span>⚡</span> Restore Defaults
              </button>
            </div>
          </div>

          {/* 5-Team Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 flex-1 min-h-0">
            {teams.map((t, idx) => {
              const isOut = isRound2TeamOut(t)
              return (
                <div
                  key={t.id}
                  className={`p-3.5 border rounded-xl space-y-2.5 shadow-2xs transition-all flex flex-col justify-between ${
                    isOut
                      ? 'bg-rose-50/40 border-rose-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Header: Team # & Eliminate button */}
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-black" style={{ color: t.color }}>
                          Team #{idx + 1}
                        </span>
                        {isOut && (
                          <span className="text-[9px] font-black uppercase text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded border border-rose-200">
                            OUT
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleTeamElimination(t.id)}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                          isOut
                            ? 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                        }`}
                        title={isOut ? 'Revive this team' : 'Eliminate this team'}
                      >
                        {isOut ? '↺ Revive Team' : '⛔ Eliminate Team'}
                      </button>
                    </div>

                    {/* Team Name */}
                    <div>
                      <label className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                        Team Name:
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          aria-label={`Team ${idx + 1} Name`}
                          value={t.name}
                          onChange={(e) => setTeamName(t.id, e.target.value)}
                          className="w-full px-2.5 py-1.5 pr-6 bg-slate-50 border border-slate-300 rounded text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                          placeholder={`Team ${idx + 1}`}
                        />
                        {Boolean(t.name) && (
                          <button
                            type="button"
                            onClick={() => setTeamName(t.id, '')}
                            className="absolute right-1.5 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer p-0.5 rounded hover:bg-slate-200"
                            title="Clear team name"
                            aria-label="Clear"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Members List */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] uppercase font-bold text-slate-400 block">
                          Members (4):
                        </label>
                        <span className="text-[9px] font-bold text-slate-400">
                          {t.eliminatedMembers?.length ?? 0}/4 out
                        </span>
                      </div>
                      {[0, 1, 2, 3].map((mIdx) => {
                        const memberName = t.members?.[mIdx] ?? ''
                        const isMOut = Boolean(memberName && isMemberEliminated(t.eliminatedMembers, memberName))
                        return (
                          <div key={mIdx} className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-400 font-mono w-3 shrink-0">
                              {mIdx + 1}
                            </span>
                            <div className="relative flex-1 flex items-center">
                              <input
                                type="text"
                                aria-label={`Team ${idx + 1} Member ${mIdx + 1}`}
                                value={memberName}
                                onChange={(e) => setTeamMemberName(t.id, mIdx, e.target.value)}
                                className={`w-full px-2 py-1 pr-5 border rounded text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs ${
                                  isMOut
                                    ? 'bg-rose-50/60 border-rose-200 text-rose-700 line-through'
                                    : 'bg-slate-50 border-slate-200 text-slate-700'
                                }`}
                                placeholder={`Member ${mIdx + 1}`}
                              />
                              {Boolean(memberName) && (
                                <button
                                  type="button"
                                  onClick={() => setTeamMemberName(t.id, mIdx, '')}
                                  className="absolute right-1 text-slate-400 hover:text-slate-700 text-[10px] font-bold cursor-pointer p-0.5 rounded hover:bg-slate-200"
                                  title="Clear member name"
                                  aria-label="Clear"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                            {Boolean(memberName) && (
                              <button
                                type="button"
                                onClick={() => toggleMemberElimination(t.id, memberName)}
                                className={`px-2 py-1 rounded text-[10px] font-bold border transition-all cursor-pointer shrink-0 ${
                                  isMOut
                                    ? 'bg-rose-100 text-rose-700 border-rose-300 hover:bg-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                }`}
                                title={isMOut ? `Revive ${memberName}` : `Eliminate ${memberName}`}
                              >
                                {isMOut ? '💀 Out' : '✓ Alive'}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Bottom Bar */}
          <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
            <span className="text-xs sm:text-sm text-slate-700 font-bold">
              5 participating teams configured with 1,000 baseline points each.
            </span>
            <button
              type="button"
              onClick={handleStartRoundFromRoster}
              className="px-7 py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm sm:text-base rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer ml-auto"
              title="Start Round 2 in Full Screen presentation mode"
              aria-label="Done • Start Round 2"
            >
              <span>🚀</span>
              <span>Start Round 2 →</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={
        isFullScreen
          ? 'fixed inset-0 w-screen h-screen max-h-screen z-50 bg-white text-slate-900 flex flex-col overflow-hidden font-sans select-none'
          : 'min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans select-none'
      }
    >
      {/* ─── Top Ribbon (Matches Round 1 Organizer Header, Hidden in Full Screen) ─── */}
      {!isFullScreen && (
        <header className="bg-white border-b border-slate-200 shadow-2xs sticky top-0 z-30 shrink-0 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            {/* Left: Branding & Round 1 Switch */}
            <div className="flex items-center gap-3">
              <a
                href="/"
                className="p-1.5 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all flex items-center gap-1 shadow-2xs"
                title="Return to Round 1 Dashboard"
              >
                <span>←</span>
                <span>Round 1</span>
              </a>

              <div className="h-4 w-px bg-slate-200" />

              <div className="flex items-center gap-2">
                <span className="text-lg">🎯</span>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-sm md:text-base font-black tracking-tight text-slate-900">
                      Round 2: Bidding Arena
                    </h1>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-black uppercase tracking-wider">
                      Question #{roundNumber}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Actions */}
            <div className="flex items-center gap-2">
              {/* Fullscreen Toggle */}
              <button
                type="button"
                onClick={toggleFullScreen}
                className="p-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all flex items-center gap-1 shadow-2xs cursor-pointer bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200"
                title="Enter Full Screen Presentation"
              >
                <span>⛶</span>
                <span>Full Screen</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLeaderboardModal(true)}
                className="p-1.5 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                title="View Live Leaderboard Anytime"
              >
                <span>🏆</span>
                <span>Leaderboard</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHistoryModal(true)}
                className="p-1.5 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                title="View History of Completed Rounds"
              >
                <span>📊</span>
                <span>History ({history.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setIsEditingRoster(true)}
                className={`p-1.5 px-2.5 rounded-lg text-xs font-bold transition-all border shadow-2xs ${
                  isEditingRoster
                    ? 'bg-indigo-600 text-white border-indigo-700'
                    : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300'
                }`}
                title="Edit Team Names & Member Rosters"
                aria-label="Edit Team Names & Member Rosters"
              >
                <span>👥</span>
                <span className="hidden sm:inline ml-1">Roster</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Reset Round 2? All team scores will reset to 1,000 points and history will be cleared.',
                    )
                  ) {
                    resetRound2()
                    setEliminatedInThisRound({})
                    setActiveWheelTeamId(null)
                    setIsEditingRoster(true)
                    setIsFullScreen(false)
                  }
                }}
                className="p-1.5 px-2.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-all border border-red-200"
                title="Reset Round 2 to Initial Baseline"
              >
                ↺ Reset
              </button>
            </div>
          </div>
        </header>
      )}

      {/* ─── Floating Exit Full Screen Button in Full Screen (Subtle & Unobtrusive) ─── */}
      {isFullScreen && (
        <button
          type="button"
          onClick={toggleFullScreen}
          aria-label="Exit Full Screen"
          className="fixed top-2 right-3 z-50 px-2 py-0.5 rounded-md bg-white/70 hover:bg-white text-slate-400 hover:text-slate-700 text-[11px] font-medium border border-slate-200/70 shadow-2xs backdrop-blur-xs transition-all flex items-center gap-1 cursor-pointer opacity-50 hover:opacity-100"
          title="Exit Full Screen (Esc)"
        >
          <span className="text-[10px]">⤓</span>
          <span>Exit Full Screen</span>
        </button>
      )}





      {/* ─── Main Viewport Area ─────────────────────────────────────────────── */}
      <main
        className={
          isFullScreen
            ? 'flex-1 min-h-0 w-full px-4 sm:px-8 py-2 flex flex-col justify-start gap-2 overflow-y-auto'
            : 'flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5 flex flex-col justify-start space-y-4'
        }
      >
        {/* Organizer Control Strip (Identical to Round 1) */}
        <div className="w-full">
          {!isControlsExpanded ? (
            <div className="flex items-center justify-start py-0.5">
              <button
                type="button"
                onClick={() => setIsControlsExpanded(true)}
                className="p-1 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white/90 hover:bg-slate-100 text-slate-500 hover:text-slate-800 shadow-2xs transition-all flex items-center cursor-pointer active:scale-95"
                title="Expand Controls"
                aria-label="Expand Controls"
              >
                <span className="text-[10px] leading-none text-slate-400">▼</span>
              </button>
            </div>
          ) : (
            <div
              ref={controlsRef}
              data-testid="r2-organizer-control-strip"
              className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-3.5 py-2 shadow-2xs animate-in fade-in duration-150"
            >
              {/* Left: Confidential Settings / Dropdowns */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsControlsExpanded(false)}
                  className="p-1.5 px-2.5 text-xs font-bold rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 transition-all flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95"
                  title="Collapse Controls"
                  aria-label="Collapse Controls"
                >
                  <span className="text-[10px] leading-none">▲</span>
                  <span>Collapse</span>
                </button>

                {/* Domain Dropdown: code words (all, cd, am, tt, wd, wt) */}
                <div className="flex items-center gap-1">
                  <label
                    htmlFor="r2-domain-select"
                    className="text-[10px] font-mono font-bold text-slate-400 select-none"
                    title="Domain (d)"
                  >
                    d:
                  </label>
                  <select
                    id="r2-domain-select"
                    aria-label="Domain:"
                    value={selectedDomain}
                    onChange={(e) => changeQuestionFilter(e.target.value, selectedDifficulty)}
                    className="text-[10px] md:text-[11px] font-mono font-bold uppercase bg-white hover:bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 shadow-2xs focus:ring-1 focus:ring-slate-400 focus:outline-none cursor-pointer transition-colors"
                    title="Domain (d): all, cd (CP/DSA), am (AI/ML), tt (Trivia), wd (Web Dev), wt (Web3), cbs (Cybersec)"
                  >
                    {DOMAIN_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.code}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Difficulty Dropdown: code words (all, e, m, h) */}
                <div className="flex items-center gap-1">
                  <label
                    htmlFor="r2-diff-select"
                    className="text-[10px] font-mono font-bold text-slate-400 select-none"
                    title="Difficulty (l)"
                  >
                    l:
                  </label>
                  <select
                    id="r2-diff-select"
                    aria-label="Difficulty:"
                    value={selectedDifficulty}
                    onChange={(e) => changeQuestionFilter(selectedDomain, e.target.value)}
                    className="text-[10px] md:text-[11px] font-mono font-bold uppercase bg-white hover:bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 shadow-2xs focus:ring-1 focus:ring-slate-400 focus:outline-none cursor-pointer transition-colors"
                    title="Difficulty (l): all, e (Easy), m (Medium), h (Hard)"
                  >
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.code}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Timer Dropdown */}
                <div className="flex items-center gap-1">
                  <label
                    htmlFor="r2-timer-select"
                    className="text-[10px] font-mono font-bold text-slate-400 select-none"
                    title="Timer (t)"
                  >
                    t:
                  </label>
                  <select
                    id="r2-timer-select"
                    aria-label="Timer:"
                    title="Question Timer Duration"
                    value={timerTotalSeconds}
                    onChange={(e) => setTimerDuration(Number(e.target.value))}
                    className="text-[10px] md:text-[11px] font-mono font-bold bg-white hover:bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 shadow-2xs focus:ring-1 focus:ring-slate-400 focus:outline-none cursor-pointer transition-colors"
                  >
                    {TIMER_OPTIONS.map((opt) => (
                      <option key={opt.seconds} value={opt.seconds}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => addTimerSeconds(60)}
                    className="px-1.5 py-0.5 text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded shadow-2xs transition-all cursor-pointer active:scale-95"
                    title="Add 60 seconds to timer (+60)"
                  >
                    +60s
                  </button>
                </div>
              </div>

              {/* Right: Swap question & at stake tally */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={swapCurrentQuestion}
                  className="px-2.5 py-1 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Draw a different random question"
                >
                  <span>🎲</span> Swap Question
                </button>

                <span className="text-xs text-slate-500 font-semibold hidden sm:inline">
                  At stake: <strong className="text-indigo-600">{totalBiddedPoints} pts</strong>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ─── PHASE 1: ENTER BIDS (BEFORE DISPLAYING QUESTION) ───────────────── */}
        {phase === 'ENTER_BIDS' && (
          <div
            className={
              isFullScreen
                ? 'flex-1 min-h-0 w-full max-w-7xl mx-auto flex flex-col justify-between py-2 gap-3'
                : 'space-y-4 max-w-7xl mx-auto w-full py-2'
            }
          >
            {/* Confidential Bidding Header - Compact / Small */}
            <div className="py-2 px-3 bg-white border border-slate-200 rounded-xl shadow-2xs text-center flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-black uppercase tracking-wider">
                  Question #{roundNumber} • Bidding Phase (Confidential / Hidden)
                </span>
              </div>
              <div className="text-xs font-bold">
                {allBidsEntered ? (
                  <span className="text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                    All 5 teams have bid ✓
                  </span>
                ) : (
                  <span className="text-amber-700 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
                    Enter bids to continue
                  </span>
                )}
              </div>
            </div>

            {/* 5-Team Bidding Panel */}
            <div
              className={
                isFullScreen
                  ? 'flex-1 min-h-0 flex flex-col justify-between bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs gap-3'
                  : 'bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4'
              }
            >
              {/* 5-Team Grid */}
              <div
                className={
                  isFullScreen
                    ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 flex-1 min-h-0'
                    : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5'
                }
              >
                {teams.map((team, idx) => {
                  const isOut = isRound2TeamOut(team)
                  const hasBid = team.currentBid > 0
                  return (
                    <div
                      key={team.id}
                      className={`flex flex-col justify-between p-4 sm:p-4.5 rounded-2xl border-2 transition-all ${
                        isFullScreen ? 'h-full' : ''
                      } ${
                        isOut
                          ? 'bg-slate-50/80 border-rose-200 opacity-60'
                          : hasBid
                          ? 'bg-indigo-50/50 border-indigo-400 shadow-sm'
                          : 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
                      }`}
                    >
                      <div>
                        {/* Team Name & Current Balance */}
                        <div className="flex items-center justify-between gap-1.5 pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs"
                              style={{ backgroundColor: team.color }}
                            />
                            <span className={`text-base sm:text-lg font-black truncate ${isOut ? 'line-through text-slate-500' : 'text-slate-900'}`} title={team.name}>
                              {team.name}
                            </span>
                          </div>
                          {isOut ? (
                            <span className="text-[10px] font-black uppercase text-rose-700 bg-rose-100 px-2 py-0.5 rounded border border-rose-200 shrink-0">
                              OUT
                            </span>
                          ) : (
                            <span className="text-xs font-mono font-bold text-slate-400 shrink-0">
                              #{idx + 1}
                            </span>
                          )}
                        </div>

                        {/* Members Chips row with elimination toggle */}
                        {team.members && team.members.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 py-2 border-b border-slate-100">
                            {team.members.map((m, mIdx) => {
                              const isMOut = isMemberEliminated(team.eliminatedMembers, m)
                              return (
                                <button
                                  key={mIdx}
                                  type="button"
                                  onClick={() => toggleMemberElimination(team.id, m)}
                                  className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1 ${
                                    isMOut
                                      ? 'bg-rose-50 text-rose-600 line-through border-rose-200 opacity-60'
                                      : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200 shadow-2xs'
                                  }`}
                                  title={`Click to ${isMOut ? 'revive' : 'eliminate'} ${m}`}
                                >
                                  <span>{isMOut ? '💀' : '👤'}</span>
                                  <span className="truncate max-w-[140px] sm:max-w-none">{m}</span>
                                </button>
                              )
                            })}
                          </div>
                        )}

                        <div className="py-2.5">
                          <span className="text-[10px] sm:text-[11px] uppercase font-extrabold text-slate-400 block tracking-wider">
                            Balance
                          </span>
                          <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                            {team.score.toLocaleString()} <span className="text-xs text-slate-500 font-bold">pts</span>
                          </span>
                        </div>
                      </div>

                      {/* Bid Section */}
                      {isOut ? (
                        <div className="space-y-2 pt-2 border-t border-slate-100 text-center">
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-black">
                            <span>⛔ TEAM OUT</span>
                            <span className="block text-[10px] font-medium text-rose-600 mt-0.5">
                              All members eliminated
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleTeamElimination(team.id)}
                            className="text-[10px] font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded px-2 py-1 shadow-2xs hover:bg-slate-50 cursor-pointer"
                          >
                            ↺ Revive Team
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2 pt-2.5 border-t border-slate-100">
                          <label className="text-xs font-black text-slate-700 block">
                            Bid Points:
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="50"
                            value={team.currentBid === 0 ? '' : team.currentBid}
                            placeholder="0"
                            onChange={(e) => setTeamBid(team.id, Number(e.target.value))}
                            className="w-full px-3 py-3 sm:py-3.5 bg-slate-50 hover:bg-white border-2 border-slate-300 focus:border-indigo-600 focus:bg-white rounded-xl text-2xl sm:text-3xl font-black text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-200 text-center shadow-xs transition-all"
                          />

                          {/* Quick Chips */}
                          <div className="grid grid-cols-4 gap-1 pt-1">
                            {[50, 100, 200, 500].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setTeamBid(team.id, (team.currentBid || 0) + preset)}
                                className="py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg border border-slate-200 transition-colors cursor-pointer"
                              >
                                +{preset}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center justify-between gap-1 pt-1">
                            <button
                              type="button"
                              onClick={() => setTeamBid(team.id, Math.max(100, team.score))}
                              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 px-1 cursor-pointer"
                            >
                              All-in
                            </button>
                            <button
                              type="button"
                              onClick={() => setTeamBid(team.id, 0)}
                              className="text-xs font-bold text-slate-400 hover:text-slate-600 px-1 cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Display Question & Start Timer Action */}
              <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                <span className="text-xs text-slate-500 font-semibold">
                  Total points at stake: <strong className="text-indigo-600 font-black">{totalBiddedPoints} pts</strong>
                </span>

                <button
                  type="button"
                  onClick={handleDisplayQuestion}
                  className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm md:text-base rounded-2xl shadow-lg transition-all flex items-center gap-2.5 cursor-pointer ml-auto hover:scale-[1.02]"
                >
                  <span className="text-lg">▶</span>
                  <span>Display Question & Start Timer →</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── PHASE 2: DISPLAY QUESTION WITH OPTIONS & TIMER (ROUND 1 STYLE) ─── */}
        {(phase === 'QUESTION_ACTIVE' ||
          phase === 'SOLVING_TIMER' ||
          phase === 'TIMER_RUNNING' ||
          phase === 'QUESTION_READING_TIMER' ||
          phase === 'QUESTION_BIDDING') && (
          <div
            className={
              isFullScreen
                ? 'w-full h-full flex-1 min-h-0 flex flex-col justify-between max-w-6xl mx-auto py-1 gap-2'
                : 'space-y-3 max-w-5xl mx-auto w-full py-1'
            }
          >
            {currentQuestion ? (
              <div
                className={
                  isFullScreen
                    ? 'flex-1 min-h-0 w-full flex flex-col justify-between py-1 text-center gap-2'
                    : 'p-4 sm:p-5 bg-white border border-slate-200 rounded-2xl shadow-xs text-center space-y-3'
                }
              >
                {/* Header Strip with Question #, Points, Centered Timer, and Hide Question */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 text-left shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-bold uppercase">
                      Question #{roundNumber}
                    </span>
                    <span className="text-xs font-bold text-indigo-600">
                      Bids Locked • {totalBiddedPoints} pts at stake
                    </span>
                  </div>

                  {/* Centered Timer Banner */}
                  <div className="flex items-center gap-2">
                    <Round2TopTimerBanner
                      remainingSeconds={timerRemainingSeconds}
                      timerStatus={timerStatus}
                      onPause={pauseTimer}
                      onResume={resumeTimer}
                      timeUpCountdown={timeUpCountdown}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={hideQuestion}
                    className="px-2 py-1 text-xs font-bold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg shadow-2xs transition-colors cursor-pointer"
                    title="Hide question"
                  >
                    Hide Question
                  </button>
                </div>

                {/* Centered Question Text (Auto-scaled to fit without scrolling) */}
                <div className="flex-shrink-0 my-auto py-1">
                  <h3
                    className={`font-black text-slate-900 leading-snug text-center tracking-tight max-w-5xl mx-auto ${
                      isFullScreen
                        ? 'text-xl sm:text-2xl md:text-3xl lg:text-4xl'
                        : 'text-lg sm:text-xl md:text-2xl lg:text-3xl max-w-4xl'
                    }`}
                  >
                    {currentQuestion.questionText}
                  </h3>
                </div>

                {/* 2x2 Option Cards Grid (Sized to fit perfectly in viewport) */}
                <div
                  className={`grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3 w-full mx-auto my-auto ${
                    isFullScreen ? 'max-w-5xl' : 'max-w-4xl'
                  }`}
                >
                  {currentQuestion.options.map((opt) => (
                    <div
                      key={opt.label}
                      className={`flex items-center text-left rounded-xl border-2 font-bold transition-all shadow-xs border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800 ${
                        isFullScreen ? 'p-3 sm:p-3.5 text-base sm:text-lg md:text-xl' : 'p-2.5 sm:p-3 text-sm sm:text-base md:text-lg'
                      }`}
                    >
                      <span
                        className={`flex-shrink-0 flex items-center justify-center rounded-lg border-2 font-black mr-3 bg-slate-100 text-slate-700 border-slate-300 shadow-2xs ${
                          isFullScreen ? 'w-8 h-8 sm:w-9 sm:h-9 text-sm sm:text-base' : 'w-7 h-7 sm:w-8 sm:h-8 text-xs sm:text-sm'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="flex-grow leading-relaxed">{opt.text}</span>
                    </div>
                  ))}
                </div>

                {/* Bottom Bar: Compact Team Bids + Time Up Action */}
                <div className="pt-2 border-t border-slate-100 shrink-0 flex flex-col sm:flex-row items-center justify-between gap-2">
                  {/* Bids quick strip */}
                  <div className="grid grid-cols-5 gap-1.5 flex-1 min-w-0">
                    {teams.map((t) => {
                      const isTOut = isRound2TeamOut(t)
                      return (
                        <div
                          key={t.id}
                          className={`p-1 px-1.5 rounded-lg text-left ${
                            isTOut ? 'bg-slate-100 border border-slate-200 opacity-50' : 'bg-slate-50 border border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                            <span className={`text-[10px] font-bold truncate ${isTOut ? 'line-through text-slate-500' : 'text-slate-700'}`}>
                              {t.name}
                            </span>
                            {isTOut && (
                              <span className="text-[8px] font-black uppercase text-rose-600 bg-rose-50 px-1 rounded">
                                OUT
                              </span>
                            )}
                          </div>
                          <span className={`text-[10px] font-extrabold block ${isTOut ? 'text-slate-400 italic' : 'text-indigo-600'}`}>
                            {isTOut ? 'Out (No bid)' : `Bid: ${t.currentBid} pts`}
                          </span>
                          {t.members && t.members.length > 0 && (
                            <span className="text-[9px] text-slate-400 block truncate" title={t.members.join(', ')}>
                              {t.members.join(', ')}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {/* Time Up / Enter Answers Action */}
                  <button
                    type="button"
                    onClick={handleSkipToAnswerEntry}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer hover:scale-[1.02] shrink-0"
                  >
                    <span>⏹</span>
                    <span>Time Up / Enter Answers Now →</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-12 text-center text-slate-500 font-bold bg-white rounded-2xl border border-slate-200 shadow-xs">
                No question loaded. Click &quot;Swap Question&quot; in controls above to draw one.
              </div>
            )}
          </div>
        )}

        {/* ─── PHASE 4: ANSWER ENTRY & INLINE REVEAL SCREEN ───────────────────── */}
        {phase === 'ANSWER_ENTRY' && (() => {
          const isResultsRevealed = teams.some((t) => t.isCorrect !== null)

          return (
            <div
              className={
                isFullScreen
                  ? 'space-y-4 max-w-7xl mx-auto w-full py-2'
                  : 'space-y-4 max-w-7xl mx-auto w-full py-2'
              }
            >
              {/* 5-Team Answer Adjudication Rows */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <h3 className="text-xs sm:text-sm font-black text-slate-600 uppercase tracking-wider">
                    {isResultsRevealed ? 'Team Outcomes & Score Updates:' : 'Select Option Chosen by Each Team:'}
                  </h3>
                  <div className="flex items-center gap-2">
                    {showConfidentialAnswer && !isResultsRevealed && (
                      <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs sm:text-sm font-black shadow-2xs">
                        Correct Answer: {currentQuestion?.correctOption}
                      </span>
                    )}
                    {!isResultsRevealed ? (
                      <button
                        type="button"
                        onClick={() => setShowConfidentialAnswer(!showConfidentialAnswer)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-bold text-slate-700 flex items-center gap-1.5 shadow-2xs cursor-pointer"
                      >
                        <span>👁</span>
                        <span>{showConfidentialAnswer ? 'Hide Correct Key' : 'Reveal Correct Key'}</span>
                      </button>
                    ) : (
                      <span className="px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs sm:text-sm font-black shadow-2xs">
                        Official Answer: Option {currentQuestion?.correctOption} ✓
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5">
                  {teams.map((team) => {
                    const isOut = isRound2TeamOut(team)
                    if (isOut) {
                      return (
                        <div
                          key={team.id}
                          className="p-4 sm:p-5 rounded-2xl border-2 border-slate-200 bg-slate-100/70 opacity-60 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3 min-w-[220px]">
                            <span
                              className="w-4 h-4 rounded-full shrink-0"
                              style={{ backgroundColor: team.color }}
                            />
                            <div>
                              <h4 className="text-base sm:text-lg font-black text-slate-700 line-through">{team.name}</h4>
                              <span className="text-xs sm:text-sm text-slate-400">
                                Balance: {team.score.toLocaleString()} pts • OUT
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="px-3 py-1 rounded-lg bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black uppercase">
                              ⛔ OUT (All Members Eliminated)
                            </span>
                          </div>
                          <div className="min-w-[160px] text-right">
                            <span className="text-xs sm:text-sm text-slate-400 italic">No score change</span>
                          </div>
                        </div>
                      )
                    }

                    const isSelected = team.chosenOption !== null

                    const rowBgStyle = isResultsRevealed
                      ? team.isCorrect
                        ? 'bg-emerald-50/80 border-emerald-300 shadow-xs ring-1 ring-emerald-200'
                        : 'bg-rose-50/80 border-rose-300 shadow-xs ring-1 ring-rose-200'
                      : 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'

                    return (
                      <div
                        key={team.id}
                        className={`p-4 sm:p-5 md:p-5.5 rounded-2xl border-2 transition-all flex flex-wrap items-center justify-between gap-4 ${rowBgStyle}`}
                      >
                        {/* Left: Team & Bid info */}
                        <div className="flex items-center gap-3 min-w-[240px]">
                          <span
                            className="w-4 h-4 rounded-full shrink-0 shadow-2xs"
                            style={{ backgroundColor: team.color }}
                          />
                          <div>
                            <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-900">{team.name}</h4>
                            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-500 mt-0.5">
                              <span>
                                Balance:{' '}
                                <strong className="text-slate-900 font-black">
                                  {team.score.toLocaleString()} pts
                                </strong>
                              </span>
                              {isResultsRevealed && (
                                <span
                                  className={`font-black text-xs sm:text-sm ${
                                    team.isCorrect ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  ({team.isCorrect ? `+${team.currentBid}` : `-${team.currentBid}`} pts)
                                </span>
                              )}
                              <span>•</span>
                              <span className="font-extrabold text-indigo-600">
                                Bid: {team.currentBid} pts
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Middle: Option Selector Buttons (A, B, C, D) */}
                        <div className="flex items-center gap-2 sm:gap-3">
                          {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((letter) => {
                            const isChosen = team.chosenOption === letter
                            let btnStyle = 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800 hover:border-slate-400'

                            if (isResultsRevealed) {
                              if (isChosen) {
                                btnStyle = team.isCorrect
                                  ? 'bg-emerald-600 border-emerald-700 text-white font-black shadow-md ring-4 ring-emerald-300 scale-105'
                                  : 'bg-red-600 border-red-700 text-white font-black shadow-md ring-4 ring-red-300 scale-105'
                              } else {
                                btnStyle = 'bg-slate-50 border-slate-200 text-slate-400 opacity-40'
                              }
                            } else if (isChosen) {
                              btnStyle = 'bg-indigo-600 border-indigo-700 text-white shadow-md ring-2 ring-indigo-300'
                            }

                            return (
                              <button
                                key={letter}
                                type="button"
                                disabled={isResultsRevealed}
                                onClick={() => setTeamChosenOption(team.id, letter)}
                                className={`w-11 h-11 sm:w-13 sm:h-13 rounded-xl font-black text-sm sm:text-base transition-all border-2 cursor-pointer active:scale-95 flex items-center justify-center gap-1 ${btnStyle}`}
                              >
                                <span>{letter}</span>
                                {isResultsRevealed && isChosen && (
                                  <span className="text-xs sm:text-sm leading-none">
                                    {team.isCorrect ? '✓' : '✕'}
                                  </span>
                                )}
                              </button>
                            )
                          })}
                        </div>

                        {/* Right: Outcome Status */}
                        {isResultsRevealed ? (
                          <div className="min-w-[180px] text-right flex flex-col sm:flex-row items-end sm:items-center justify-end gap-2">
                            {team.isCorrect ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                                <span>✓</span> Correct (+{team.currentBid} pts)
                              </span>
                            ) : (
                              <>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-black bg-rose-100 text-rose-800 border border-rose-300 shadow-2xs">
                                  <span>✗</span> Incorrect (-{team.currentBid} pts)
                                </span>
                                {eliminatedInThisRound[team.id] ? (
                                  eliminatedInThisRound[team.id] === 'NONE' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-bold bg-slate-100 text-slate-600 border border-slate-300">
                                      ✓ No Elim
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-black bg-rose-200 text-rose-900 border border-rose-300 shadow-2xs animate-in fade-in">
                                      💀 {eliminatedInThisRound[team.id]} Eliminated
                                    </span>
                                  )
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setActiveWheelTeamId(team.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-black shadow-xs transition-all flex items-center gap-1 cursor-pointer animate-pulse"
                                    title={`Spin the Wheel to eliminate a member of ${team.name}`}
                                  >
                                    <span>🎡</span>
                                    <span>Spin Wheel</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="min-w-[160px] text-right">
                            {isSelected ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs">
                                <span>✓</span> Recorded: Option {team.chosenOption}
                              </span>
                            ) : (
                              <span className="text-xs sm:text-sm text-slate-400 italic">No option selected</span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Action Buttons: Lock Answers / Leaderboard / Next Question */}
              {!isResultsRevealed ? (
                <div className="pt-3 flex items-center justify-end border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handleLockAnswers}
                    disabled={!allAnswersSelected}
                    aria-label="Lock Answers & Check Results"
                    className="px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-extrabold text-sm md:text-base rounded-2xl shadow-md transition-all flex items-center gap-2 cursor-pointer ml-auto active:scale-95 hover:scale-[1.01]"
                  >
                    <span>🔒</span>
                    <span>Lock Answers & Check Results</span>
                  </button>
                </div>
              ) : (
                <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-black">
                      ✓ Answers Revealed & Scored!
                    </span>
                    <span className="text-xs text-slate-500 font-semibold hidden sm:inline">
                      Correct Answer was Option{' '}
                      <strong className="text-emerald-700 font-black">
                        {currentQuestion?.correctOption}
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {teamsNeedingElimination.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveWheelTeamId(teamsNeedingElimination[0]!.id)}
                        className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer animate-pulse"
                        title="Spin Wheel for Teams with Wrong Answers"
                      >
                        <span>🎡</span>
                        <span>Spin Wheel for Incorrect Teams ({teamsNeedingElimination.length} Remaining) →</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={proceedToLeaderboard}
                      className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>🏆</span>
                      <span>View Leaderboard →</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleProceedToNextRound}
                      className="px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-extrabold text-sm rounded-xl shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>▶</span>
                      <span>Next Question →</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })()}

        {/* ─── PHASE 4: LEADERBOARD SCREEN ───────────────────────────────────── */}
        {phase === 'LEADERBOARD' && (
          <div className="space-y-4 max-w-6xl mx-auto w-full py-3 sm:py-5">
            {/* Header */}
            <div className="text-center space-y-1.5 py-1">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs sm:text-sm font-black uppercase tracking-wider">
                🏆 Official Standings • Question #{roundNumber} Complete
              </span>
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight">
                Round 2 Live Leaderboard
              </h2>
            </div>

            {/* Ranked Rows (Matches Round 1 TeamGrid Clean Style) */}
            <div className="space-y-3.5 max-w-6xl mx-auto w-full">
              {sortedTeams.map((team, idx) => {
                const isOut = isRound2TeamOut(team)
                const isFirst = !isOut && idx === 0
                const isSecond = !isOut && idx === 1
                const isThird = !isOut && idx === 2
                const delta = team.lastDelta ?? 0

                return (
                  <div
                    key={team.id}
                    className={`p-4 sm:p-5 md:p-6 rounded-2xl border-2 transition-all flex flex-wrap items-center justify-between gap-4 shadow-xs ${
                      isOut
                        ? 'bg-slate-50/80 border-slate-200 opacity-60'
                        : isFirst
                        ? 'bg-amber-50/90 border-amber-300 shadow-md ring-2 ring-amber-200'
                        : isSecond
                        ? 'bg-slate-50/90 border-slate-300 shadow-xs'
                        : isThird
                        ? 'bg-amber-50/40 border-amber-200'
                        : 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
                    }`}
                  >
                    {/* Left: Rank Badge + Team */}
                    <div className="flex items-center gap-3.5 sm:gap-4">
                      <div
                        className={`w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center font-black text-base sm:text-xl shrink-0 border-2 ${
                          isOut
                            ? 'bg-rose-50 text-rose-600 border-rose-200'
                            : isFirst
                            ? 'bg-amber-400 text-slate-900 border-amber-500 shadow-sm'
                            : isSecond
                            ? 'bg-slate-200 text-slate-800 border-slate-300'
                            : isThird
                            ? 'bg-amber-700 text-white border-amber-800'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {isOut ? '💀' : isFirst ? '🥇' : isSecond ? '🥈' : isThird ? '🥉' : `#${idx + 1}`}
                      </div>

                      <div>
                        <div className="flex items-center gap-2 sm:gap-3">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs"
                            style={{ backgroundColor: team.color }}
                          />
                          <h4 className={`text-lg sm:text-xl md:text-2xl font-black ${isOut ? 'line-through text-slate-500' : 'text-slate-900'}`}>{team.name}</h4>
                          {isOut ? (
                            <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                              OUT (Eliminated)
                            </span>
                          ) : isFirst ? (
                            <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-300">
                              Leader
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Right: Round Delta + Total Score */}
                    <div className="flex items-center gap-3 sm:gap-4">
                      <span
                        className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-black ${
                          isOut
                            ? 'bg-slate-100 text-slate-400 border border-slate-200'
                            : delta > 0
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : delta < 0
                            ? 'bg-red-100 text-red-800 border border-red-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {isOut ? 'OUT' : delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '0'} pts
                      </span>

                      <div className="text-right min-w-[120px] sm:min-w-[140px]">
                        <span className={`text-2xl sm:text-3xl md:text-4xl font-black ${isOut ? 'text-slate-400' : 'text-slate-900'}`}>
                          {team.score.toLocaleString()}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-400 ml-1.5">pts</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Bottom Actions: Next Question */}
            <div className="max-w-6xl mx-auto w-full pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
              <button
                type="button"
                onClick={skipToAnswerEntry}
                className="px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold shadow-2xs cursor-pointer"
                title="Re-open answer entry if you need to correct a choice"
              >
                ↺ Review / Correct Answers
              </button>

              <button
                type="button"
                onClick={handleProceedToNextRound}
                className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm sm:text-base rounded-2xl shadow-lg transition-all flex items-center gap-2 cursor-pointer ml-auto hover:scale-[1.01]"
              >
                <span>▶</span>
                <span>Next Question (Question #{roundNumber + 1}) →</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* ─── 2-second Blinking TIME'S UP Alert before moving to Answer Entry ─── */}
      {timeUpCountdown !== null && (
        <div
          role="alert"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-200 cursor-pointer"
          onClick={() => {
            setTimeUpCountdown(null)
            skipToAnswerEntry()
          }}
        >
          <div className="bg-red-600 text-white rounded-2xl p-6 md:p-8 max-w-md mx-4 text-center shadow-2xl border-4 border-red-400 space-y-3 animate-in zoom-in-95 duration-150">
            <div className="text-4xl md:text-5xl select-none">⏰</div>
            <h3 className="text-2xl md:text-3xl font-black tracking-tight">TIME&apos;S UP!</h3>
            <p className="text-sm md:text-base font-bold text-red-100">
              Moving to Answer Entry in{' '}
              <span className="text-yellow-300 text-lg md:text-xl font-black">{timeUpCountdown}s</span>...
            </p>
          </div>
        </div>
      )}

      {/* ─── History Modal ─────────────────────────────────────────────────── */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-xl animate-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">Round 2 History Log</h3>
                <p className="text-xs text-slate-500">
                  {history.length} question(s) completed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {history.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs font-semibold">
                  No questions completed yet in Round 2.
                </div>
              ) : (
                history.map((entry) => (
                  <div
                    key={entry.roundNumber}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-700 uppercase">
                        Question #{entry.roundNumber}
                      </span>
                      <span className="font-mono text-slate-500">
                        Key: {entry.question.correctOption}
                      </span>
                    </div>

                    <p className="font-bold text-slate-900 leading-snug">
                      {entry.question.questionText}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5 pt-1.5 border-t border-slate-200">
                      {entry.teamResults.map((r) => (
                        <div key={r.teamId} className="p-1.5 rounded bg-white border border-slate-200 text-[11px]">
                          <span className="font-bold text-slate-800 block truncate">{r.teamName}</span>
                          <div className="flex items-center justify-between text-[10px] mt-0.5">
                            <span className="text-slate-400">Pick: {r.chosenOption}</span>
                            <span
                              className={`font-black ${
                                r.delta > 0 ? 'text-emerald-600' : 'text-red-600'
                              }`}
                            >
                              {r.delta > 0 ? `+${r.delta}` : r.delta}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Anytime Live Leaderboard Modal ──────────────────────────────────── */}
      {showLeaderboardModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col shadow-xl animate-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                  <span>🏆</span> Round 2 Live Leaderboard
                </h3>
                <p className="text-xs text-slate-500">
                  Current team standings (Question #{roundNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLeaderboardModal(false)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center cursor-pointer"
                title="Close"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {sortedTeams.map((team, rank) => {
                const isOut = isRound2TeamOut(team)
                const maxScore = Math.max(...teams.map((t) => t.score), 1000)
                const percent = Math.max(5, Math.min(100, (team.score / maxScore) * 100))
                const rankMedals = ['🥇', '🥈', '🥉']
                const medal = isOut ? '💀' : rankMedals[rank]

                return (
                  <div
                    key={team.id}
                    className={`p-3.5 rounded-xl border transition-all ${
                      isOut
                        ? 'bg-slate-50/70 border-slate-200 opacity-60'
                        : rank === 0
                        ? 'bg-amber-50/50 border-amber-300 shadow-xs'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-6 h-6 rounded-full border text-xs font-black flex items-center justify-center shrink-0 shadow-2xs ${isOut ? 'bg-rose-50 text-rose-600 border-rose-200' : 'bg-white border-slate-200'}`}>
                          {medal ?? `#${rank + 1}`}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: team.color }}
                        />
                        <span className={`text-sm font-black truncate ${isOut ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                          {team.name}
                        </span>
                        {isOut && (
                          <span className="text-[9px] font-black uppercase text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded border border-rose-200">
                            OUT
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <span className={`text-base font-black ${isOut ? 'text-slate-400' : 'text-slate-900'}`}>
                          {team.score.toLocaleString()}{' '}
                          <span className="text-[11px] text-slate-500 font-bold">pts</span>
                        </span>
                        {team.lastDelta !== null && (
                          <span
                            className={`text-[10px] font-bold block ${
                              isOut ? 'text-slate-400' : team.lastDelta > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {isOut ? 'OUT' : `Last: ${team.lastDelta > 0 ? `+${team.lastDelta}` : team.lastDelta} pts`}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-200/70 h-2 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${percent}%`,
                          backgroundColor: team.color,
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="p-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowLeaderboardModal(false)}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Wheel Section Modal for Round 2 Member Elimination ─── */}
      {activeWheelTeamId && wheelTeam && synthTeam && (
        <WheelSection
          state={synthState}
          activeTeam={synthTeam}
          isFullScreen={true}
          defaultControlsExpanded={true}
          onToggleFullScreen={(val) => {
            if (!val) setActiveWheelTeamId(null)
          }}
          onConfirmElimination={handleConfirmWheelElimination}
          onNoElimination={handleNoEliminationRound2}
          onCompleteTurn={handleNextWheelTeamOrDone}
          onStartNextTurn={handleNextWheelTeamOrDone}
          headerTitle="Round 2 Elimination Wheel"
          turnCompleteTitle="Member Elimination Confirmed"
          turnCompleteDescription={`A member from ${wheelTeam.name} has been eliminated. Click below to continue.`}
          completeTurnButtonLabel={completeTurnButtonLabel}
          onClose={() => setActiveWheelTeamId(null)}
        />
      )}
    </div>
  )
}
export default Round2Dashboard
