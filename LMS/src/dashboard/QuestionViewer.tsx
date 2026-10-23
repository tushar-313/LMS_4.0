/**
 * Question Viewer Component
 *
 * Implements the core event question flow:
 * - Keeps question hidden until organiser clicks "Display Question" or "Display Two Questions".
 * - Starting/displaying question automatically starts the timer.
 * - Team answers verbally; organiser selects option or types input.
 * - "Lock Answer" verifies against the bundled question bank and reveals result & explanation.
 * - Supports side-by-side display of two questions on the same screen.
 * - "Skip Question" button moves directly to the next eligible team.
 */

import React, { useState, useEffect } from 'react'
import type { ParsedQuestion } from '../questions/csv-parser'
import { TurnPhase, TimerStatus } from '../engine/types'
import type { TimerState } from '../engine/types'
import { timerAudio } from './timer-audio'

interface QuestionViewerProps {
  question: ParsedQuestion | null
  secondQuestion: ParsedQuestion | null
  activeTeamName: string
  turnPhase: TurnPhase
  questionRevealed: boolean
  isFullScreen?: boolean
  onToggleFullScreen?: (val: boolean) => void
  secondChanceUsed?: boolean
  submittedAnswer: string | null
  answerJudgment: boolean | null
  activeDomain?: string
  activeDifficulty?: string
  timerDurationSeconds?: number
  selectedDifficulty?: string
  difficultyCounts?: Record<string, number>
  timer?: TimerState | null
  onPauseTimer?: () => void
  onResumeTimer?: () => void
  onExpireTimer?: () => void
  turnNumber?: number
  onCompleteTurn?: () => void
  onStartNextTurn?: () => void
  onChangeDomain?: (domain: string) => void
  onChangeDifficulty?: (difficulty: string) => void
  onDisplayQuestion: () => void
  onDisplayTwoQuestions: () => void
  onSkipQuestion: () => void
  onPassQuestion?: () => void
  onLockAnswer: (answer: string, isCorrect: boolean) => void
  onSecondChance?: () => void
  onSelectDifficulty?: (diff: string) => void
  onSetTimerDuration?: (seconds: number) => void
  onAddTimerSeconds?: (seconds: number) => void
  onOpenCustomQuestion?: () => void
  isPassedTurn?: boolean
  passedFromTeamName?: string | null
  activePassedQuestionIndex?: 1 | 2
  onSwitchPassedQuestion?: (idx: 1 | 2) => void
  onProceedToSecondQuestion?: () => void
  defaultControlsExpanded?: boolean
  disabled?: boolean
}

interface TopTimerBannerProps {
  timer?: TimerState | null
  fallbackSeconds?: number
  onPause?: () => void
  onResume?: () => void
  onAddSeconds?: (seconds: number) => void
  disabled?: boolean
}

