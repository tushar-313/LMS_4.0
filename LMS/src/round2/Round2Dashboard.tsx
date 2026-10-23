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

import React, { useState, useEffect, useCallback } from 'react'
import { useRound2State } from './useRound2State'
import type { OptionLetter } from './types'

const DOMAIN_OPTIONS = [
  { id: 'all', code: 'all', label: 'All Domains' },
  { id: 'cp_dsa', code: 'cd', label: 'CP / DSA' },
  { id: 'ai_ml', code: 'am', label: 'AI / ML' },
  { id: 'tech_trivia', code: 'tt', label: 'Tech Trivia' },
  { id: 'web_dev', code: 'wd', label: 'Web Dev' },
  { id: 'web3', code: 'wt', label: 'Web3' },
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
}

/**
 * TopTimerBanner identical in style, typography and responsiveness to Round 1
 */
const Round2TopTimerBanner: React.FC<Round2TopTimerBannerProps> = ({
  remainingSeconds,
  timerStatus,
  onPause,
  onResume,
  onAddSeconds,
  statusBadgeText,
  disabled,
}) => {
  const isRunning = timerStatus === 'running'
  const isPaused = timerStatus === 'paused'
  const isExpired = timerStatus === 'expired' || (isRunning && remainingSeconds === 0)

  let colorClasses = 'bg-emerald-50 border-emerald-400 text-emerald-800'
  if (isExpired) {
    colorClasses = 'bg-red-600 border-red-700 text-white animate-pulse shadow-md'
  } else if (remainingSeconds <= 5) {
    colorClasses = 'bg-red-50 border-red-400 text-red-600'
  } else if (remainingSeconds <= 15) {
    colorClasses = 'bg-amber-50 border-amber-400 text-amber-700'
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <div
        className={`px-6 py-2 rounded-2xl border-2 shadow-xs flex items-center gap-3 transition-all ${colorClasses}`}
      >
        <span className="text-xl md:text-3xl select-none">⏱️</span>
        <span className="font-mono font-black text-3xl md:text-5xl tracking-tight">
          {remainingSeconds}s
        </span>
        {(isExpired || isPaused || Boolean(statusBadgeText)) && (
          <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/70 border border-current/20 text-slate-900">
            {statusBadgeText || (isExpired ? 'EXPIRED' : 'PAUSED')}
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
        {onAddSeconds && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAddSeconds(60)}
            className="px-1.5 py-0.5 text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded shadow-2xs transition-all cursor-pointer active:scale-95 ml-0.5"
            title="Add 60 seconds to timer (+60)"
          >
            +60s
          </button>
        )}
      </div>
    </div>
  )
}

