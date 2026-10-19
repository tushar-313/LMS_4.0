/**
 * Timer Display Component
 *
 * High-visibility countdown display optimized for projector visibility.
 * Implements absolute deadline recovery and manual organiser control.
 */

import React, { useEffect, useState } from 'react'
import { TimerStatus } from '../engine/types'
import type { TimerState } from '../engine/types'

interface TimerDisplayProps {
  timer: TimerState
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onExpire: () => void
  disabled?: boolean
}

export const TimerDisplay: React.FC<TimerDisplayProps> = ({
  timer,
  onStart,
  onPause,
  onResume,
  onExpire,
  disabled,
}) => {
  const [displaySeconds, setDisplaySeconds] = useState<number>(() => {
    if (timer.status === TimerStatus.Running && timer.deadlineMs) {
      return Math.max(0, Math.ceil((timer.deadlineMs - Date.now()) / 1000))
    }
    return Math.ceil(timer.remainingMs / 1000)
  })

  useEffect(() => {
    if (timer.status !== TimerStatus.Running || !timer.deadlineMs) {
      setDisplaySeconds(Math.ceil(timer.remainingMs / 1000))
      return
    }

    const interval = setInterval(() => {
      const remainingMs = timer.deadlineMs ? timer.deadlineMs - Date.now() : 0
      const sec = Math.max(0, Math.ceil(remainingMs / 1000))
      setDisplaySeconds(sec)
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

  return (
    <div className="flex flex-col items-center justify-center p-4 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
        Countdown Timer (Projector Display)
      </div>

      <div
        className={`px-8 py-3 rounded-lg border-2 font-mono text-6xl md:text-7xl font-extrabold tracking-tight ${timerColor} transition-colors`}
      >
        {String(displaySeconds).padStart(2, '0')}s
      </div>

      <div className="mt-2 text-xs font-medium text-slate-500">
        Status: <span className="font-semibold text-slate-700 capitalize">{timer.status}</span>
        {timer.modifiers.length > 0 && (
          <span className="ml-2 text-indigo-600">
            ({timer.modifiers.map((m) => `${m.deltaMs > 0 ? '+' : ''}${Math.round(m.deltaMs / 1000)}s ${m.source}`).join(', ')})
          </span>
        )}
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
            onClick={onStart}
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
              onClick={onPause}
              disabled={disabled}
              className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
            >
              Pause Timer
            </button>
            <button
              type="button"
              onClick={onExpire}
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
              onClick={onResume}
              disabled={disabled}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium text-sm rounded shadow-sm transition-colors"
            >
              Resume Timer
            </button>
            <button
              type="button"
              onClick={onExpire}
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