const TopTimerBanner: React.FC<TopTimerBannerProps> = ({
  timer,
  fallbackSeconds = 30,
  onPause,
  onResume,
  onAddSeconds,
  disabled,
}) => {
  const [displaySeconds, setDisplaySeconds] = useState<number>(() => {
    if (timer?.status === TimerStatus.Running && timer.deadlineMs) {
      return Math.max(0, Math.ceil((timer.deadlineMs - Date.now()) / 1000))
    }
    if (timer) {
      return Math.ceil(timer.remainingMs / 1000)
    }
    return fallbackSeconds
  })

  useEffect(() => {
    if (!timer || timer.status !== TimerStatus.Running || !timer.deadlineMs) {
      if (timer) {
        setDisplaySeconds(Math.ceil(timer.remainingMs / 1000))
      }
      timerAudio.reset()
      return
    }

    const interval = setInterval(() => {
      const remainingMs = timer.deadlineMs ? timer.deadlineMs - Date.now() : 0
      const sec = Math.max(0, Math.ceil(remainingMs / 1000))
      setDisplaySeconds(sec)
      timerAudio.tick(remainingMs, true)
      if (sec === 0) {
        clearInterval(interval)
      }
    }, 100)

    return () => clearInterval(interval)
  }, [timer?.status, timer?.deadlineMs, timer?.remainingMs])

  const handleAdd60 = () => {
    setDisplaySeconds((prev) => prev + 60)
    onAddSeconds?.(60)
  }

  const isExpired =
    timer?.status === TimerStatus.Expired ||
    (timer?.status === TimerStatus.Running && displaySeconds === 0)
  const isRunning = timer?.status === TimerStatus.Running
  const isPaused = timer?.status === TimerStatus.Paused

  let colorClasses = 'bg-emerald-50 border-emerald-400 text-emerald-800'
  if (isExpired) {
    colorClasses = 'bg-red-100 border-red-500 text-red-700 animate-pulse'
  } else if (displaySeconds <= 5) {
    colorClasses = 'bg-red-50 border-red-400 text-red-600'
  } else if (displaySeconds <= 15) {
    colorClasses = 'bg-amber-50 border-amber-400 text-amber-700'
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <div
        className={`px-6 py-2 rounded-2xl border-2 shadow-xs flex items-center gap-3 transition-all ${colorClasses}`}
      >
        <span className="text-xl md:text-3xl select-none">⏱️</span>
        <span className="font-mono font-black text-3xl md:text-5xl tracking-tight">
          {displaySeconds}s
        </span>
        {(isExpired || isPaused) && (
          <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/70 border border-current/20">
            {isExpired ? 'EXPIRED' : 'PAUSED'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {(onPause || onResume) && (
          <>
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
          </>
        )}

        {onAddSeconds && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleAdd60}
            className="px-3.5 py-2 text-xs md:text-sm font-black bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl shadow-2xs transition-all flex items-center gap-1 cursor-pointer border border-indigo-500 hover:scale-105"
            title="Add 60 seconds to current time (+60)"
          >
            <span>+60</span>
          </button>
        )}
      </div>
    </div>
  )
}

const DOMAIN_OPTIONS = [
  { id: 'all', code: 'all', label: 'all' },
  { id: 'cp_dsa', code: 'cd', label: 'cd' },
  { id: 'ai_ml', code: 'am', label: 'am' },
  { id: 'tech_trivia', code: 'tt', label: 'tt' },
  { id: 'web_dev', code: 'wd', label: 'wd' },
  { id: 'web3', code: 'wt', label: 'wt' },
]

const DIFFICULTY_OPTIONS = [
  { id: 'all', code: 'all', label: 'all' },
  { id: 'easy', code: 'e', label: 'e' },
  { id: 'medium', code: 'm', label: 'm' },
  { id: 'hard', code: 'h', label: 'h' },
]

const BASE_TIMER_OPTIONS = [
  { seconds: 10, label: '10s' },
  { seconds: 15, label: '15s' },
  { seconds: 20, label: '20s' },
  { seconds: 30, label: '30s' },
  { seconds: 45, label: '45s' },
  { seconds: 60, label: '60s' },
  { seconds: 90, label: '90s' },
  { seconds: 120, label: '120s' },
]

export const QuestionViewer: React.FC<QuestionViewerProps> = ({
  question,
  secondQuestion,
  activeTeamName,
  turnPhase: _turnPhase,
  questionRevealed,
  isFullScreen: isFullScreenProp,
  onToggleFullScreen,
  secondChanceUsed,
  submittedAnswer,
  answerJudgment,
  activeDomain = 'all',
  activeDifficulty = 'all',
  timerDurationSeconds = 30,
  selectedDifficulty: _selectedDifficulty = 'all',
  difficultyCounts: _difficultyCounts,
  timer,
  onPauseTimer,
  onResumeTimer,
  onExpireTimer: _onExpireTimer,
  turnNumber,
  onCompleteTurn,
  onStartNextTurn,
  onChangeDomain,
  onChangeDifficulty,
  onDisplayQuestion,
  onDisplayTwoQuestions,
  onSkipQuestion,
  onPassQuestion,
  onLockAnswer,
  onSecondChance,
  onSelectDifficulty,
  onSetTimerDuration,
  onAddTimerSeconds,
  onOpenCustomQuestion,
  isPassedTurn,
  passedFromTeamName,
  activePassedQuestionIndex = 1,
  onSwitchPassedQuestion: _onSwitchPassedQuestion,
  onProceedToSecondQuestion,
  defaultControlsExpanded,
  disabled,
}) => {
  const [isControlsExpanded, setIsControlsExpanded] = useState<boolean>(defaultControlsExpanded ?? false)
  const timerOptions = [...BASE_TIMER_OPTIONS]
  if (!timerOptions.some((o) => o.seconds === timerDurationSeconds)) {
    timerOptions.push({ seconds: timerDurationSeconds, label: `${timerDurationSeconds}s` })
    timerOptions.sort((a, b) => a.seconds - b.seconds)
  }
  // Single question state
  const [selectedOption, setSelectedOption] = useState<string>('')
  const [showExplanation, setShowExplanation] = useState<boolean>(false)

  // Two questions state: Question 1
  const [selectedOptionQ1, setSelectedOptionQ1] = useState<string>('')
  const [checkedQ1, setCheckedQ1] = useState<{ answer: string; isCorrect: boolean } | null>(null)
  const [showExplanationQ1, setShowExplanationQ1] = useState<boolean>(false)

  // Two questions state: Question 2
  const [selectedOptionQ2, setSelectedOptionQ2] = useState<string>('')
  const [checkedQ2, setCheckedQ2] = useState<{ answer: string; isCorrect: boolean } | null>(null)
  const [showExplanationQ2, setShowExplanationQ2] = useState<boolean>(false)

  const [internalFullScreen, setInternalFullScreen] = useState<boolean>(true)
  const isFullScreen = isFullScreenProp !== undefined ? isFullScreenProp : internalFullScreen

  const setFullScreen = (val: boolean) => {
    setInternalFullScreen(val)
    if (onToggleFullScreen) {
      onToggleFullScreen(val)
    }
  }


  useEffect(() => {
    if (questionRevealed) {
      setFullScreen(true)
    }
  }, [questionRevealed])



  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullScreen) {
        setFullScreen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isFullScreen])

  useEffect(() => {
    setSelectedOption('')
    setShowExplanation(false)
    setSelectedOptionQ1('')
    setCheckedQ1(null)
    setShowExplanationQ1(false)
    setSelectedOptionQ2('')
    setCheckedQ2(null)
    setShowExplanationQ2(false)
  }, [question?.id, secondQuestion?.id, activePassedQuestionIndex])

  if (!question) {
    return (
      <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg">
        <p className="text-slate-500 font-medium">No question currently active for this turn.</p>
        <p className="text-xs text-slate-400 mt-1">
          Questions are selected automatically when turns start.
        </p>
      </div>
    )
  }

  const currentActiveQuestion: ParsedQuestion =
    (isPassedTurn && activePassedQuestionIndex === 2 && secondQuestion) || question

  const renderOrganizerControlStrip = () => (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2 shadow-2xs">
      {/* Left: Collapsible Confidential Settings / Dropdowns */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsControlsExpanded(!isControlsExpanded)}
          className={`p-1.5 text-xs font-bold rounded-lg border transition-all flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 ${
            isControlsExpanded
              ? 'bg-slate-100 text-slate-800 border-slate-300'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-800 border-slate-200'
          }`}
          title={isControlsExpanded ? 'Collapse Settings (Confidential)' : 'Expand Settings (Confidential)'}
          aria-label={isControlsExpanded ? 'Collapse Settings' : 'Expand Settings'}
        >
          <span className="text-[11px] leading-none transition-transform">
            {isControlsExpanded ? '◀' : '▶'}
          </span>
        </button>

        {isControlsExpanded && (
          <div className="flex flex-wrap items-center gap-2.5 animate-in fade-in duration-150">
            {/* Domain Dropdown: code words (all, cd, am, tt, wd, wt) */}
            <div className="flex items-center gap-1">
              <label
                htmlFor="qp-domain-select"
                className="text-[10px] font-mono font-bold text-slate-400 select-none"
                title="Domain (d)"
              >
                d:
              </label>
              <select
                id="qp-domain-select"
                aria-label="Domain:"
                value={activeDomain}
                disabled={disabled}
                onChange={(e) => {
                  if (onChangeDomain) {
                    onChangeDomain(e.target.value)
                  }
                }}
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
                htmlFor="qp-diff-select"
                className="text-[10px] font-mono font-bold text-slate-400 select-none"
                title="Difficulty (l)"
              >
                l:
              </label>
              <select
                id="qp-diff-select"
                aria-label="Difficulty:"
                value={activeDifficulty}
                disabled={disabled}
                onChange={(e) => {
                  if (onChangeDifficulty) {
                    onChangeDifficulty(e.target.value)
                  } else if (onSelectDifficulty) {
                    onSelectDifficulty(e.target.value)
                  }
                }}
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

            {/* Timer Dropdown: code words */}
            <div className="flex items-center gap-1">
              <label
                htmlFor="qp-timer-select"
                className="text-[10px] font-mono font-bold text-slate-400 select-none"
                title="Timer (t)"
              >
                t:
              </label>
              <select
                id="qp-timer-select"
                aria-label="Timer:"
                title="Question Timer Duration"
                value={timerDurationSeconds}
                disabled={disabled}
                onChange={(e) => onSetTimerDuration?.(Number(e.target.value))}
                className="text-[10px] md:text-[11px] font-mono font-bold bg-white hover:bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 shadow-2xs focus:ring-1 focus:ring-slate-400 focus:outline-none cursor-pointer transition-colors"
              >
                {timerOptions.map((opt) => (
                  <option key={opt.seconds} value={opt.seconds}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {onAddTimerSeconds && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAddTimerSeconds(60)}
                  className="px-1.5 py-0.5 text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded shadow-2xs transition-all cursor-pointer active:scale-95"
                  title="Add 60 seconds to timer (+60)"
                >
                  +60s
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Small written actions */}
      <div className="flex flex-wrap items-center gap-2">
        {onCompleteTurn && (
          <button
            type="button"
            disabled={disabled}
            onClick={onCompleteTurn}
            className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-40"
            title="Complete Turn"
          >
            <span>✓</span> Complete Turn
          </button>
        )}

        {onStartNextTurn && (
          <button
            type="button"
            disabled={disabled}
            onClick={onStartNextTurn}
            className="px-3 py-1 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 border border-indigo-600 rounded-lg transition-all flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-40"
            title="Start Next Team Turn"
          >
            <span>▶</span> Next Team Turn
          </button>
        )}

        {onSkipQuestion && (
          <button
            type="button"
            disabled={disabled}
            onClick={onSkipQuestion}
            className="px-2.5 py-1 text-xs font-semibold text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-40"
            title="Skip Question"
          >
            <span>⏭</span> Skip
          </button>
        )}

        {onPassQuestion && !isPassedTurn && (
          <button
            type="button"
            disabled={disabled}
            onClick={onPassQuestion}
            className="px-2.5 py-1 text-xs font-bold text-purple-800 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 border border-purple-300 rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-40"
            title="Pass Question to Next Team (No Elimination for Current Team)"
          >
            <span>🔁</span> Pass It On
          </button>
        )}

        {answerJudgment === false && !secondChanceUsed && onSecondChance && (
          <button
            type="button"
            disabled={disabled}
            onClick={onSecondChance}
            className="px-2.5 py-1 text-xs font-bold text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-40"
            title="Give Second Chance Question"
          >
            <span>↺</span> Second Chance Question
          </button>
        )}

        {isFullScreen && (
          <button
            type="button"
            onClick={() => {
              setFullScreen(false)
              if (typeof document !== 'undefined' && document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {})
              }
            }}
            className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded border border-slate-200 transition-colors cursor-pointer"
            title="Return to Dashboard"
          >
            Dashboard ↗
          </button>
        )}
      </div>
    </div>
  )

  // ─── 1. Question Hidden State (Before Organiser Clicks Display) ───────────

  if (!questionRevealed) {
    const hiddenCenterContent = (
      <div className="max-w-2xl mx-auto space-y-6 text-center my-auto py-8">
        <div>
          <h2 className="text-3xl md:text-5xl font-black text-slate-900 tracking-tight mt-1">
            Team: <span className="text-indigo-600">{activeTeamName}</span>
          </h2>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setFullScreen(true)
              try {
                if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
                  document.documentElement.requestFullscreen?.().catch(() => {})
                }
              } catch {}
              onDisplayQuestion()
            }}
            className="px-6 py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-sm md:text-base rounded-xl shadow-md transition-all hover:scale-[1.02] active:scale-95 cursor-pointer flex items-center gap-2"
          >
            <span>▶</span> Display Question & Start Timer
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setFullScreen(true)
              try {
                if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
                  document.documentElement.requestFullscreen?.().catch(() => {})
                }
              } catch {}
              onDisplayTwoQuestions()
            }}
            className="px-5 py-3.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs md:text-sm rounded-xl shadow-md transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
          >
            Display Two Questions
          </button>

          {onOpenCustomQuestion && (
            <button
              type="button"
              disabled={disabled}
              onClick={onOpenCustomQuestion}
              className="px-4 py-3.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-xs md:text-sm rounded-xl shadow-md transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <span>✍️</span> Type Custom Question
            </button>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => onSkipQuestion()}
            className="px-4 py-3.5 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs md:text-sm rounded-xl border border-slate-300 transition-colors cursor-pointer"
          >
            Skip Question
          </button>

          {onPassQuestion && !isPassedTurn && (
            <button
              type="button"
              disabled={disabled}
              onClick={onPassQuestion}
              className="px-4 py-3.5 bg-purple-50 hover:bg-purple-100 text-purple-800 font-bold text-xs md:text-sm rounded-xl border border-purple-300 transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5 cursor-pointer shadow-sm"
              title="Pass Question to Next Team (No Elimination for Current Team)"
            >
              <span>🔁</span> Pass It On
            </button>
          )}
        </div>
      </div>
    )

    if (isFullScreen) {
      return (
        <div className="fixed inset-0 w-screen h-screen min-h-screen z-50 bg-slate-100 text-slate-900 flex flex-col justify-between overflow-y-auto p-4 md:p-8 space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <div className="text-xs font-bold uppercase text-slate-400 tracking-wider">
                  {turnNumber ? `Turn ${turnNumber} • Active Team` : 'Active Team'}
                </div>
                <h2 className="text-2xl md:text-3xl font-black text-slate-900">{activeTeamName}</h2>
                {isPassedTurn && (
                  <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-black bg-purple-100 text-purple-900 border border-purple-300">
                    <span>🔁</span>
                    {activePassedQuestionIndex === 2 ? (
                      <span>Question 2 of 2: Team's Own Question</span>
                    ) : (
                      <span>
                        Question 1 of 2: Passed from {passedFromTeamName || 'Previous Team'}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <TopTimerBanner
                timer={timer}
                fallbackSeconds={timerDurationSeconds}
                onPause={onPauseTimer}
                onResume={onResumeTimer}
                disabled={disabled}
              />
            </div>
            {renderOrganizerControlStrip()}
          </div>
          {hiddenCenterContent}
        </div>
      )
    }

    return (
      <div className="p-6 bg-white border border-slate-200 rounded-xl shadow-sm space-y-4 text-center">
        {renderOrganizerControlStrip()}
        {hiddenCenterContent}
      </div>
    )
  }

  // ─── 2. Question Revealed State ──────────────────────────────────────────

  // The question text & options are strictly for full-screen presentation mode.
  // When not in full-screen presentation mode, the question is omitted from the dashboard,
  // allowing the organizer to directly see the Team Survival & Qualification Tracker.
  if (questionRevealed && !isFullScreen) {
    return null
  }

  // Single Question computed helpers
  const activeAnswerSingle = selectedOption
  const isMatchSingle = activeAnswerSingle.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()
  const canLockSingle = activeAnswerSingle.length > 0 && answerJudgment === null

  // Two Questions computed helpers
  const activeAnswerQ1 = selectedOptionQ1
  const isMatchQ1 = activeAnswerQ1.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()

  const activeAnswerQ2 = secondQuestion ? selectedOptionQ2 : ''
  const isMatchQ2 = secondQuestion
    ? activeAnswerQ2.trim().toLowerCase() === secondQuestion.correctAnswer.trim().toLowerCase()
    : false

  const renderHalfScreenQuestionCard = (
    q: ParsedQuestion,
    num: 1 | 2,
    selectedOpt: string,
    setSelectedOpt: (v: string) => void,
    checkedResult: { answer: string; isCorrect: boolean } | null,
    setCheckedResult: (res: { answer: string; isCorrect: boolean }) => void,
    showExpl: boolean,
    setShowExpl: React.Dispatch<React.SetStateAction<boolean>>,
    activeAns: string,
    isMatchAns: boolean,
  ) => {
    return (
      <div className="p-6 bg-slate-50/50 border border-slate-200 rounded-xl shadow-xs space-y-5 flex flex-col justify-between">
        <div className="space-y-4">
          {/* Card Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <span
              className={`px-2.5 py-0.5 text-xs font-black uppercase rounded border ${
                num === 1
                  ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                  : 'bg-purple-100 text-purple-800 border-purple-200'
              }`}
            >
              Question {num}
            </span>
          </div>

          {/* Question Text */}
          <h3 className="text-xl md:text-2xl font-extrabold text-slate-900 leading-snug">
            {q.questionText}
          </h3>

          {/* Options Grid (2x2) */}
          {q.options && q.options.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {q.options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx)
                const isSelected = selectedOpt === opt
                const isCorrectOpt =
                  checkedResult !== null && opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase()
                const isWrongOpt =
                  checkedResult !== null && !checkedResult.isCorrect && checkedResult.answer === opt

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setSelectedOpt(opt)
                    }}
                    className={`flex items-start text-left p-3.5 rounded-lg border text-sm font-medium transition-all ${
                      isCorrectOpt
                        ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500 text-emerald-950 font-bold'
                        : isWrongOpt
                        ? 'border-red-500 bg-red-50 ring-2 ring-red-400 text-red-950 font-bold'
                        : isSelected
                        ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500 text-indigo-950 font-bold'
                        : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <span
                      className={`flex-shrink-0 w-6 h-6 flex items-center justify-center rounded-full border font-bold text-xs mr-2.5 ${
                        isCorrectOpt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : isWrongOpt
                          ? 'bg-red-600 text-white border-red-600'
                          : isSelected
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="flex-grow leading-relaxed">{opt}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="pt-2 flex gap-3">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setCheckedResult({ answer: 'Correct', isCorrect: true })
                  if (answerJudgment === null) {
                    onLockAnswer('Correct', true)
                  }
                }}
                className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
              >
                <span>✓</span> Mark Correct
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setCheckedResult({ answer: 'Incorrect', isCorrect: false })
                  if (answerJudgment === null) {
                    onLockAnswer('Incorrect', false)
                  }
                }}
                className="flex-1 py-3 px-4 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
              >
                <span>✗</span> Mark Incorrect
              </button>
            </div>
          )}
        </div>

        {/* Action Buttons and Result Section */}
        <div className="space-y-3 pt-3 border-t border-slate-200">
          {activeAns && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setCheckedResult({
                    answer: activeAns,
                    isCorrect: isMatchAns,
                  })
                }}
                className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-lg transition-colors text-center shadow-2xs"
              >
                Check Answer
              </button>
              {answerJudgment === null && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setCheckedResult({
                      answer: activeAns,
                      isCorrect: isMatchAns,
                    })
                    onLockAnswer(activeAns, isMatchAns)
                  }}
                  className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition-colors text-center shadow-2xs"
                >
                  Lock as Turn Result
                </button>
              )}
            </div>
          )}

          {/* Result Card when Checked */}
          {checkedResult && (
            <div
              className={`p-4 rounded-xl border space-y-2 ${
                checkedResult.isCorrect
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-300 text-red-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-black uppercase tracking-wide">
                  {checkedResult.isCorrect ? '✓ Result: CORRECT' : '✗ Result: WRONG'}
                </span>
                <span className="text-xs font-semibold">
                  Said: "{checkedResult.answer}"
                </span>
              </div>
              <div className="text-xs font-semibold">
                Correct Answer: <span className="underline font-bold">{q.correctAnswer}</span>
              </div>
              {q.explanation && (
                <div className="pt-1.5 border-t border-slate-200/50">
                  <button
                    type="button"
                    onClick={() => setShowExpl((prev) => !prev)}
                    title={showExpl ? 'Hide Explanation' : 'View Explanation'}
                    aria-label={showExpl ? 'Hide Explanation' : 'View Explanation'}
                    className={`p-1 px-2 rounded border transition-colors inline-flex items-center justify-center text-xs ${
                      showExpl
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'bg-white/80 hover:bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <span>👁️</span>
                  </button>
                  {showExpl && (
                    <div className="mt-1.5 p-2 bg-white/90 border border-slate-300 rounded text-xs italic">
                      {q.explanation}
                    </div>
                  )}
                </div>
              )}
              {answerJudgment === null && (
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onLockAnswer(checkedResult.answer, checkedResult.isCorrect)}
                    className="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition-colors text-center shadow-2xs"
                  >
                    Confirm Q{num} as Turn Result ({checkedResult.isCorrect ? 'Correct' : 'Wrong'})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      className={
        isFullScreen
          ? 'fixed inset-0 w-screen h-screen min-h-screen z-50 bg-slate-100 text-slate-900 flex flex-col justify-between overflow-y-auto p-4 md:p-8 space-y-4'
          : 'p-6 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-4 w-full'
      }
    >
      <div className="space-y-3">
        {/* Top Bar: Team, Timer on top, Mode & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <div className="text-xs font-bold uppercase text-slate-400 tracking-wider">
              {turnNumber ? `Turn ${turnNumber} • Active Team` : 'Active Team'}
            </div>
            <h2 className="text-2xl md:text-3xl font-black text-slate-900">{activeTeamName}</h2>
            {isPassedTurn && (
              <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-black bg-purple-100 text-purple-900 border border-purple-300">
                <span>🔁</span>
                {activePassedQuestionIndex === 2 ? (
                  <span>Question 2 of 2: Team's Own Question</span>
                ) : (
                  <span>
                    Question 1 of 2: Passed from {passedFromTeamName || 'Previous Team'}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Prominent Timer on Top */}
          <TopTimerBanner
            timer={timer}
            fallbackSeconds={timerDurationSeconds}
            onPause={onPauseTimer}
            onResume={onResumeTimer}
            onAddSeconds={onAddTimerSeconds}
            disabled={disabled}
          />

          <div className="flex items-center gap-2">
            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => {
                if (isFullScreen) {
                  setFullScreen(false)
                  if (typeof document !== 'undefined' && document.fullscreenElement) {
                    document.exitFullscreen?.().catch(() => {})
                  }
                } else {
                  setFullScreen(true)
                  try {
                    if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
                      document.documentElement.requestFullscreen?.().catch(() => {})
                    }
                  } catch {}
                }
              }}
              className={`px-3.5 py-2 text-xs font-bold rounded-lg border transition-colors flex items-center gap-1.5 shadow-2xs ${
                isFullScreen
                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border-slate-300'
                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
              }`}
              title={isFullScreen ? 'Exit Full Screen Presentation' : 'Enter Full Screen Presentation'}
            >
              <span>{isFullScreen ? '⤓' : '⛶'}</span>
              <span>{isFullScreen ? 'Exit Full Screen' : 'Full Screen'}</span>
            </button>

            {secondQuestion && !isPassedTurn && (
              <span className="px-2.5 py-1 text-xs font-bold uppercase rounded-md bg-purple-100 text-purple-800 border border-purple-200">
                Two Questions Displayed
              </span>
            )}
          </div>
        </div>

        {/* Organizer Control Strip with Domain, Difficulty, Timer Dropdowns and Small Written Controls */}
        {renderOrganizerControlStrip()}
      </div>

      {/* Single or Two Questions Render */}
      {(!secondQuestion || isPassedTurn) ? (
        // ── Single Question Layout ──
        <div className="space-y-6 max-w-5xl mx-auto w-full my-auto py-4">
          <div className="space-y-4">
            <h3 className="text-2xl md:text-4xl lg:text-5xl font-black text-slate-900 leading-snug text-center tracking-tight py-2">
              {currentActiveQuestion.questionText}
            </h3>

            {currentActiveQuestion.options && currentActiveQuestion.options.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {currentActiveQuestion.options.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx)
                  const isSelected = selectedOption === opt
                  const isCorrectOpt =
                    answerJudgment !== null &&
                    (opt.trim().toLowerCase() === currentActiveQuestion.correctAnswer.trim().toLowerCase() ||
                      ['A', 'B', 'C', 'D'].indexOf(currentActiveQuestion.correctAnswer.trim().toUpperCase()) === idx)
                  const isWrongOpt =
                    answerJudgment === false &&
                    (submittedAnswer === opt ||
                      selectedOption === opt ||
                      (submittedAnswer && opt.trim().toLowerCase() === submittedAnswer.trim().toLowerCase()) ||
                      (submittedAnswer &&
                        ['A', 'B', 'C', 'D'].indexOf(submittedAnswer.trim().toUpperCase()) === idx))

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={disabled || answerJudgment !== null}
                      onClick={() => {
                        setSelectedOption(opt)
                      }}
                      className={`flex items-start text-left p-4 md:p-5 rounded-2xl border-2 text-base md:text-xl font-bold transition-all shadow-xs ${
                        isCorrectOpt
                          ? 'border-emerald-600 bg-emerald-100 ring-4 ring-emerald-500 text-emerald-950 font-black shadow-lg scale-[1.02]'
                          : isWrongOpt
                          ? 'border-red-600 bg-red-100 ring-4 ring-red-500 text-red-950 font-black shadow-lg scale-[1.02]'
                          : isSelected
                          ? 'border-indigo-600 bg-indigo-50 ring-4 ring-indigo-500 text-indigo-950 font-black shadow-sm'
                          : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      <span
                        className={`flex-shrink-0 w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl border-2 font-black text-sm md:text-base mr-3.5 ${
                          isCorrectOpt
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : isWrongOpt
                            ? 'bg-red-600 text-white border-red-600 shadow-sm'
                            : isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {isCorrectOpt ? '✓' : isWrongOpt ? '✗' : letter}
                      </span>
                      <span className="flex-grow leading-relaxed pt-0.5">{opt}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Answer Submission & Verification Area for Single Question with Options */}
          {currentActiveQuestion.options && currentActiveQuestion.options.length > 0 && answerJudgment === null && activeAnswerSingle && (
            <div className="pt-3 border-t border-slate-200 max-w-2xl mx-auto w-full">
              <button
                type="button"
                disabled={disabled || !canLockSingle}
                onClick={() => onLockAnswer(activeAnswerSingle, isMatchSingle)}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-base rounded-xl shadow-md transition-all hover:scale-[1.01] active:scale-95 text-center cursor-pointer"
              >
                Lock Answer
              </button>
            </div>
          )}

          {/* Adjudication for Custom / Verbal Question without Options */}
          {(!currentActiveQuestion.options || currentActiveQuestion.options.length === 0) && answerJudgment === null && (
            <div className="pt-4 max-w-2xl mx-auto w-full space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onLockAnswer('Correct', true)}
                  className="py-4 px-6 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-base md:text-lg rounded-2xl shadow-lg transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="text-2xl">✓</span>
                  <span>Mark Correct</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onLockAnswer('Incorrect', false)}
                  className="py-4 px-6 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold text-base md:text-lg rounded-2xl shadow-lg transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="text-2xl">✗</span>
                  <span>Mark Incorrect</span>
                </button>
              </div>
            </div>
          )}

          {/* Result Revealed State for Single Question (Correct Answer) */}
          {answerJudgment === true && (
            <div className="max-w-2xl mx-auto w-full p-4 md:p-5 rounded-2xl border-2 space-y-3 shadow-lg bg-emerald-50/90 border-emerald-400 text-emerald-950">
              <div className="flex items-center justify-center gap-2 text-base md:text-xl font-black uppercase tracking-wide">
                <span>✓ ANSWER MARKED CORRECT</span>
              </div>

              {currentActiveQuestion.explanation && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowExplanation((prev) => !prev)}
                    title={showExplanation ? 'Hide Organiser Explanation' : 'View Explanation (Organiser Only)'}
                    aria-label={showExplanation ? 'Hide Organiser Explanation' : 'View Explanation (Organiser Only)'}
                    className={`p-1.5 px-2.5 rounded-lg border shadow-2xs transition-all inline-flex items-center justify-center text-base ${
                      showExplanation
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'bg-white/80 hover:bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <span>👁️</span>
                  </button>

                  {showExplanation && (
                    <div className="mt-2 p-3 bg-white/90 border border-slate-300 rounded-xl text-xs text-slate-900 shadow-2xs space-y-1">
                      <div className="font-bold text-slate-500 uppercase text-[10px] tracking-wider">
                        Organiser-Only Explanation:
                      </div>
                      <div className="italic leading-relaxed font-medium">
                        {currentActiveQuestion.explanation}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Actions on judgment */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-current/20">
                {isPassedTurn && activePassedQuestionIndex === 1 && onProceedToSecondQuestion ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onProceedToSecondQuestion}
                    className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all ml-auto cursor-pointer hover:scale-[1.02] active:scale-95 flex items-center gap-1.5"
                  >
                    <span>🎯</span> Proceed to Question 2 (Own Question) →
                  </button>
                ) : (onStartNextTurn || onCompleteTurn) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (onStartNextTurn) {
                        onStartNextTurn()
                      } else if (onCompleteTurn) {
                        onCompleteTurn()
                      }
                    }}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all ml-auto cursor-pointer hover:scale-[1.02] active:scale-95 flex items-center gap-1.5"
                  >
                    <span>✓</span> Next Team Turn →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        // ── Two Questions Layout (Side-by-Side: Half Screen Each) ──
        <div className="space-y-6 max-w-7xl mx-auto w-full my-auto py-2">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {renderHalfScreenQuestionCard(
              question,
              1,
              selectedOptionQ1,
              setSelectedOptionQ1,
              checkedQ1,
              setCheckedQ1,
              showExplanationQ1,
              setShowExplanationQ1,
              activeAnswerQ1,
              isMatchQ1,
            )}

            {renderHalfScreenQuestionCard(
              secondQuestion,
              2,
              selectedOptionQ2,
              setSelectedOptionQ2,
              checkedQ2,
              setCheckedQ2,
              showExplanationQ2,
              setShowExplanationQ2,
              activeAnswerQ2,
              isMatchQ2,
            )}
          </div>

          {/* Turn Result summary when locked in two-questions mode */}
          {answerJudgment !== null && (
            <div
              className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                answerJudgment
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-300 text-red-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-black uppercase tracking-wide">
                  {answerJudgment ? '✓ Turn Result: CORRECT' : '✗ Turn Result: WRONG'}
                </span>
                {submittedAnswer && (
                  <span className="text-xs font-semibold">
                    (Locked Answer: "{submittedAnswer}")
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {answerJudgment === false && !secondChanceUsed && onSecondChance && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onSecondChance}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>↺</span> Give Second Chance Question
                  </button>
                )}

                {(onStartNextTurn || onCompleteTurn) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (onStartNextTurn) {
                        onStartNextTurn()
                      } else if (onCompleteTurn) {
                        onCompleteTurn()
                      }
                    }}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg shadow-sm transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <span>✓</span> Next Team Turn →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
