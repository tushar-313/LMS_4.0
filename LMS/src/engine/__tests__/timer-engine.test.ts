import { describe, expect, it } from 'vitest'
import {
  createTimerState,
  startTimer,
  pauseTimer,
  resumeTimer,
  stopTimer,
  expireTimer,
  getRemainingTimeMs,
  isTimerExpired,
  addTimerModifier,
  resetTimer,
} from '../timer-engine'
import { TimerStatus } from '../types'

describe('Timer Engine', () => {
  const BASE_TIME = 1_000_000

  it('creates an inactive timer with specified duration', () => {
    const timer = createTimerState(60_000)
    expect(timer.status).toBe(TimerStatus.Inactive)
    expect(timer.totalDurationMs).toBe(60_000)
    expect(timer.remainingMs).toBe(60_000)
    expect(timer.deadlineMs).toBeNull()
    expect(timer.modifiers).toHaveLength(0)
  })

  it('starts a timer and calculates deadline accurately', () => {
    const timer = createTimerState(60_000)
    const running = startTimer(timer, BASE_TIME)

    expect(running.status).toBe(TimerStatus.Running)
    expect(running.deadlineMs).toBe(BASE_TIME + 60_000)
    expect(running.remainingMs).toBe(60_000)

    // Starting an already running timer is a no-op
    const again = startTimer(running, BASE_TIME + 10_000)
    expect(again.deadlineMs).toBe(running.deadlineMs)
  })

  it('calculates remaining time deterministically', () => {
    const timer = createTimerState(60_000)
    const running = startTimer(timer, BASE_TIME)

    // Halfway through
    expect(getRemainingTimeMs(running, BASE_TIME + 30_000)).toBe(30_000)
    // 10s left
    expect(getRemainingTimeMs(running, BASE_TIME + 50_000)).toBe(10_000)
    // At deadline
    expect(getRemainingTimeMs(running, BASE_TIME + 60_000)).toBe(0)
    // After deadline (never returns negative)
    expect(getRemainingTimeMs(running, BASE_TIME + 70_000)).toBe(0)
  })

  it('handles expiration boundary cases: immediately before, at, and after deadline', () => {
    const timer = createTimerState(60_000)
    const running = startTimer(timer, BASE_TIME)

    // 1ms before deadline -> NOT expired
    expect(isTimerExpired(running, BASE_TIME + 59_999)).toBe(false)
    // Exactly at deadline -> EXPIRED
    expect(isTimerExpired(running, BASE_TIME + 60_000)).toBe(true)
    // 1ms after deadline -> EXPIRED
    expect(isTimerExpired(running, BASE_TIME + 60_001)).toBe(true)
  })

  it('pauses and resumes without time loss or drift', () => {
    const timer = createTimerState(60_000)
    const running = startTimer(timer, BASE_TIME)

    // Pause after 20 seconds
    const paused = pauseTimer(running, BASE_TIME + 20_000)
    expect(paused.status).toBe(TimerStatus.Paused)
    expect(paused.deadlineMs).toBeNull()
    expect(paused.remainingMs).toBe(40_000)

    // Simulate 50 seconds elapsed during pause (e.g. host deliberation)
    const PAUSE_RESUME_TIME = BASE_TIME + 70_000

    // While paused, remaining time stays at 40s
    expect(getRemainingTimeMs(paused, PAUSE_RESUME_TIME)).toBe(40_000)
    expect(isTimerExpired(paused, PAUSE_RESUME_TIME)).toBe(false)

    // Resume now: new deadline is PAUSE_RESUME_TIME + 40_000
    const resumed = resumeTimer(paused, PAUSE_RESUME_TIME)
    expect(resumed.status).toBe(TimerStatus.Running)
    expect(resumed.deadlineMs).toBe(PAUSE_RESUME_TIME + 40_000)
    expect(getRemainingTimeMs(resumed, PAUSE_RESUME_TIME + 15_000)).toBe(25_000)
  })

  it('applies modifiers (positive delta like ExtraTime and negative delta like StealTime)', () => {
    const timer = createTimerState(60_000)
    const running = startTimer(timer, BASE_TIME)

    // Add 60s Extra Time at 20s elapsed
    const boosted = addTimerModifier(
      running,
      {
        source: 'extra_time' as any,
        description: 'Extra Time played',
        deltaMs: 60_000,
      },
      BASE_TIME + 20_000,
    )

    // Originally 40s left + 60s extra = 100s remaining
    expect(getRemainingTimeMs(boosted, BASE_TIME + 20_000)).toBe(100_000)
    expect(boosted.totalDurationMs).toBe(120_000)
    expect(boosted.modifiers).toHaveLength(1)

    // Steal time reduces time
    const reduced = addTimerModifier(
      boosted,
      {
        source: 'steal_time' as any,
        description: 'Steal Time penalty',
        deltaMs: -50_000,
      },
      BASE_TIME + 20_000,
    )
    expect(getRemainingTimeMs(reduced, BASE_TIME + 20_000)).toBe(50_000)
  })

  it('supports stopTimer, expireTimer, and resetTimer', () => {
    const timer = createTimerState(60_000)
    const running = startTimer(timer, BASE_TIME)

    const stopped = stopTimer(running)
    expect(stopped.status).toBe(TimerStatus.Inactive)

    const expired = expireTimer(running)
    expect(expired.status).toBe(TimerStatus.Expired)
    expect(expired.remainingMs).toBe(0)
    expect(isTimerExpired(expired, BASE_TIME)).toBe(true)

    const reset = resetTimer(expired)
    expect(reset.status).toBe(TimerStatus.Inactive)
    expect(reset.remainingMs).toBe(60_000)
  })
})
