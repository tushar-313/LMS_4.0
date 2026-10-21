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
  onDisplayQuestion: () => void
  onDisplayTwoQuestions: () => void
  onSkipQuestion: () => void
  onLockAnswer: (answer: string, isCorrect: boolean) => void
  onSecondChance?: () => void
  onSelectDifficulty?: (diff: string) => void
  onSetTimerDuration?: (seconds: number) => void
  onOpenCustomQuestion?: () => void
  disabled?: boolean
}

interface TopTimerBannerProps {
  timer?: TimerState | null
  fallbackSeconds?: number
  onPause?: () => void
  onResume?: () => void
  onExpire?: () => void
  disabled?: boolean
}

const TopTimerBanner: React.FC<TopTimerBannerProps> = ({
  timer,
  fallbackSeconds = 30,
  onPause,
  onResume,
  onExpire,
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
        <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/70 border border-current/20">
          {isExpired ? 'EXPIRED' : isPaused ? 'PAUSED' : 'COUNTDOWN'}
        </span>
      </div>

      {(onPause || onResume || onExpire) && (
        <div className="flex items-center gap-1.5">
          {isRunning && onPause && (
            <button
              type="button"
              disabled={disabled}
              onClick={onPause}
              className="px-3.5 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-2xs transition-colors flex items-center gap-1"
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
              className="px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-2xs transition-colors flex items-center gap-1"
              title="Resume Timer"
            >
              <span>▶</span> Resume
            </button>
          )}
          {!isExpired && onExpire && (
            <button
              type="button"
              disabled={disabled}
              onClick={onExpire}
              className="px-3.5 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-2xs transition-colors flex items-center gap-1"
              title="Expire Timer Now"
            >
              <span>⏹</span> Expire
            </button>
          )}
        </div>
      )}
    </div>
  )
}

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
  activeDomain: _activeDomain = 'all',
  activeDifficulty: _activeDifficulty = 'all',
  timerDurationSeconds = 30,
  selectedDifficulty: _selectedDifficulty = 'all',
  difficultyCounts: _difficultyCounts,
  timer,
  onPauseTimer,
  onResumeTimer,
  onExpireTimer,
  turnNumber,
  onCompleteTurn,
  onDisplayQuestion,
  onDisplayTwoQuestions,
  onSkipQuestion,
  onLockAnswer,
  onSecondChance,
  onSelectDifficulty: _onSelectDifficulty,
  onSetTimerDuration,
  onOpenCustomQuestion,
  disabled,
}) => {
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

  const [customTimerInput, setCustomTimerInput] = useState<string>(String(timerDurationSeconds))
  const [appliedNotice, setAppliedNotice] = useState<boolean>(false)
  const [timerError, setTimerError] = useState<string | null>(null)

  const [internalFullScreen, setInternalFullScreen] = useState<boolean>(true)
  const isFullScreen = isFullScreenProp !== undefined ? isFullScreenProp : internalFullScreen

  const setFullScreen = (val: boolean) => {
    setInternalFullScreen(val)
    if (onToggleFullScreen) {
      onToggleFullScreen(val)
    }
  }

  useEffect(() => {
    setCustomTimerInput(String(timerDurationSeconds))
  }, [timerDurationSeconds])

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
  }, [question?.id, secondQuestion?.id])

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

  // ─── 1. Question Hidden State (Before Organiser Clicks Display) ───────────

  if (!questionRevealed) {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-xl shadow-sm text-center">
        <div className="max-w-xl mx-auto space-y-4">
          <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Team: <span className="text-indigo-600">{activeTeamName}</span>
          </h2>

          {/* Timer Duration Configuration for Current Question */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-left">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-600">
              <span>Question Timer Duration:</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Quick presets:</span>
              {[10, 30, 60].map((presetSec) => (
                <button
                  key={presetSec}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setTimerError(null)
                    setCustomTimerInput(String(presetSec))
                    if (onSetTimerDuration) onSetTimerDuration(presetSec)
                  }}
                  className={`px-3 py-1 text-xs font-bold rounded-md border transition-all ${
                    timerDurationSeconds === presetSec
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {presetSec}s
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                const sec = Math.floor(Number(customTimerInput))
                if (isNaN(sec) || sec < 5 || sec > 300) {
                  setTimerError('Please enter a duration between 5 and 300 seconds.')
                  return
                }
                setTimerError(null)
                if (onSetTimerDuration) {
                  onSetTimerDuration(sec)
                  setAppliedNotice(true)
                  setTimeout(() => setAppliedNotice(false), 2000)
                }
              }}
              className="flex items-center gap-2 pt-1"
            >
              <label htmlFor="timer-duration-input" className="text-xs text-slate-600 font-semibold">
                Custom Duration (sec):
              </label>
              <input
                id="timer-duration-input"
                type="number"
                min="5"
                max="300"
                value={customTimerInput}
                onChange={(e) => {
                  setTimerError(null)
                  setCustomTimerInput(e.target.value)
                }}
                disabled={disabled}
                className="w-20 px-2.5 py-1 text-sm border border-slate-300 rounded font-semibold text-center focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={disabled || !customTimerInput}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded transition-colors shadow-2xs"
              >
                Apply
              </button>
              {appliedNotice && (
                <span className="text-xs text-emerald-600 font-bold">
                  ✓ Duration Applied!
                </span>
              )}
            </form>
            {timerError && (
              <div className="text-xs text-red-600 font-semibold pt-1">
                ⚠️ {timerError}
              </div>
            )}
          </div>


          <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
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
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95"
            >
              Display Question & Start Timer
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
              className="px-6 py-3 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95"
            >
              Display Two Questions
            </button>

            {onOpenCustomQuestion && (
              <button
                type="button"
                disabled={disabled}
                onClick={onOpenCustomQuestion}
                className="px-5 py-3 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5"
              >
                <span>✍️</span> Type Custom Question
              </button>
            )}

            <button
              type="button"
              disabled={disabled}
              onClick={() => onSkipQuestion()}
              className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-lg border border-slate-300 transition-colors"
            >
              Skip Question
            </button>
          </div>
        </div>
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
          ? 'fixed inset-0 z-50 bg-slate-100 text-slate-900 flex flex-col justify-between overflow-y-auto p-4 md:p-8'
          : 'p-6 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-6 w-full'
      }
    >
      {/* Top Bar: Team, Timer on top, Mode & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-bold uppercase text-slate-400 tracking-wider">
            {turnNumber ? `Turn ${turnNumber} • Active Team` : 'Active Team'}
          </div>
          <h2 className="text-2xl md:text-3xl font-black text-slate-900">{activeTeamName}</h2>
        </div>

        {/* Prominent Timer on Top */}
        <TopTimerBanner
          timer={timer}
          fallbackSeconds={timerDurationSeconds}
          onPause={onPauseTimer}
          onResume={onResumeTimer}
          onExpire={onExpireTimer}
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

          {secondQuestion && (
            <span className="px-2.5 py-1 text-xs font-bold uppercase rounded-md bg-purple-100 text-purple-800 border border-purple-200">
              Two Questions Displayed
            </span>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => onSkipQuestion()}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold rounded-lg border border-amber-300 transition-colors shadow-2xs"
          >
            Skip Question & Next Team
          </button>
        </div>
      </div>

      {/* Single or Two Questions Render */}
      {!secondQuestion ? (
        // ── Single Question Layout ──
        <div className="space-y-6 max-w-5xl mx-auto w-full my-auto py-4">
          <div className="space-y-4">
            <h3 className="text-2xl md:text-4xl lg:text-5xl font-black text-slate-900 leading-snug text-center tracking-tight py-2">
              {question.questionText}
            </h3>

            {question.options && question.options.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {question.options.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx)
                  const isSelected = selectedOption === opt
                  const isCorrectOpt =
                    answerJudgment !== null &&
                    opt.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()
                  const isWrongOpt =
                    answerJudgment === false &&
                    (submittedAnswer === opt || selectedOption === opt)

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
                          ? 'border-emerald-600 bg-emerald-50 ring-4 ring-emerald-500 text-emerald-950 font-black shadow-md scale-[1.01]'
                          : isWrongOpt
                          ? 'border-red-500 bg-red-50 ring-4 ring-red-400 text-red-950 font-black shadow-md'
                          : isSelected
                          ? 'border-indigo-600 bg-indigo-50 ring-4 ring-indigo-500 text-indigo-950 font-black shadow-sm'
                          : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      <span
                        className={`flex-shrink-0 w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl border-2 font-black text-sm md:text-base mr-3.5 ${
                          isCorrectOpt
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : isWrongOpt
                            ? 'bg-red-600 text-white border-red-600'
                            : isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="flex-grow leading-relaxed pt-0.5">{opt}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Answer Submission & Verification Area for Single Question with Options */}
          {question.options && question.options.length > 0 && answerJudgment === null && activeAnswerSingle && (
            <div className="pt-3 border-t border-slate-200 max-w-2xl mx-auto w-full">
              <button
                type="button"
                disabled={disabled || !canLockSingle}
                onClick={() => onLockAnswer(activeAnswerSingle, isMatchSingle)}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-base rounded-xl shadow-md transition-all hover:scale-[1.01] active:scale-95 text-center"
              >
                Lock Answer
              </button>
            </div>
          )}

          {/* Adjudication for Custom / Verbal Question without Options */}
          {(!question.options || question.options.length === 0) && answerJudgment === null && (
            <div className="pt-4 max-w-2xl mx-auto w-full space-y-4">
              <div className="text-center text-xs md:text-sm font-bold text-slate-500 uppercase tracking-wider">
                Verbal / Open-Ended Question Adjudication
              </div>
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

          {/* Result Revealed State for Single Question */}
          {answerJudgment !== null && (
            <div
              className={`max-w-2xl mx-auto w-full p-4 rounded-2xl border-2 space-y-3 shadow-md ${
                answerJudgment
                  ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                  : 'bg-red-50/70 border-red-300 text-red-950'
              }`}
            >
              <div className="flex items-center justify-center gap-2 text-base md:text-lg font-black uppercase tracking-wide">
                <span>{answerJudgment ? '✓ ANSWER MARKED CORRECT' : '✗ ANSWER MARKED INCORRECT'}</span>
              </div>
              {question.explanation && (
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
                        {question.explanation}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Actions on judgment */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-current/20">
                {answerJudgment === false ? (
                  <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                    {!secondChanceUsed && onSecondChance ? (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={onSecondChance}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5"
                      >
                        <span>↺</span> Give Second Chance Question
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-slate-500 italic">
                        {secondChanceUsed ? 'Second Chance already used for this turn.' : ''}
                      </span>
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
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg shadow-sm transition-all ml-auto flex items-center gap-1"
                      >
                        <span>🎡</span> Proceed to Wheel / Elimination
                      </button>
                    )}
                  </div>
                ) : (
                  isFullScreen && onCompleteTurn && (
                    <button
                      type="button"
                      onClick={() => {
                        setFullScreen(false)
                        if (typeof document !== 'undefined' && document.fullscreenElement) {
                          document.exitFullscreen?.().catch(() => {})
                        }
                        onCompleteTurn()
                      }}
                      className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all ml-auto"
                    >
                      ✓ Complete Turn & Next
                    </button>
                  )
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

              {answerJudgment === false && !secondChanceUsed && onSecondChance && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onSecondChance}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5"
                >
                  <span>↺</span> Give Second Chance Question
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
