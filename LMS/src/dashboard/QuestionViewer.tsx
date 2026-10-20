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
  disabled,
}) => {
  // Single question state
  const [selectedOption, setSelectedOption] = useState<string>('')
  const [customAnswer, setCustomAnswer] = useState<string>('')
  const [showExplanation, setShowExplanation] = useState<boolean>(false)

  // Two questions state: Question 1
  const [selectedOptionQ1, setSelectedOptionQ1] = useState<string>('')
  const [customAnswerQ1, setCustomAnswerQ1] = useState<string>('')
  const [checkedQ1, setCheckedQ1] = useState<{ answer: string; isCorrect: boolean } | null>(null)
  const [showExplanationQ1, setShowExplanationQ1] = useState<boolean>(false)

  // Two questions state: Question 2
  const [selectedOptionQ2, setSelectedOptionQ2] = useState<string>('')
  const [customAnswerQ2, setCustomAnswerQ2] = useState<string>('')
  const [checkedQ2, setCheckedQ2] = useState<{ answer: string; isCorrect: boolean } | null>(null)
  const [showExplanationQ2, setShowExplanationQ2] = useState<boolean>(false)

  const [customTimerInput, setCustomTimerInput] = useState<string>(String(timerDurationSeconds))
  const [appliedNotice, setAppliedNotice] = useState<boolean>(false)
  const [timerError, setTimerError] = useState<string | null>(null)

  useEffect(() => {
    setCustomTimerInput(String(timerDurationSeconds))
  }, [timerDurationSeconds])

  useEffect(() => {
    setSelectedOption('')
    setCustomAnswer('')
    setShowExplanation(false)
    setSelectedOptionQ1('')
    setCustomAnswerQ1('')
    setCheckedQ1(null)
    setShowExplanationQ1(false)
    setSelectedOptionQ2('')
    setCustomAnswerQ2('')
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
              onClick={onDisplayQuestion}
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95"
            >
              Display Question & Start Timer
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onDisplayTwoQuestions}
              className="px-6 py-3 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all hover:scale-[1.02] active:scale-95"
            >
              Display Two Questions
            </button>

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

  // Single Question computed helpers
  const activeAnswerSingle = selectedOption || customAnswer
  const isMatchSingle = activeAnswerSingle.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()
  const canLockSingle = activeAnswerSingle.length > 0 && answerJudgment === null

  // Two Questions computed helpers
  const activeAnswerQ1 = selectedOptionQ1 || customAnswerQ1
  const isMatchQ1 = activeAnswerQ1.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()

  const activeAnswerQ2 = secondQuestion ? (selectedOptionQ2 || customAnswerQ2) : ''
  const isMatchQ2 = secondQuestion
    ? activeAnswerQ2.trim().toLowerCase() === secondQuestion.correctAnswer.trim().toLowerCase()
    : false

  const renderHalfScreenQuestionCard = (
    q: ParsedQuestion,
    num: 1 | 2,
    selectedOpt: string,
    setSelectedOpt: (v: string) => void,
    customAns: string,
    setCustomAns: (v: string) => void,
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
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <span
                className={`px-2.5 py-0.5 text-xs font-black uppercase rounded border ${
                  num === 1
                    ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                    : 'bg-purple-100 text-purple-800 border-purple-200'
                }`}
              >
                Question {num}
              </span>
              <span className="px-2 py-0.5 text-xs font-bold uppercase rounded bg-slate-100 text-slate-700 border border-slate-200">
                {q.domain.replace('_', ' ')}
              </span>
              <span
                className={`px-2 py-0.5 text-xs font-bold uppercase rounded border ${
                  q.difficulty === 'easy'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : q.difficulty === 'medium'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {q.difficulty}
              </span>
            </div>
            <span className="text-xs font-mono text-slate-400">ID: {q.name}</span>
          </div>

          {/* Question Text */}
          <h3 className="text-xl md:text-2xl font-extrabold text-slate-900 leading-snug">
            {q.questionText}
          </h3>

          {/* Options Grid (2x2) */}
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
                    setCustomAns('')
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

          {/* Custom / Verbal Answer Input */}
          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Selected or Custom Verbal Answer:
            </label>
            <input
              type="text"
              value={customAns}
              onChange={(e) => {
                setCustomAns(e.target.value)
                setSelectedOpt('')
              }}
              disabled={disabled}
              placeholder="Select option above or type verbal answer..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium bg-white"
            />
          </div>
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
                    className="px-2 py-0.5 bg-white/80 hover:bg-white text-slate-800 text-[11px] font-semibold rounded border border-slate-300 transition-colors"
                  >
                    {showExpl ? '🔒 Hide Explanation' : '👁️ View Explanation'}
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
    <div className="p-6 bg-white border border-slate-200 rounded-xl shadow-sm space-y-6">
      {/* Top Bar: Team, Mode & Skip Control */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <span className="text-xs font-bold uppercase text-slate-400 tracking-wider">Active Team</span>
          <h2 className="text-2xl font-black text-slate-900">{activeTeamName}</h2>
        </div>

        <div className="flex items-center gap-2">
          {secondQuestion && (
            <span className="px-2.5 py-1 text-xs font-bold uppercase rounded-md bg-purple-100 text-purple-800 border border-purple-200">
              Two Questions Displayed
            </span>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => onSkipQuestion()}
            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold rounded border border-amber-300 transition-colors"
          >
            Skip Question & Next Team
          </button>
        </div>
      </div>

      {/* Single or Two Questions Render */}
      {!secondQuestion ? (
        // ── Single Question Layout ──
        <div className="space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 text-xs font-bold uppercase rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                {question.domain.replace('_', ' ')}
              </span>
              <span
                className={`px-2.5 py-0.5 text-xs font-bold uppercase rounded border ${
                  question.difficulty === 'easy'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : question.difficulty === 'medium'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {question.difficulty}
              </span>
              <span className="text-xs font-mono text-slate-400">ID: {question.name}</span>
            </div>

            <h3 className="text-2xl md:text-3xl font-extrabold text-slate-900 leading-snug">
              {question.questionText}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              {question.options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx)
                const isSelected = selectedOption === opt
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled || answerJudgment !== null}
                    onClick={() => {
                      setSelectedOption(opt)
                      setCustomAnswer('')
                    }}
                    className={`flex items-start text-left p-4 rounded-lg border text-base font-medium transition-all ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500 text-indigo-950 font-bold'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-full bg-white border border-slate-300 font-bold text-xs text-slate-700 mr-3">
                      {letter}
                    </span>
                    <span className="flex-grow leading-relaxed">{opt}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Answer Submission & Verification Area for Single Question */}
          {answerJudgment === null && (
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Selected or Custom Verbal Answer:
                </label>
                <input
                  type="text"
                  value={customAnswer}
                  onChange={(e) => {
                    setCustomAnswer(e.target.value)
                    setSelectedOption('')
                  }}
                  disabled={disabled}
                  placeholder="Select an option above or type verbal answer here..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>

              {activeAnswerSingle && (
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={disabled || !canLockSingle}
                    onClick={() => onLockAnswer(activeAnswerSingle, isMatchSingle)}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-sm rounded-lg shadow-sm transition-colors text-center"
                  >
                    Lock Answer
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Result Revealed State for Single Question */}
          {answerJudgment !== null && (
            <div
              className={`p-5 rounded-xl border space-y-2 ${
                answerJudgment
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-300 text-red-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-black uppercase tracking-wide">
                  {answerJudgment ? '✓ Result: CORRECT' : '✗ Result: WRONG'}
                </span>
                <span className="text-xs font-semibold">
                  {submittedAnswer ? `Team Said: "${submittedAnswer}"` : ''}
                </span>
              </div>

              <div className="text-sm font-semibold">
                Correct Answer: <span className="underline font-bold">{question.correctAnswer}</span>
              </div>

              {question.explanation && (
                <div className="pt-2 border-t border-slate-200/50">
                  <button
                    type="button"
                    onClick={() => setShowExplanation((prev) => !prev)}
                    className="px-3 py-1 bg-white/80 hover:bg-white text-slate-800 text-xs font-semibold rounded border border-slate-300 shadow-2xs transition-colors flex items-center gap-1.5"
                  >
                    <span>{showExplanation ? '🔒 Hide Organiser Explanation' : '👁️ View Explanation (Organiser Only)'}</span>
                  </button>

                  {showExplanation && (
                    <div className="mt-2 p-3 bg-white/90 border border-slate-300 rounded-lg text-xs text-slate-900 shadow-2xs space-y-1">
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

              {/* Second Chance Action */}
              {answerJudgment === false && (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-red-200">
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
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        // ── Two Questions Layout (Side-by-Side: Half Screen Each) ──
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {renderHalfScreenQuestionCard(
              question,
              1,
              selectedOptionQ1,
              setSelectedOptionQ1,
              customAnswerQ1,
              setCustomAnswerQ1,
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
              customAnswerQ2,
              setCustomAnswerQ2,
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
