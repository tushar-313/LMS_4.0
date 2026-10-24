/**
 * Timer Audio Cue Service
 *
 * Plays a countdown tone during the final 5 seconds (5, 4, 3, 2, 1) of the question timer.
 * Uses Web Audio API oscillator synthesis:
 * - Zero external assets or network dependencies.
 * - Deduplicated: triggers once per integer second.
 * - React re-render safe: state updates or repeated ms ticks do not re-trigger the tone.
 * - Graceful fallback if audio context is blocked by browser autoplay policies.
 */

class TimerAudioCueService {
  private audioCtx: AudioContext | null = null
  private lastBeepedSecond: number | null = null

  /**
   * Initializes or resumes the AudioContext upon user gesture.
   */
  public initOrResume(): void {
    try {
      if (typeof window === 'undefined') return
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtxClass) return

      if (!this.audioCtx) {
        this.audioCtx = new AudioCtxClass()
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {})
      }
    } catch {
      // AudioContext unavailable or restricted
    }
  }

  /**
   * Evaluates the countdown tick. If within the final 5 seconds (5, 4, 3, 2, 1),
   * plays the countdown sound cue once per second.
   */
  public tick(remainingMs: number, isRunning: boolean): void {
    if (!isRunning || remainingMs <= 0) {
      if (!isRunning) {
        this.lastBeepedSecond = null
      }
      return
    }

    const remainingSec = Math.ceil(remainingMs / 1000)

    // Only cue for seconds 5, 4, 3, 2, 1
    if (remainingSec <= 5 && remainingSec >= 1) {
      if (this.lastBeepedSecond !== remainingSec) {
        this.lastBeepedSecond = remainingSec
        // Second 1 has a higher pitch (880 Hz) and slightly longer duration (0.25s)
        const frequency = remainingSec === 1 ? 880 : 587.33
        const duration = remainingSec === 1 ? 0.25 : 0.15
        this.playBeep(frequency, duration)
      }
    } else if (remainingSec > 5) {
      this.lastBeepedSecond = null
    }
  }

  /**
   * Resets the cue state when timer is paused, resumed, restarted, or turn changes.
   */
  public reset(): void {
    this.lastBeepedSecond = null
  }

  /**
   * Plays a time's up buzzer tone.
   */
  public playTimeUpBuzzer(): void {
    try {
      this.initOrResume()
      if (!this.audioCtx || this.audioCtx.state !== 'running') return

      const ctx = this.audioCtx
      ;[0, 0.22].forEach((offset) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(220, ctx.currentTime + offset)
        gain.gain.setValueAtTime(0.25, ctx.currentTime + offset)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + offset)
        osc.stop(ctx.currentTime + offset + 0.18)
      })
    } catch {
      // Audio suppressed
    }
  }

  /**
   * Plays a celebratory success chime (C5 -> E5 -> G5 -> C6).
   */
  public playSuccessChime(): void {
    try {
      this.initOrResume()
      if (!this.audioCtx || this.audioCtx.state !== 'running') return

      const ctx = this.audioCtx
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        const startTime = ctx.currentTime + i * 0.08
        osc.frequency.setValueAtTime(freq, startTime)
        gain.gain.setValueAtTime(0.2, startTime)
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.35)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(startTime)
        osc.stop(startTime + 0.35)
      })
    } catch {
      // Audio suppressed
    }
  }

  /**
   * Plays an incorrect error tone.
   */
  public playErrorTone(): void {
    try {
      this.initOrResume()
      if (!this.audioCtx || this.audioCtx.state !== 'running') return

      const ctx = this.audioCtx
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(150, ctx.currentTime)
      gain.gain.setValueAtTime(0.22, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(ctx.currentTime)
      osc.stop(ctx.currentTime + 0.35)
    } catch {
      // Audio suppressed
    }
  }

  private playBeep(freq: number, duration: number): void {
    try {
      this.initOrResume()
      if (!this.audioCtx || this.audioCtx.state !== 'running') return

      const osc = this.audioCtx.createOscillator()
      const gain = this.audioCtx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime)

      gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + duration)

      osc.connect(gain)
      gain.connect(this.audioCtx.destination)

      osc.start()
      osc.stop(this.audioCtx.currentTime + duration)
    } catch {
      // Audio playback suppressed or blocked
    }
  }
}

export const timerAudio = new TimerAudioCueService()
