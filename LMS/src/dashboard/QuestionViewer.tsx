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
import { TurnPhase } from '../engine/types'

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
  onDisplayQuestion: () => void
  onDisplayTwoQuestions: () => void
  onSkipQuestion: () => void
  onLockAnswer: (answer: string, isCorrect: boolean) => void
  onSecondChance?: () => void
  onSelectDifficulty?: (diff: string) => void
  onSetTimerDuration?: (seconds: number) => void
  disabled?: boolean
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
  activeDomain = 'all',
  activeDifficulty = 'all',
  timerDurationSeconds = 30,
  selectedDifficulty = 'all',
  difficultyCounts,
  onDisplayQuestion,
  onDisplayTwoQuestions,
  onSkipQuestion,
  onLockAnswer,
  onSecondChance,
  onSelectDifficulty,
  onSetTimerDuration,
  disabled,
}) => {
  const [selectedOption, setSelectedOption] = useState<string>('')
  const [customAnswer, setCustomAnswer] = useState<string>('')
  const [activeQuestionTarget, setActiveQuestionTarget] = useState<'q1' | 'q2'>('q1')
  const [customTimerInput, setCustomTimerInput] = useState<string>(String(timerDurationSeconds))
  const [appliedNotice, setAppliedNotice] = useState<boolean>(false)
  const [timerError, setTimerError] = useState<string | null>(null)
  const [showExplanation, setShowExplanation] = useState<boolean>(false)

  useEffect(() => {
    setCustomTimerInput(String(timerDurationSeconds))
  }, [timerDurationSeconds])

  useEffect(() => {
    setSelectedOption('')
    setCustomAnswer('')
    setActiveQuestionTarget('q1')
    setShowExplanation(false)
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
          <div className="inline-block px-3 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold uppercase rounded-full tracking-wide">
            Turn Ready • Question Hidden
          </div>

          <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Team: <span className="text-indigo-600">{activeTeamName}</span>
          </h2>

          <p className="text-sm text-slate-600">
            The question is currently hidden from the projector and team.
            Click below when the team is ready to begin.
          </p>

          {/* Global Question Filters Badge */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs flex flex-wrap items-center justify-center gap-3">
            <span className="font-semibold text-slate-500">Active Global Filters:</span>
            <span className="px-2.5 py-0.5 bg-indigo-100 text-indigo-800 font-bold rounded-md uppercase">
              Domain: {activeDomain || 'all'}
            </span>
            <span className="px-2.5 py-0.5 bg-indigo-100 text-indigo-800 font-bold rounded-md uppercase">
              Difficulty: {activeDifficulty || 'all'}
            </span>
          </div>

          {/* Timer Duration Configuration for Current Question */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-left">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-600">
              <span>Question Timer Duration:</span>
              <span className="text-indigo-600 font-extrabold text-sm">
                {timerDurationSeconds}s configured
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Quick presets:</span>
              {[15, 30, 45, 60, 90].map((presetSec) => (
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

          {/* Difficulty selection controls (for quick turn override / tests) */}
          {difficultyCounts && (
            <div className="pt-1 flex flex-col items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">
                Difficulty for this Turn:
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {(['all', 'easy', 'hard'] as const).map((diff) => {
                  const isSelected = selectedDifficulty === diff
                  const count = diff === 'all' ? difficultyCounts.all : difficultyCounts[diff] ?? 0
                  return (
                    <button
                      key={diff}
                      type="button"
                      disabled={disabled}
                      onClick={() => onSelectDifficulty && onSelectDifficulty(diff)}
                      className={`px-3.5 py-1 text-xs font-bold rounded-full border transition-all ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm ring-2 ring-indigo-300'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                      }`}
                    >
                      {diff === 'all' ? 'Any (Auto)' : diff.charAt(0).toUpperCase() + diff.slice(1)}
                      {count !== null && count !== undefined ? ` (${count})` : ''}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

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
              onClick={() => {
                if (window.confirm(`Skip turn for ${activeTeamName} and immediately move to the next eligible team?`)) {
                  onSkipQuestion()
                }
              }}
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

  const targetQuestion = activeQuestionTarget === 'q2' && secondQuestion ? secondQuestion : question
  const activeAnswer = selectedOption || customAnswer
  const isMatch = activeAnswer.trim().toLowerCase() === targetQuestion.correctAnswer.trim().toLowerCase()
  const canLock = activeAnswer.length > 0 && answerJudgment === null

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
            onClick={() => {
              if (window.confirm(`Skip this question/turn and advance immediately to the next eligible team?`)) {
                onSkipQuestion()
              }
            }}
            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold rounded border border-amber-300 transition-colors"
          >
            Skip Question & Next Team
          </button>
        </div>
      </div>

      {/* Single or Two Questions Render */}
      {!secondQuestion ? (
        // ── Single Question Layout ──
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
      ) : (
        // ── Two Questions Layout (Side-by-Side) ──
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Question 1 Card */}
            <div
              onClick={() => setActiveQuestionTarget('q1')}
              className={`p-5 rounded-xl border transition-all cursor-pointer ${
                activeQuestionTarget === 'q1'
                  ? 'border-indigo-500 bg-indigo-50/30 ring-2 ring-indigo-400'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-extrabold uppercase text-indigo-700">Question 1</span>
                <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  {question.domain} • {question.difficulty}
                </span>
              </div>
              <h4 className="text-xl font-bold text-slate-900 mb-4">{question.questionText}</h4>
              <div className="space-y-2">
                {question.options.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx)
                  const isSelected = activeQuestionTarget === 'q1' && selectedOption === opt
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={disabled || answerJudgment !== null}
                      onClick={(e) => {
                        e.stopPropagation()
                        setActiveQuestionTarget('q1')
                        setSelectedOption(opt)
                        setCustomAnswer('')
                      }}
                      className={`w-full flex items-start text-left p-2.5 rounded-lg border text-sm font-medium transition-all ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-100 text-indigo-950 font-bold'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <span className="w-5 h-5 flex items-center justify-center rounded-full bg-white border border-slate-300 font-bold text-[10px] text-slate-700 mr-2 flex-shrink-0">
                        {letter}
                      </span>
                      <span>{opt}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Question 2 Card */}
            <div
              onClick={() => setActiveQuestionTarget('q2')}
              className={`p-5 rounded-xl border transition-all cursor-pointer ${
                activeQuestionTarget === 'q2'
                  ? 'border-purple-500 bg-purple-50/30 ring-2 ring-purple-400'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-extrabold uppercase text-purple-700">Question 2</span>
                <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  {secondQuestion.domain} • {secondQuestion.difficulty}
                </span>
              </div>
              <h4 className="text-xl font-bold text-slate-900 mb-4">{secondQuestion.questionText}</h4>
              <div className="space-y-2">
                {secondQuestion.options.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx)
                  const isSelected = activeQuestionTarget === 'q2' && selectedOption === opt
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={disabled || answerJudgment !== null}
                      onClick={(e) => {
                        e.stopPropagation()
                        setActiveQuestionTarget('q2')
                        setSelectedOption(opt)
                        setCustomAnswer('')
                      }}
                      className={`w-full flex items-start text-left p-2.5 rounded-lg border text-sm font-medium transition-all ${
                        isSelected
                          ? 'border-purple-600 bg-purple-100 text-purple-950 font-bold'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <span className="w-5 h-5 flex items-center justify-center rounded-full bg-white border border-slate-300 font-bold text-[10px] text-slate-700 mr-2 flex-shrink-0">
                        {letter}
                      </span>
                      <span>{opt}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Answer Submission & Verification Area */}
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

          {activeAnswer && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between text-xs font-bold uppercase">
                <span>Selected Answer: &quot;{activeAnswer}&quot;</span>
                <span
                  className={`px-2 py-0.5 rounded ${
                    isMatch ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}
                >
                  {isMatch ? 'Matches Question Bank' : 'Does Not Match Question Bank'}
                </span>
              </div>

              <div className="text-xs text-slate-600">
                <strong>Expected Answer:</strong> <span className="font-semibold text-emerald-700">{targetQuestion.correctAnswer}</span>
              </div>

              <button
                type="button"
                disabled={disabled || !canLock}
                onClick={() => onLockAnswer(activeAnswer, isMatch)}
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-sm rounded-lg shadow-sm transition-colors text-center"
              >
                Lock Answer
              </button>
            </div>
          )}
        </div>
      )}

      {/* Result Revealed State */}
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
            Correct Answer: <span className="underline font-bold">{targetQuestion.correctAnswer}</span>
          </div>

          {targetQuestion.explanation && (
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
                    {targetQuestion.explanation}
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
  )
}
