/**
 * Timer Engine
 *
 * Deadline-based authoritative timer logic for Last Man Standing 4.0.
 *
 * DESIGN PRINCIPLES:
 * - Deadline-based: Stores absolute deadline (epoch timestamp) instead of ticking counters.
 * - Framework-independent: Completely pure functions with no React or browser timer dependencies.
 * - Deterministic: Injected timestamp (nowMs) allows tests to control time with millisecond precision.
 * - Resilient: Survives tab switches, pauses, and re-renders without drift.
 * - Rulebook adherence: Timer expiration does NOT automatically eliminate participants;
 *   it triggers host adjudication / turn transition as required by the rules.
 */

import { TimerStatus } from './types'
import type { TimerModifier, TimerState } from './types'
import { DEFAULT_TIMER_DURATION_MS } from './constants'

/**
 * Creates an initial timer state.
 *
 * @param totalDurationMs - Duration for the timer in milliseconds (defaults to DEFAULT_TIMER_DURATION_MS)
 * @param baseDurationMs - Optional base duration before modifiers
 */
export function createTimerState(
  totalDurationMs: number = DEFAULT_TIMER_DURATION_MS,
  baseDurationMs?: number,
): TimerState {
  const duration = Math.max(0, totalDurationMs)
  return {
    status: TimerStatus.Inactive,
    totalDurationMs: duration,
    deadlineMs: null,
    remainingMs: duration,
    baseDurationMs: baseDurationMs ?? duration,
    modifiers: [],
  }
}

/**
 * Starts or restarts a timer.
 * Sets the deadline based on remaining time and marks status as Running.
 */
export function startTimer(timer: TimerState, nowMs: number): TimerState {
  if (timer.status === TimerStatus.Running) {
    return timer
  }

  // If timer was expired or had 0 remaining ms, reset remaining to totalDuration
  const remaining = timer.remainingMs > 0 ? timer.remainingMs : timer.totalDurationMs
  const effectiveRemaining = Math.max(0, remaining)

  return {
    ...timer,
    status: TimerStatus.Running,
    deadlineMs: nowMs + effectiveRemaining,
    remainingMs: effectiveRemaining,
  }
}

/**
 * Pauses a running timer.
 * Captures remaining time at the moment of pausing and clears the deadline.
 */
export function pauseTimer(timer: TimerState, nowMs: number): TimerState {
  if (timer.status !== TimerStatus.Running) {
    return timer
  }

  const remaining = timer.deadlineMs !== null ? Math.max(0, timer.deadlineMs - nowMs) : timer.remainingMs

  return {
    ...timer,
    status: remaining <= 0 ? TimerStatus.Expired : TimerStatus.Paused,
    deadlineMs: null,
    remainingMs: remaining,
  }
}

/**
 * Resumes a paused timer.
 * Computes a new deadline from current time + saved remainingMs.
 */
export function resumeTimer(timer: TimerState, nowMs: number): TimerState {
  if (timer.status !== TimerStatus.Paused) {
    return timer
  }

  if (timer.remainingMs <= 0) {
    return {
      ...timer,
      status: TimerStatus.Expired,
      deadlineMs: nowMs,
      remainingMs: 0,
    }
  }

  return {
    ...timer,
    status: TimerStatus.Running,
    deadlineMs: nowMs + timer.remainingMs,
  }
}

/**
 * Stops an active timer without expiring it, resetting to inactive.
 */
export function stopTimer(timer: TimerState): TimerState {
  return {
    ...timer,
    status: TimerStatus.Inactive,
    deadlineMs: null,
  }
}

/**
 * Force marks a timer as Expired.
 */
export function expireTimer(timer: TimerState): TimerState {
  return {
    ...timer,
    status: TimerStatus.Expired,
    deadlineMs: null,
    remainingMs: 0,
  }
}

/**
 * Computes the exact remaining time in milliseconds given the current timestamp.
 */
export function getRemainingTimeMs(timer: TimerState, nowMs: number): number {
  switch (timer.status) {
    case TimerStatus.Inactive:
    case TimerStatus.Paused:
      return Math.max(0, timer.remainingMs)

    case TimerStatus.Expired:
      return 0

    case TimerStatus.Running: {
      if (timer.deadlineMs === null) {
        return Math.max(0, timer.remainingMs)
      }
      return Math.max(0, timer.deadlineMs - nowMs)
    }
  }
}

/**
 * Returns whether the timer is expired as of nowMs.
 */
export function isTimerExpired(timer: TimerState, nowMs: number): boolean {
  if (timer.status === TimerStatus.Expired) {
    return true
  }
  if (timer.status === TimerStatus.Running && timer.deadlineMs !== null) {
    return nowMs >= timer.deadlineMs
  }
  return timer.remainingMs <= 0 && timer.status !== TimerStatus.Inactive
}

/**
 * Adds a time modifier to the timer (e.g. Extra Time +60s, Steal Time -50s, etc.).
 * Adjusts remainingMs, totalDurationMs, and updates deadline if running.
 */
export function addTimerModifier(
  timer: TimerState,
  modifier: TimerModifier,
  nowMs: number,
): TimerState {
  const currentRemaining = getRemainingTimeMs(timer, nowMs)
  const newRemaining = Math.max(0, currentRemaining + modifier.deltaMs)
  const newTotalDuration = Math.max(0, timer.totalDurationMs + modifier.deltaMs)

  const newModifiers = [...timer.modifiers, modifier]

  if (timer.status === TimerStatus.Running) {
    if (newRemaining <= 0) {
      return {
        ...timer,
        status: TimerStatus.Expired,
        totalDurationMs: newTotalDuration,
        deadlineMs: null,
        remainingMs: 0,
        modifiers: newModifiers,
      }
    }
    return {
      ...timer,
      totalDurationMs: newTotalDuration,
      deadlineMs: nowMs + newRemaining,
      remainingMs: newRemaining,
      modifiers: newModifiers,
    }
  }

  return {
    ...timer,
    totalDurationMs: newTotalDuration,
    remainingMs: newRemaining,
    modifiers: newModifiers,
  }
}

/**
 * Resets a timer back to inactive with the base duration.
 */
export function resetTimer(timer: TimerState, durationMs?: number): TimerState {
  const targetDuration = Math.max(0, durationMs ?? timer.baseDurationMs)
  return {
    status: TimerStatus.Inactive,
    totalDurationMs: targetDuration,
    deadlineMs: null,
    remainingMs: targetDuration,
    baseDurationMs: targetDuration,
    modifiers: [],
  }
}
