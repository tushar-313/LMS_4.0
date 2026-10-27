/**
 * Timer Recovery & State Recalculation
 *
 * Implements deadline-based timer recovery on page reload or session restoration:
 * - Reads absolute deadlineMs rather than assuming an interval was ticking.
 * - If restored while running and deadlineMs > nowMs: updates remainingMs to exact difference.
 * - If restored after deadline has passed: marks timer as Expired with remainingMs = 0.
 *
 * STRICT ORGANISER CONTROL:
 * An expired timer upon recovery NEVER automatically judges an answer, eliminates a member,
 * or transitions turns. It cleanly marks timer state and presents it to the organiser.
 */

import { TimerStatus } from '../engine/types'
import type { GameState } from '../engine/types'

export interface TimerRestorationResult {
  readonly state: GameState
  readonly timerWasExpiredOnReload: boolean
}

/**
 * Pure function: recalculates timer state against current wall-clock time.
 * Leaves all other game state and event history completely untouched.
 */
export function recalculateTimerOnRestoration(
  state: GameState,
  nowMs: number = Date.now(),
): TimerRestorationResult {
  if (!state.currentTurn) {
    return { state, timerWasExpiredOnReload: false }
  }

  const timer = state.currentTurn.timer
  if (!timer || timer.status !== TimerStatus.Running || timer.deadlineMs === null) {
    return { state, timerWasExpiredOnReload: false }
  }

  if (nowMs < timer.deadlineMs) {
    // Timer is still running with time remaining
    const remainingMs = Math.max(0, timer.deadlineMs - nowMs)
    return {
      state: {
        ...state,
        currentTurn: {
          ...state.currentTurn,
          timer: {
            ...timer,
            remainingMs,
          },
        },
      },
      timerWasExpiredOnReload: false,
    }
  }

  // Wall-clock time has passed the deadline
  // Mark timer as expired, remainingMs = 0, deadlineMs = null.
  // DO NOT eliminate or auto-judge!
  return {
    state: {
      ...state,
      currentTurn: {
        ...state.currentTurn,
        timer: {
          ...timer,
          status: TimerStatus.Expired,
          deadlineMs: null,
          remainingMs: 0,
        },
      },
    },
    timerWasExpiredOnReload: true,
  }
}
