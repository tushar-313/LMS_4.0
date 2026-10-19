/**
 * Timer Display Component
 *
 * High-visibility countdown display optimized for projector visibility.
 * Implements absolute deadline recovery, countdown audio cue, and manual organiser duration edits.
 */

import React, { useEffect, useState } from 'react'
import { TimerStatus } from '../engine/types'
import type { TimerState } from '../engine/types'
import { timerAudio } from './timer-audio'

interface TimerDisplayProps {
  timer: TimerState
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onExpire: () => void
  onSetDuration?: (seconds: number) => void
  disabled?: boolean
}

export const TimerDisplay: React.FC<TimerDisplayProps> = ({
  timer,
  onStart,
  onPause,
  onResume,
  onExpire,
  onSetDuration,
  disabled,
}) => {
  const [displaySeconds, setDisplaySeconds] = useState<number>(() => {
    if (timer.status === TimerStatus.Running && timer.deadlineMs) {
      return Math.max(0, Math.ceil((timer.deadlineMs - Date.now()) / 1000))
    }
    return Math.ceil(timer.remainingMs / 1000)
  })

  const [isEditing, setIsEditing] = useState(false)
  const [customSeconds, setCustomSeconds] = useState<string>(() =>
    String(Math.round(timer.totalDurationMs / 1000))
  )

  useEffect(() => {
    if (timer.status !== TimerStatus.Running || !timer.deadlineMs) {
      setDisplaySeconds(Math.ceil(timer.remainingMs / 1000))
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
  }, [timer.status, timer.deadlineMs, timer.remainingMs])

  const isExpired = timer.status === TimerStatus.Expired || (timer.status === TimerStatus.Running && displaySeconds === 0)
  const isRunning = timer.status === TimerStatus.Running
  const isPaused = timer.status === TimerStatus.Paused

  // Color selection
  let timerColor = 'text-emerald-700 bg-emerald-50 border-emerald-300'
  if (isExpired) {
    timerColor = 'text-red-700 bg-red-100 border-red-400 animate-pulse'
  } else if (displaySeconds <= 5) {
    timerColor = 'text-red-600 bg-red-50 border-red-300'
  } else if (displaySeconds <= 15) {
    timerColor = 'text-amber-600 bg-amber-50 border-amber-300'
  }

  const handleSaveDuration = (e: React.FormEvent) => {
    e.preventDefault()
    const sec = Math.floor(Number(customSeconds))
    if (!isNaN(sec) && sec >= 1 && sec <= 600 && onSetDuration) {
      onSetDuration(sec)
      setIsEditing(false)
    }
  }

  return (
    <div className="flex flex-col items-center justify-center p-4 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="flex items-center justify-between w-full mb-1 px-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Countdown Timer
        </span>

        {onSetDuration && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setCustomSeconds(String(Math.max(1, displaySeconds)))
              setIsEditing(!isEditing)
            }}
            className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold underline"
          >
            {isEditing ? 'Close' : 'Edit Duration'}
          </button>
        )}
      </div>

      {/* Inline Duration Edit Form */}
      {isEditing && onSetDuration && (
        <form onSubmit={handleSaveDuration} className="w-full mb-3 p-2.5 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
            Duration (sec):
          </label>
          <input
            type="number"
            min="1"
            max="600"
            value={customSeconds}
            onChange={(e) => setCustomSeconds(e.target.value)}
            className="w-20 px-2 py-1 text-xs border border-slate-300 rounded font-mono font-bold text-center focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <button
            type="submit"
            className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded transition-colors"
          >
            Confirm
          </button>
        </form>
      )}

      <div
        className={`px-8 py-3 rounded-lg border-2 font-mono text-6xl md:text-7xl font-extrabold tracking-tight ${timerColor} transition-colors`}
      >
        {String(displaySeconds).padStart(2, '0')}s
      </div>

      <div className="mt-2 text-xs font-medium text-slate-500">
        Status: <span className="font-semibold text-slate-700 capitalize">{timer.status}</span>
        <span className="ml-2 text-slate-400">
          (Base: {Math.round(timer.totalDurationMs / 1000)}s)
        </span>
      </div>

      {isExpired && (
        <div className="mt-3 px-3 py-1.5 text-xs font-bold text-red-800 bg-red-100 border border-red-300 rounded text-center">
          TIME EXPIRED — Organizer adjudication required. Not automatically judged.
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2 justify-center">
        {timer.status === TimerStatus.Inactive && (
          <button
            type="button"
            onClick={() => {
              timerAudio.initOrResume()
              onStart()
            }}
            disabled={disabled}
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
          >
            Start Timer
          </button>
        )}

        {isRunning && (
          <>
            <button
              type="button"
              onClick={() => {
                timerAudio.reset()
                onPause()
              }}
              disabled={disabled}
              className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
            >
              Pause Timer
            </button>
            <button
              type="button"
              onClick={() => {
                timerAudio.reset()
                onExpire()
              }}
              disabled={disabled}
              className="px-4 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
            >
              Expire Timer
            </button>
          </>
        )}

        {isPaused && (
          <>
            <button
              type="button"
              onClick={() => {
                timerAudio.initOrResume()
                onResume()
              }}
              disabled={disabled}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
            >
              Resume Timer
            </button>
            <button
              type="button"
              onClick={() => {
                timerAudio.reset()
                onExpire()
              }}
              disabled={disabled}
              className="px-4 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
            >
              Expire Timer
            </button>
          </>
        )}
      </div>
    </div>
  )
}