export const Round2Dashboard: React.FC = () => {
  const {
    state,
    displayQuestion,
    hideQuestion,
    proceedToEnterBids,
    startSolvingTimer,
    setTeamBid,
    setTeamName,
    setTimerDuration,
    addTimerSeconds,
    pauseTimer,
    resumeTimer,
    skipToAnswerEntry,
    setTeamChosenOption,
    revealAnswersAndCalculateScores,
    proceedToLeaderboard,
    proceedToNextRound,
    changeQuestionFilter,
    swapCurrentQuestion,
    resetRound2,
  } = useRound2State()

  const [isEditingNames, setIsEditingNames] = useState(false)
  const [showConfidentialAnswer, setShowConfidentialAnswer] = useState(false)
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false)
  const [isControlsExpanded, setIsControlsExpanded] = useState(false)
  const [isFullScreen, setIsFullScreen] = useState(false)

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

  const handleDisplayQuestion = useCallback(() => {
    setIsFullScreen(true)
    try {
      if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    } catch {}
    displayQuestion()
  }, [displayQuestion])

  const {
    roundNumber,
    phase,
    questionRevealed,
    teams,
    currentQuestion,
    timerTotalSeconds,
    timerRemainingSeconds,
    timerStatus,
    history,
    selectedDomain,
    selectedDifficulty,
  } = state

  // Sort teams for leaderboard by score descending
  const sortedTeams = [...teams].sort((a, b) => b.score - a.score)

  const allBidsEntered = teams.every((t) => t.currentBid > 0)
  const totalBiddedPoints = teams.reduce((acc, t) => acc + t.currentBid, 0)
  const allAnswersSelected = teams.every((t) => t.chosenOption !== null)

  return (
    <div
      className={
        isFullScreen
          ? 'fixed inset-0 w-screen h-screen min-h-screen z-50 bg-slate-100 text-slate-900 flex flex-col justify-between overflow-y-auto p-3 sm:p-6 space-y-4 font-sans select-none'
          : 'min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans select-none'
      }
    >
      {/* ─── Top Ribbon (Matches Round 1 Organizer Header) ───────────────────── */}
      <header className="bg-white border-b border-slate-200 px-4 py-2.5 shadow-2xs sticky top-0 z-30">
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
                <p className="text-[11px] text-slate-500 font-medium">
                  5 Teams • 1,000 Pts Baseline • Elevate • TantraFiesta &apos;26 • IIIT Nagpur
                </p>
              </div>
            </div>
          </div>



          {/* Right: Actions */}
          <div className="flex items-center gap-2">
            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullScreen}
              className={`p-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all flex items-center gap-1 shadow-2xs cursor-pointer ${
                isFullScreen
                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border-slate-300'
                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
              }`}
              title={isFullScreen ? 'Exit Full Screen Presentation' : 'Enter Full Screen Presentation'}
            >
              <span>{isFullScreen ? '⤓' : '⛶'}</span>
              <span>{isFullScreen ? 'Exit Full Screen' : 'Full Screen'}</span>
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
              onClick={() => setIsEditingNames(!isEditingNames)}
              className={`p-1.5 px-2.5 rounded-lg text-xs font-bold transition-all border shadow-2xs ${
                isEditingNames
                  ? 'bg-indigo-600 text-white border-indigo-700'
                  : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300'
              }`}
              title="Edit Team Names"
            >
              <span>✏️</span>
              <span className="hidden sm:inline ml-1">Names</span>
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

      {/* ─── Team Names Edit Drawer (Optional) ─────────────────────────────── */}
      {isEditingNames && (
        <div className="bg-indigo-50/60 border-b border-indigo-200 p-2.5 animate-in slide-in-from-top-1">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-indigo-900 flex items-center gap-1">
              <span>✏️</span> Edit 5 Team Names:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {teams.map((t, idx) => (
                <div key={t.id} className="flex items-center gap-1">
                  <span className="text-xs font-mono text-slate-400">#{idx + 1}</span>
                  <input
                    type="text"
                    value={t.name}
                    onChange={(e) => setTeamName(t.id, e.target.value)}
                    className="w-28 px-2 py-0.5 bg-white border border-slate-300 rounded text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIsEditingNames(false)}
              className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold shadow-2xs hover:bg-indigo-700 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* ─── Main Viewport Area ─────────────────────────────────────────────── */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5 flex flex-col justify-start space-y-4">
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
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-3.5 py-2 shadow-2xs animate-in fade-in duration-150">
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
                    title="Domain (d): all, cd (CP/DSA), am (AI/ML), tt (Trivia), wd (Web Dev), wt (Web3)"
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

        {/* ─── PHASE 1: QUESTION DISPLAY & READING TIMER ───────────────────────── */}
        {(phase === 'QUESTION_READING_TIMER' || phase === 'QUESTION_BIDDING') && (
          <div className="space-y-4 max-w-4xl mx-auto w-full py-2">
            {!questionRevealed ? (
              /* Question Hidden State (Before Organiser Clicks Display — Matches Round 1) */
              <div className="p-8 md:p-12 bg-white border border-slate-200 rounded-2xl shadow-xs text-center space-y-6 max-w-3xl mx-auto w-full my-auto">
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-black uppercase tracking-wider">
                    Question #{roundNumber} • Confidential / Hidden
                  </span>
                  <h2 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
                    Question #{roundNumber} Ready to Display
                  </h2>
                </div>

                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={handleDisplayQuestion}
                    className="px-8 py-4 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-base md:text-lg rounded-2xl shadow-lg transition-all hover:scale-[1.02] cursor-pointer flex items-center gap-2.5"
                  >
                    <span className="text-xl">▶</span> Display Question & Start Timer
                  </button>
                </div>

                {/* 5-Team Balances Preview */}
                <div className="pt-4 border-t border-slate-100">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-extrabold block pb-2.5">
                    Current Team Standings:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {teams.map((t) => (
                      <div key={t.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                        <div className="flex items-center justify-center gap-1 mb-1">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="text-xs font-black text-slate-800 truncate">{t.name}</span>
                        </div>
                        <span className="text-sm font-extrabold text-slate-900">{t.score.toLocaleString()} pts</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Question Card (Revealed — Only Question Text, No Options, No Bids Yet) */}
                {currentQuestion ? (
                  <div className="p-6 md:p-8 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-6 text-center">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 text-left">
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-lg bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-black uppercase tracking-wider">
                          Question #{roundNumber}
                        </span>
                        <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          Reading & Discussion Timer
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={hideQuestion}
                        className="px-2.5 py-1 text-xs font-bold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg shadow-2xs transition-colors cursor-pointer"
                        title="Hide question"
                      >
                        Hide Question
                      </button>
                    </div>

                    {/* Prominent Round 1 Timer Banner */}
                    <div className="flex flex-col items-center justify-center gap-1 pt-1">
                      <Round2TopTimerBanner
                        remainingSeconds={timerRemainingSeconds}
                        timerStatus={timerStatus}
                        onPause={pauseTimer}
                        onResume={resumeTimer}
                        onAddSeconds={addTimerSeconds}
                        statusBadgeText="READING"
                      />
                      <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 pt-1">
                        {timerRemainingSeconds} seconds remaining
                      </span>
                    </div>

                    {/* Centered Question Text (Matching Round 1) */}
                    <h3 className="text-2xl md:text-4xl lg:text-5xl font-black text-slate-900 leading-snug text-center tracking-tight py-4 max-w-4xl mx-auto">
                      {currentQuestion.questionText}
                    </h3>

                    {/* Action to proceed to Bidding */}
                    <div className="pt-4 border-t border-slate-100 flex justify-center">
                      <button
                        type="button"
                        onClick={proceedToEnterBids}
                        className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm md:text-base rounded-2xl shadow-md transition-all flex items-center gap-2 cursor-pointer hover:scale-[1.02]"
                      >
                        <span>💰</span>
                        <span>Enter Bids Now →</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-12 text-center text-slate-500 font-bold bg-white rounded-2xl border border-slate-200 shadow-xs">
                    No question loaded. Click &quot;Swap Question&quot; in controls above to draw one.
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ─── PHASE 2: ENTER BIDS SCREEN ───────────────────────────────────────── */}
        {phase === 'ENTER_BIDS' && (
          <div className="space-y-4 max-w-5xl mx-auto w-full py-2">
            {/* Question Reference Card */}
            {currentQuestion && (
              <div className="p-6 md:p-8 bg-white border border-slate-200 rounded-2xl shadow-xs text-center space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-left">
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-bold uppercase">
                    Question #{roundNumber}
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    Bids Entry Screen
                  </span>
                </div>
                <h3 className="text-xl md:text-3xl font-black text-slate-900 leading-snug text-center tracking-tight max-w-4xl mx-auto py-1">
                  {currentQuestion.questionText}
                </h3>
              </div>
            )}

            {/* 5-Team Bidding Panel */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm md:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                    <span>💰</span> Enter Points Bid by Each Team
                  </h3>
                  <p className="text-xs text-slate-500">
                    Host enters each team&apos;s wager. Points are added if correct, deducted if wrong.
                  </p>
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

              {/* 5-Team Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {teams.map((team, idx) => {
                  const hasBid = team.currentBid > 0
                  return (
                    <div
                      key={team.id}
                      className={`flex flex-col justify-between p-3.5 rounded-xl border transition-all ${
                        hasBid
                          ? 'bg-indigo-50/40 border-indigo-300 shadow-xs'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div>
                        {/* Team Name & Current Balance */}
                        <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-slate-100">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: team.color }}
                            />
                            <span className="text-xs font-black text-slate-900 truncate" title={team.name}>
                              {team.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-slate-400">
                            #{idx + 1}
                          </span>
                        </div>

                        <div className="py-2">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                            Balance
                          </span>
                          <span className="text-base font-extrabold text-slate-900">
                            {team.score.toLocaleString()} <span className="text-[10px] text-slate-500 font-semibold">pts</span>
                          </span>
                        </div>
                      </div>

                      {/* Bid Input */}
                      <div className="space-y-1.5 pt-2 border-t border-slate-100">
                        <label className="text-[11px] font-extrabold text-slate-700 block">
                          Bid Points:
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="50"
                          value={team.currentBid === 0 ? '' : team.currentBid}
                          placeholder="0"
                          onChange={(e) => setTeamBid(team.id, Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-base font-extrabold text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-center shadow-2xs"
                        />

                        {/* Quick Chips */}
                        <div className="grid grid-cols-4 gap-1 pt-0.5">
                          {[50, 100, 200, 500].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setTeamBid(team.id, (team.currentBid || 0) + preset)}
                              className="py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold rounded border border-slate-200 transition-colors"
                            >
                              +{preset}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setTeamBid(team.id, Math.max(100, team.score))}
                            className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 px-1 cursor-pointer"
                          >
                            All-in
                          </button>
                          <button
                            type="button"
                            onClick={() => setTeamBid(team.id, 0)}
                            className="text-[10px] font-bold text-slate-400 hover:text-slate-600 px-1 cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Start Solving Timer Button */}
              <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                <span className="text-xs text-slate-500">
                  Total points wagered this question: <strong className="text-slate-800">{totalBiddedPoints} pts</strong>
                </span>

                <button
                  type="button"
                  onClick={startSolvingTimer}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer ml-auto"
                >
                  <span>⏱</span>
                  <span>Start Solving Timer (Reveal Options) →</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── PHASE 3: SOLVING TIMER WITH OPTIONS REVEALED ─────────────────────── */}
        {(phase === 'SOLVING_TIMER' || phase === 'TIMER_RUNNING') && (
          <div className="space-y-4 max-w-5xl mx-auto w-full py-2">
            {/* Question Card & Revealed Options (Matching Round 1 Typography & 2x2 Grid) */}
            {currentQuestion && (
              <div className="p-6 md:p-8 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-6 text-center">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 text-left">
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-bold uppercase">
                    Question #{roundNumber}
                  </span>
                  <span className="text-xs font-bold text-indigo-600">
                    Bids Locked ({totalBiddedPoints} pts at stake)
                  </span>
                </div>

                {/* Prominent Round 1 Timer Banner */}
                <div className="flex flex-col items-center justify-center gap-1 pt-1">
                  <Round2TopTimerBanner
                    remainingSeconds={timerRemainingSeconds}
                    timerStatus={timerStatus}
                    onPause={pauseTimer}
                    onResume={resumeTimer}
                    onAddSeconds={addTimerSeconds}
                    statusBadgeText="SOLVING TIME"
                  />
                  <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 pt-1">
                    {timerRemainingSeconds} seconds remaining
                  </span>
                </div>

                {/* Centered Question Text (Matching Round 1) */}
                <h3 className="text-2xl md:text-4xl lg:text-5xl font-black text-slate-900 leading-snug text-center tracking-tight py-2 max-w-4xl mx-auto">
                  {currentQuestion.questionText}
                </h3>

                {/* 2x2 Option Cards Grid (Matching Round 1 exactly) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto w-full pt-2">
                  {currentQuestion.options.map((opt) => (
                    <div
                      key={opt.label}
                      className="flex items-start text-left p-4 md:p-5 rounded-2xl border-2 text-base md:text-xl font-bold transition-all shadow-xs border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800"
                    >
                      <span className="flex-shrink-0 w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl border-2 font-black text-sm md:text-base mr-3.5 bg-slate-100 text-slate-700 border-slate-300 shadow-2xs">
                        {opt.label}
                      </span>
                      <span className="flex-grow leading-relaxed pt-0.5">{opt.text}</span>
                    </div>
                  ))}
                </div>

                {/* Time Up / Enter Answers Action */}
                <div className="pt-4 border-t border-slate-100 flex justify-center">
                  <button
                    type="button"
                    onClick={skipToAnswerEntry}
                    className="px-7 py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm md:text-base rounded-2xl shadow-md transition-all flex items-center gap-2 cursor-pointer hover:scale-[1.02]"
                  >
                    <span>⏹</span>
                    <span>Time Up / Enter Answers Now →</span>
                  </button>
                </div>
              </div>
            )}

            {/* Bids quick strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-left">
              {teams.map((t) => (
                <div key={t.id} className="p-2.5 bg-white border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-500 block truncate">{t.name}</span>
                  <span className="text-xs font-extrabold text-slate-900">Bid: {t.currentBid} pts</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── PHASE 4: ANSWER ENTRY & INLINE REVEAL SCREEN ───────────────────── */}
        {phase === 'ANSWER_ENTRY' && (() => {
          const isResultsRevealed = teams.some((t) => t.isCorrect !== null)

          return (
            <div className="space-y-4 max-w-5xl mx-auto w-full py-2">
              {/* Top Bar Notice */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                    <span>⏰</span> {isResultsRevealed ? 'Results Revealed' : "Time's Up!"}
                  </span>
                  <h2 className="text-base md:text-lg font-black text-slate-900">
                    {isResultsRevealed
                      ? 'Answer Results & Score Changes'
                      : 'Step 2: Enter Option Chosen by Each Team'}
                  </h2>
                </div>

                {/* Confidential Answer Reveal Button */}
                {!isResultsRevealed ? (
                  <button
                    type="button"
                    onClick={() => setShowConfidentialAnswer(!showConfidentialAnswer)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 shadow-2xs cursor-pointer"
                  >
                    <span>👁</span>
                    <span>{showConfidentialAnswer ? 'Hide Correct Key' : 'Reveal Correct Key'}</span>
                  </button>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-black">
                    Official Answer: Option {currentQuestion?.correctOption} ✓
                  </span>
                )}
              </div>

              {/* Question & Options Reference (Matches Round 1 Style) */}
              {currentQuestion && (
                <div className="p-6 md:p-8 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-5 text-center">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-left">
                    <span className="text-xs font-bold text-slate-500">Question #{roundNumber}</span>
                    {(showConfidentialAnswer || isResultsRevealed) && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-black">
                        Correct Answer: {currentQuestion.correctOption}
                      </span>
                    )}
                  </div>

                  {/* Centered Question Text */}
                  <h3 className="text-xl md:text-3xl lg:text-4xl font-black text-slate-900 leading-snug text-center tracking-tight max-w-4xl mx-auto py-1">
                    {currentQuestion.questionText}
                  </h3>

                  {/* 2x2 Option Cards Grid (Round 1 Style; highlights correct option when revealed) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto w-full pt-1">
                    {currentQuestion.options.map((opt) => {
                      const isTheCorrect = opt.label === currentQuestion.correctOption
                      const highlightAsCorrect = (isResultsRevealed || showConfidentialAnswer) && isTheCorrect

                      return (
                        <div
                          key={opt.label}
                          className={`flex items-start text-left p-4 md:p-5 rounded-2xl border-2 text-base md:text-xl font-bold transition-all shadow-xs ${
                            highlightAsCorrect
                              ? 'border-emerald-600 bg-emerald-100 ring-4 ring-emerald-500 text-emerald-950 font-black shadow-lg scale-[1.01]'
                              : isResultsRevealed
                              ? 'border-slate-200 bg-white opacity-70 text-slate-600'
                              : 'border-slate-200 bg-white text-slate-800'
                          }`}
                        >
                          <span
                            className={`flex-shrink-0 w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl border-2 font-black text-sm md:text-base mr-3.5 shadow-2xs ${
                              highlightAsCorrect
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                          >
                            {highlightAsCorrect ? '✓' : opt.label}
                          </span>
                          <div className="flex-grow flex items-center justify-between gap-2">
                            <span className="leading-relaxed pt-0.5">{opt.text}</span>
                            {highlightAsCorrect && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider shrink-0">
                                CORRECT ANSWER ✓
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 5-Team Answer Adjudication Rows */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                  {isResultsRevealed ? 'Team Outcomes & Score Updates:' : 'Select Option Chosen by Each Team:'}
                </h3>

                <div className="space-y-2">
                  {teams.map((team) => {
                    const isSelected = team.chosenOption !== null

                    const rowBgStyle = isResultsRevealed
                      ? team.isCorrect
                        ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs'
                        : team.chosenOption === 'PASS'
                        ? 'bg-amber-50/50 border-amber-300 shadow-2xs'
                        : 'bg-rose-50/70 border-rose-300 shadow-2xs'
                      : 'bg-white border-slate-200 shadow-2xs'

                    return (
                      <div
                        key={team.id}
                        className={`p-3.5 sm:p-4 rounded-xl border transition-all flex flex-wrap items-center justify-between gap-3 ${rowBgStyle}`}
                      >
                        {/* Left: Team & Bid info */}
                        <div className="flex items-center gap-2.5 min-w-[200px]">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: team.color }}
                          />
                          <div>
                            <h4 className="text-sm font-black text-slate-900">{team.name}</h4>
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span>
                                Balance:{' '}
                                <strong className="text-slate-900 font-black">
                                  {team.score.toLocaleString()} pts
                                </strong>
                              </span>
                              {isResultsRevealed && (
                                <span
                                  className={`font-black text-xs ${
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

                        {/* Middle: Option Selector Buttons (A, B, C, D, PASS) */}
                        <div className="flex items-center gap-1.5">
                          {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((letter) => {
                            const isChosen = team.chosenOption === letter
                            let btnStyle = 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'

                            if (isResultsRevealed) {
                              if (isChosen) {
                                btnStyle = team.isCorrect
                                  ? 'bg-emerald-600 border-emerald-700 text-white font-black shadow-xs ring-2 ring-emerald-400'
                                  : 'bg-rose-600 border-rose-700 text-white font-black shadow-xs ring-2 ring-rose-400'
                              } else {
                                btnStyle = 'bg-slate-50 border-slate-200 text-slate-400 opacity-50'
                              }
                            } else if (isChosen) {
                              btnStyle = 'bg-indigo-600 border-indigo-700 text-white shadow-xs'
                            }

                            return (
                              <button
                                key={letter}
                                type="button"
                                disabled={isResultsRevealed}
                                onClick={() => setTeamChosenOption(team.id, letter)}
                                className={`w-10 h-9 rounded-lg font-black text-xs transition-all border cursor-pointer active:scale-95 ${btnStyle}`}
                              >
                                {letter}
                              </button>
                            )
                          })}

                          <button
                            type="button"
                            disabled={isResultsRevealed}
                            onClick={() => setTeamChosenOption(team.id, 'PASS')}
                            className={`px-2.5 h-9 rounded-lg font-bold text-xs transition-all border cursor-pointer active:scale-95 ${
                              isResultsRevealed
                                ? team.chosenOption === 'PASS'
                                  ? 'bg-amber-100 border-amber-400 text-amber-800 font-black'
                                  : 'bg-slate-50 border-slate-200 text-slate-400 opacity-50'
                                : team.chosenOption === 'PASS'
                                ? 'bg-rose-100 border-rose-400 text-rose-800 font-bold'
                                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-500'
                            }`}
                          >
                            Pass
                          </button>
                        </div>

                        {/* Right: Outcome Status */}
                        {isResultsRevealed ? (
                          <div className="min-w-[160px] text-right">
                            {team.isCorrect ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                                <span>✓</span> Correct (+{team.currentBid} pts)
                              </span>
                            ) : team.chosenOption === 'PASS' ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs">
                                <span>↷</span> Pass (-{team.currentBid} pts)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-rose-100 text-rose-800 border border-rose-300 shadow-2xs">
                                <span>✗</span> Incorrect (-{team.currentBid} pts)
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="min-w-[140px] text-right">
                            {isSelected ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                Recorded: <strong className="text-indigo-600 font-black">{team.chosenOption}</strong>
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 italic">No option selected</span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Action Buttons: Submit / Leaderboard / Next Question */}
              {!isResultsRevealed ? (
                <div className="pt-3 flex items-center justify-end border-t border-slate-200">
                  <button
                    type="button"
                    onClick={revealAnswersAndCalculateScores}
                    disabled={!allAnswersSelected}
                    className="px-7 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-extrabold text-sm md:text-base rounded-2xl shadow-md transition-all flex items-center gap-2 cursor-pointer ml-auto active:scale-95 hover:scale-[1.01]"
                  >
                    <span>⚡</span>
                    <span>Submit & Reveal Answers</span>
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

                  <div className="flex items-center gap-2">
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
                      onClick={proceedToNextRound}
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
          <div className="space-y-4">
            {/* Header */}
            <div className="text-center space-y-1 py-1">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black uppercase tracking-wider">
                🏆 Official Standings • Question #{roundNumber} Complete
              </span>
              <h2 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
                Round 2 Live Leaderboard
              </h2>
            </div>

            {/* Ranked Rows (Matches Round 1 TeamGrid Clean Style) */}
            <div className="space-y-2.5 max-w-4xl mx-auto w-full">
              {sortedTeams.map((team, idx) => {
                const isFirst = idx === 0
                const isSecond = idx === 1
                const isThird = idx === 2
                const delta = team.lastDelta ?? 0

                return (
                  <div
                    key={team.id}
                    className={`p-4 rounded-xl border transition-all flex flex-wrap items-center justify-between gap-3 ${
                      isFirst
                        ? 'bg-amber-50/80 border-amber-300 shadow-xs'
                        : isSecond
                        ? 'bg-slate-50 border-slate-300'
                        : isThird
                        ? 'bg-amber-50/30 border-amber-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    {/* Left: Rank Badge + Team */}
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center font-black text-sm shrink-0 border ${
                          isFirst
                            ? 'bg-amber-400 text-slate-900 border-amber-500 shadow-2xs'
                            : isSecond
                            ? 'bg-slate-200 text-slate-800 border-slate-300'
                            : isThird
                            ? 'bg-amber-700 text-white border-amber-800'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {isFirst ? '🥇' : isSecond ? '🥈' : isThird ? '🥉' : `#${idx + 1}`}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: team.color }}
                          />
                          <h4 className="text-base font-extrabold text-slate-900">{team.name}</h4>
                          {isFirst && (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-300">
                              Leader
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-medium">
                          Option: <strong>{team.chosenOption ?? 'None'}</strong> • {team.isCorrect ? (
                            <span className="text-emerald-700 font-bold">✓ Correct</span>
                          ) : (
                            <span className="text-red-600 font-bold">✕ Wrong</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Round Delta + Total Score */}
                    <div className="flex items-center gap-3">
                      <span
                        className={`px-2.5 py-1 rounded-md text-xs font-black ${
                          delta > 0
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : delta < 0
                            ? 'bg-red-100 text-red-800 border border-red-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '0'} pts
                      </span>

                      <div className="text-right min-w-[100px]">
                        <span className="text-xl md:text-2xl font-black text-slate-900">
                          {team.score.toLocaleString()}
                        </span>
                        <span className="text-xs font-bold text-slate-400 ml-1">pts</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Question Recap */}
            {currentQuestion && (
              <div className="max-w-4xl mx-auto w-full bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between text-slate-500 font-bold">
                  <span>Question #{roundNumber} Recap</span>
                  <span className="text-emerald-700 font-black">
                    Correct Key: {currentQuestion.correctOption}
                  </span>
                </div>
                <p className="text-slate-800 font-medium">{currentQuestion.questionText}</p>
                {currentQuestion.explanation && (
                  <p className="text-slate-500 italic pt-1 border-t border-slate-100">
                    💡 {currentQuestion.explanation}
                  </p>
                )}
              </div>
            )}

            {/* Bottom Actions: Next Question */}
            <div className="max-w-4xl mx-auto w-full pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
              <button
                type="button"
                onClick={skipToAnswerEntry}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-2xs"
                title="Re-open answer entry if you need to correct a choice"
              >
                ↺ Review / Correct Answers
              </button>

              <button
                type="button"
                onClick={proceedToNextRound}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <span>▶</span>
                <span>Next Question (Question #{roundNumber + 1}) →</span>
              </button>
            </div>
          </div>
        )}
      </main>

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
                const maxScore = Math.max(...teams.map((t) => t.score), 1000)
                const percent = Math.max(5, Math.min(100, (team.score / maxScore) * 100))
                const rankMedals = ['🥇', '🥈', '🥉']
                const medal = rankMedals[rank]

                return (
                  <div
                    key={team.id}
                    className={`p-3.5 rounded-xl border transition-all ${
                      rank === 0
                        ? 'bg-amber-50/50 border-amber-300 shadow-xs'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-white border border-slate-200 text-xs font-black flex items-center justify-center shrink-0 shadow-2xs">
                          {medal ?? `#${rank + 1}`}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: team.color }}
                        />
                        <span className="text-sm font-black text-slate-900 truncate">
                          {team.name}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-base font-black text-slate-900">
                          {team.score.toLocaleString()}{' '}
                          <span className="text-[11px] text-slate-500 font-bold">pts</span>
                        </span>
                        {team.lastDelta !== null && (
                          <span
                            className={`text-[10px] font-bold block ${
                              team.lastDelta > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            Last: {team.lastDelta > 0 ? `+${team.lastDelta}` : team.lastDelta} pts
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
    </div>
  )
}
export default Round2Dashboard
