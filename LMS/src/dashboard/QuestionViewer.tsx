/**
 * Question Viewer Component
 *
 * Displays the current turn's assigned question, 4 options,
 * answer comparison, explanation, and organizer judgment controls.
 */

import React, { useState } from 'react'
import type { ParsedQuestion } from '../questions/csv-parser'
import { TurnPhase } from '../engine/types'

interface QuestionViewerProps {
  question: ParsedQuestion | null
  turnPhase: TurnPhase
  submittedAnswer: string | null
  answerJudgment: boolean | null
  onSubmitAndJudge: (answer: string, isCorrect: boolean) => void
  disabled?: boolean
}

export const QuestionViewer: React.FC<QuestionViewerProps> = ({
  question,
  turnPhase,
  submittedAnswer,
  answerJudgment,
  onSubmitAndJudge,
  disabled,
}) => {
  const [selectedOption, setSelectedOption] = useState<string>('')
  const [customAnswer, setCustomAnswer] = useState<string>('')

  if (!question) {
    return (
      <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg">
        <p className="text-slate-500 font-medium">No question currently active for this turn.</p>
        <p className="text-xs text-slate-400 mt-1">
          Questions are selected automatically at turn start.
        </p>
      </div>
    )
  }

  const activeAnswer = selectedOption || customAnswer
  const isMatch = activeAnswer.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()
  const canJudge = (turnPhase === TurnPhase.QuestionActive || turnPhase === TurnPhase.TimerExpired || turnPhase === TurnPhase.PreQuestion) && activeAnswer.length > 0

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-lg shadow-sm">
      {/* Header Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-bold uppercase rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
            {question.domain.replace('_', ' ')}
          </span>
          <span
            className={`px-2.5 py-1 text-xs font-bold uppercase rounded border ${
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

        <div className="text-xs font-medium text-slate-500">
          Turn Phase: <span className="font-semibold text-slate-800 uppercase">{turnPhase.replace('_', ' ')}</span>
        </div>
      </div>

      {/* Question Text */}
      <div className="mb-6">
        <h2 className="text-2xl md:text-3xl font-bold text-slate-900 leading-snug">
          {question.questionText}
        </h2>
      </div>

      {/* 4 Options Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
        {question.options.map((opt, idx) => {
          const letter = String.fromCharCode(65 + idx)
          const isSelected = selectedOption === opt

          let btnClass = 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
          if (isSelected) {
            btnClass = 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500 text-indigo-900'
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => {
                setSelectedOption(opt)
                setCustomAnswer('')
              }}
              className={`flex items-start text-left p-3.5 rounded-lg border text-base transition-all ${btnClass}`}
            >
              <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-full bg-white border border-slate-300 font-bold text-xs text-slate-700 mr-3">
                {letter}
              </span>
              <span className="flex-grow font-medium leading-relaxed">{opt}</span>
            </button>
          )
        })}
      </div>

      {/* Custom Answer Input */}
      <div className="mb-4">
        <label className="block text-xs font-semibold text-slate-600 mb-1">
          Or Enter Team&apos;s Submitted Answer:
        </label>
        <input
          type="text"
          value={customAnswer}
          onChange={(e) => {
            setCustomAnswer(e.target.value)
            setSelectedOption('')
          }}
          disabled={disabled}
          placeholder="Type answer text here if not clicking options above..."
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {/* Verification & Organizer Adjudication Area */}
      {activeAnswer && (
        <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              System Verification Preview:
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded ${
                isMatch ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
              }`}
            >
              {isMatch ? 'Matches Correct Answer' : 'Does NOT Match Correct Answer'}
            </span>
          </div>

          <div className="text-sm text-slate-700 mb-1">
            <strong>Expected Answer:</strong> <span className="text-emerald-700 font-semibold">{question.correctAnswer}</span>
          </div>
          <div className="text-xs text-slate-500 italic mb-4">
            <strong>Explanation:</strong> {question.explanation}
          </div>

          {/* Organizer Confirmation Buttons */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={disabled || !canJudge}
              onClick={() => onSubmitAndJudge(activeAnswer, true)}
              className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm rounded-md shadow-sm transition-colors text-center"
            >
              Confirm as CORRECT
            </button>
            <button
              type="button"
              disabled={disabled || !canJudge}
              onClick={() => onSubmitAndJudge(activeAnswer, false)}
              className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-sm rounded-md shadow-sm transition-colors text-center"
            >
              Confirm as WRONG (Elimination Wheel)
            </button>
          </div>
        </div>
      )}

      {/* Resolved State Display */}
      {answerJudgment !== null && (
        <div
          className={`mt-4 p-3 rounded-lg border text-sm font-semibold flex items-center justify-between ${
            answerJudgment
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          <span>
            Judgment Recorded: {answerJudgment ? 'CORRECT' : 'WRONG'}
          </span>
          <span className="text-xs font-normal">
            {submittedAnswer ? `Submitted: "${submittedAnswer}"` : ''}
          </span>
        </div>
      )}
    </div>
  )
}
