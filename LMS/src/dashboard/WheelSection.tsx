/**
 * Wheel Section Component
 *
 * Implements the random "Spin the Wheel" participant selection and manual overrides:
 * - Full-screen presentation mode for projection to audience after wrong answer.
 * - Prominent "Spin the Wheel" selection in viewport with exciting animation.
 * - Option 2 (Eliminate Without Wheel) stacked vertically below Option 1.
 * - Displays active team members showing who is LEFT (Alive) or ELIMINATED both before and after elimination.
 * - Preserves pending selection across page refreshes.
 * - Explicit organiser confirmation required for elimination.
 */

import React, { useState, useEffect, useRef } from 'react'
import type { GameState, Member, Team } from '../engine/types'
import {
  spinWheel,
  savePendingWheelResult,
  getPendingWheelResult,
  clearPendingWheelResult,
  getEligibleMembersForWheel,
} from '../wheel/wheel-selection'

export function getMemberDisplayName(memberName: string, teamName?: string): string {
  if (!memberName) return ''
  let name = memberName.trim()
  if (teamName) {
    const escapedTeam = teamName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    name = name.replace(new RegExp(`^${escapedTeam}\\s*[-:–—|]\\s*`, 'i'), '')
  }
  name = name.replace(/^Team\s*\d+\s*[-:–—|]\s*/i, '')
  return name.trim() || memberName
}

export const SLICE_GRADIENTS = [
  { id: 'indigo', from: '#6366f1', to: '#3730a3', light: '#a5b4fc', text: '#ffffff' },
  { id: 'emerald', from: '#10b981', to: '#064e3b', light: '#6ee7b7', text: '#ffffff' },
  { id: 'amber', from: '#f59e0b', to: '#92400e', light: '#fde68a', text: '#ffffff' },
  { id: 'crimson', from: '#ef4444', to: '#991b1b', light: '#fca5a5', text: '#ffffff' },
  { id: 'violet', from: '#8b5cf6', to: '#5b21b6', light: '#c4b5fd', text: '#ffffff' },
  { id: 'sky', from: '#0ea5e9', to: '#0369a1', light: '#7dd3fc', text: '#ffffff' },
  { id: 'pink', from: '#ec4899', to: '#9d174d', light: '#fbcfe8', text: '#ffffff' },
  { id: 'teal', from: '#14b8a6', to: '#115e59', light: '#5eead4', text: '#ffffff' },
]

export type SliceGradient = (typeof SLICE_GRADIENTS)[number]

export const WHEEL_COLORS = SLICE_GRADIENTS.map((g) => g.from)

export const CARNIVAL_BULBS = Array.from({ length: 28 }, (_, i) => {
  const angle = (i * 360) / 28
  const rad = (angle * Math.PI) / 180
  return {
    id: i,
    cx: Number((200 + 184 * Math.sin(rad)).toFixed(2)),
    cy: Number((200 - 184 * Math.cos(rad)).toFixed(2)),
    phase: i % 4,
  }
})

function playTickSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(850, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(160, ctx.currentTime + 0.032)
    gain.gain.setValueAtTime(0.2, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.032)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.032)
  } catch {}
}

function playBoundaryTensionSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    ;[1100, 1350].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.045)
      gain.gain.setValueAtTime(0.14, ctx.currentTime + idx * 0.045)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.045 + 0.04)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(ctx.currentTime + idx * 0.045)
      osc.stop(ctx.currentTime + idx * 0.045 + 0.04)
    })
  } catch {}
}

function playSlippedSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(450, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(950, ctx.currentTime + 0.03)
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.08)
    gain.gain.setValueAtTime(0.22, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.08)
  } catch {}
}

function playFinishSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08)
      gain.gain.setValueAtTime(0.22, ctx.currentTime + i * 0.08)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.08 + 0.5)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.08)
      osc.stop(ctx.currentTime + i * 0.08 + 0.5)
    })
  } catch {}
}

// Delays matching fast -> slow -> more slow deceleration over 5.0 seconds
const TICK_DELAYS = [
  60, 120, 180, 240, 300, 360, 420, 480, 550, 620, 700, 780, 870, 960, 1060, 1170, 1290, 1420, 1560,
  1720, 1900, 2100, 2320, 2560, 2820, 3110, 3430, 3780, 4170, 4590, 4920,
]

interface WheelSectionProps {
  state: GameState
  activeTeam: Team | null
  isFullScreen?: boolean
  onToggleFullScreen?: (val: boolean) => void
  secondChanceUsed?: boolean
  onConfirmElimination: (memberId: string) => void | Promise<any>
  onNoElimination?: () => void | Promise<any>
  onCompleteTurn: () => void
  onStartNextTurn?: () => void
  onSecondChance?: () => void
  isPassedTurn?: boolean
  activePassedQuestionIndex?: 1 | 2
  onProceedToSecondQuestion?: () => void
  defaultControlsExpanded?: boolean
  defaultSuspenseMode?: 'auto' | 'always' | 'off'
  disabled?: boolean
  headerTitle?: string
  turnCompleteTitle?: string
  turnCompleteDescription?: string
  completeTurnButtonLabel?: string
  onClose?: () => void
}

export const WheelSection: React.FC<WheelSectionProps> = ({
  state,
  activeTeam,
  isFullScreen: isFullScreenProp,
  onToggleFullScreen,
  secondChanceUsed,
  onConfirmElimination,
  onNoElimination,
  onCompleteTurn,
  onStartNextTurn,
  onSecondChance,
  isPassedTurn,
  activePassedQuestionIndex = 1,
  onProceedToSecondQuestion,
  defaultControlsExpanded,
  defaultSuspenseMode,
  disabled,
  headerTitle,
  turnCompleteTitle,
  turnCompleteDescription,
  completeTurnButtonLabel,
  onClose,
}) => {
  const [isControlsExpanded, setIsControlsExpanded] = useState<boolean>(defaultControlsExpanded ?? false)
  const [suspenseMode] = useState<'auto' | 'always' | 'off'>(defaultSuspenseMode ?? 'auto')
  const [wheelRotation, setWheelRotation] = useState<number>(0)
  const [transitionDuration, setTransitionDuration] = useState<string>('0ms')
  const [transitionTiming, setTransitionTiming] = useState<string>('ease')
  const [isSpinning, setIsSpinning] = useState(false)
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [spinError, setSpinError] = useState<string | null>(null)
  const [internalFullScreen, setInternalFullScreen] = useState(true)
  const isFullScreen = isFullScreenProp !== undefined ? isFullScreenProp : internalFullScreen
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const [arrowGrad, setArrowGrad] = useState<SliceGradient | null>(null)

  const setFullScreen = (val: boolean) => {
    setInternalFullScreen(val)
    if (onToggleFullScreen) {
      onToggleFullScreen(val)
    }
    if (!val && typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
  }

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout)
      timeoutsRef.current = []
    }
  }, [])

  // Manual elimination state
  const [manualMemberId, setManualMemberId] = useState<string>('')

  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const gameId = state.gameId

  // Toggle fullscreen on turn or active team change
  useEffect(() => {
    setFullScreen(true)
  }, [turnNumber, activeTeam?.id])

  // ESC key listener to exit full screen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullScreen) {
        setFullScreen(false)
        if (onClose) onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isFullScreen, onClose])

  const aliveMembers = activeTeam ? getEligibleMembersForWheel(activeTeam) : []

  // Check for restored pending selection on mount / turn change
  useEffect(() => {
    if (gameId && turnNumber > 0 && activeTeam) {
      const pending = getPendingWheelResult(gameId, turnNumber)
      if (pending) {
        const stillAlive = activeTeam.members.find(
          (m) => m.id === pending.id && m.status !== 'eliminated',
        )
        if (stillAlive) {
          setSelectedMember(stillAlive)
          const N = aliveMembers.length
          const idx = aliveMembers.findIndex((m) => m.id === stillAlive.id)
          if (idx >= 0 && N > 0) {
            const sliceAngle = 360 / N
            const landingFraction = N > 1 ? 0.22 : 0.5
            const stopAngle = (idx + landingFraction) * sliceAngle
            const targetOffset = (360 - stopAngle + 360) % 360
            setWheelRotation(targetOffset)
            const grad = (SLICE_GRADIENTS[idx % SLICE_GRADIENTS.length] ?? SLICE_GRADIENTS[0]) as SliceGradient
            setArrowGrad(grad)
          }
        } else {
          clearPendingWheelResult(gameId, turnNumber)
          setSelectedMember(null)
          setArrowGrad(null)
        }
      } else {
        setSelectedMember(null)
        setArrowGrad(null)
      }
    }
  }, [gameId, turnNumber, activeTeam?.id])

  if (!activeTeam || !isFullScreen) {
    return null
  }

  const handleSpinOrRespin = () => {
    if (aliveMembers.length === 0) return
    setSpinError(null)
    setSelectedMember(null)
    setArrowGrad(null)

    timeoutsRef.current.forEach(clearTimeout)
    timeoutsRef.current = []

    const result = spinWheel(state, activeTeam.id)
    if (!result.success) {
      setSpinError(result.error)
      return
    }

    const victim = result.selectedMember
    setIsSpinning(true)

    // Calculate landing angle for victim at the top pointer (0 deg / 12 o'clock)
    // Lands in front of the member's name (leading zone of the member's colored slice) to build suspense
    const N = aliveMembers.length
    const victimIndex = aliveMembers.findIndex((m) => m.id === victim.id)
    const safeIndex = victimIndex >= 0 ? victimIndex : 0
    const victimGrad = (SLICE_GRADIENTS[safeIndex % SLICE_GRADIENTS.length] ?? SLICE_GRADIENTS[0]) as SliceGradient
    const sliceAngle = 360 / N
    const landingFraction = N > 1 ? 0.22 : 0.5
    const stopAngle = (safeIndex + landingFraction) * sliceAngle

    const targetOffset = (360 - stopAngle + 360) % 360
    const currentNormalized = wheelRotation % 360
    let additional = targetOffset - currentNormalized
    if (additional <= 0) {
      additional += 360
    }
    // Spin 8 full revolutions (2880 deg) + additional degrees
    const finalRotation = wheelRotation + 8 * 360 + additional

    // Determine whether this spin features boundary suspense
    const willTease =
      aliveMembers.length >= 2 &&
      (suspenseMode === 'always' || (suspenseMode === 'auto' && Math.random() < 0.45))

    if (willTease) {
      // Land right on the boundary dividing line between previous slice and victim:
      // landingFraction * sliceAngle before stopAngle lands right on the boundary divider
      const boundaryRotation = finalRotation - landingFraction * sliceAngle + 0.5

      // Phase 1: 0ms -> 4720ms: Smoothly decelerate until wheel is right on the boundary line
      setTransitionDuration('4720ms')
      setTransitionTiming('cubic-bezier(0.08, 0.9, 0.15, 1)')
      setWheelRotation(boundaryRotation)

      // Audio ticks leading up to the boundary
      TICK_DELAYS.filter((d) => d <= 4300).forEach((delay) => {
        const t = setTimeout(() => {
          playTickSound()
        }, delay)
        timeoutsRef.current.push(t)
      })

      // Boundary tension sound as the wheel teeters on the boundary
      const tensionTimer = setTimeout(() => {
        playBoundaryTensionSound()
      }, 4400)
      timeoutsRef.current.push(tensionTimer)

      // Phase 2: In the very last milliseconds (4720ms -> 5000ms), slips past boundary into member and lights up arrow
      const slipTimer = setTimeout(() => {
        playSlippedSound()
        setTransitionDuration('280ms')
        setTransitionTiming('cubic-bezier(0.25, 1.25, 0.45, 1)')
        setWheelRotation(finalRotation)
        setArrowGrad(victimGrad)
      }, 4720)
      timeoutsRef.current.push(slipTimer)
    } else {
      // Standard smooth deceleration over 5.0 seconds
      setTransitionDuration('5000ms')
      setTransitionTiming('cubic-bezier(0.12, 0.85, 0.18, 1)')
      setWheelRotation(finalRotation)

      // Arrow illuminates with the member's slice color as it decelerates in front of their name
      const lightTimer = setTimeout(() => {
        setArrowGrad(victimGrad)
      }, 4600)
      timeoutsRef.current.push(lightTimer)

      TICK_DELAYS.forEach((delay) => {
        const t = setTimeout(() => {
          playTickSound()
        }, delay)
        timeoutsRef.current.push(t)
      })
    }

    // Land exactly at 5.0 seconds (5000ms) in both modes
    const finishTimeout = setTimeout(() => {
      setIsSpinning(false)
      setSelectedMember(victim)
      setArrowGrad(victimGrad)
      savePendingWheelResult(gameId, turnNumber, victim)
      playFinishSound()
    }, 5000)
    timeoutsRef.current.push(finishTimeout)
  }

  const handleConfirmElimination = async () => {
    if (!selectedMember) return
    const memberId = selectedMember.id
    timeoutsRef.current.forEach(clearTimeout)
    timeoutsRef.current = []
    clearPendingWheelResult(gameId, turnNumber)
    setSelectedMember(null)
    await onConfirmElimination(memberId)

    if (isPassedTurn && activePassedQuestionIndex === 1 && onProceedToSecondQuestion) {
      onProceedToSecondQuestion()
    } else if (onStartNextTurn) {
      onStartNextTurn()
    } else if (onCompleteTurn) {
      setFullScreen(false)
      onCompleteTurn()
    }
  }

  const handleCancelPending = () => {
    timeoutsRef.current.forEach(clearTimeout)
    timeoutsRef.current = []
    clearPendingWheelResult(gameId, turnNumber)
    setSelectedMember(null)
    setIsSpinning(false)
  }

  const handleManualEliminate = async () => {
    if (!manualMemberId) return
    const member = activeTeam.members.find((m) => m.id === manualMemberId)
    if (!member) return

    clearPendingWheelResult(gameId, turnNumber)
    const memberId = member.id
    setManualMemberId('')
    await onConfirmElimination(memberId)

    if (isPassedTurn && activePassedQuestionIndex === 1 && onProceedToSecondQuestion) {
      onProceedToSecondQuestion()
    } else if (onStartNextTurn) {
      onStartNextTurn()
    } else if (onCompleteTurn) {
      setFullScreen(false)
      onCompleteTurn()
    }
  }

  const renderWheelSlices = () => {
    const N = aliveMembers.length
    if (N === 0) {
      return (
        <circle
          cx="200"
          cy="200"
          r="168"
          fill="#334155"
        />
      )
    }

    if (N === 1) {
      const member = aliveMembers[0]
      if (!member) return null
      const cleanName = getMemberDisplayName(member.name, activeTeam?.name)
      return (
        <g>
          <circle
            cx="200"
            cy="200"
            r="168"
            fill="url(#sliceGrad-0)"
          />
          <text
            x="200"
            y="110"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="22"
            fontWeight="900"
            letterSpacing="0.06em"
            style={{
              filter: 'drop-shadow(0 2px 5px rgba(0,0,0,0.9))',
            }}
          >
            {cleanName}
          </text>
        </g>
      )
    }

    const sliceAngle = 360 / N
    const radius = 168
    const cx = 200
    const cy = 200

    return (
      <g>
        {aliveMembers.map((member, i) => {
          const a1 = i * sliceAngle
          const a2 = (i + 1) * sliceAngle
          const aMid = (i + 0.5) * sliceAngle

          const rad1 = (a1 * Math.PI) / 180
          const rad2 = (a2 * Math.PI) / 180
          const x1 = cx + radius * Math.sin(rad1)
          const y1 = cy - radius * Math.cos(rad1)
          const x2 = cx + radius * Math.sin(rad2)
          const y2 = cy - radius * Math.cos(rad2)
          const largeArc = sliceAngle > 180 ? 1 : 0

          const pathData = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`
          const cleanName = getMemberDisplayName(member.name, activeTeam?.name)
          const truncatedName =
            cleanName.length > 15 ? cleanName.slice(0, 14) + '…' : cleanName
          const fontSize = N > 10 ? 11 : N > 6 ? 13 : 15

          // Peg at slice starting divider line
          const pinRad = (a1 * Math.PI) / 180
          const pinX = cx + (radius - 8) * Math.sin(pinRad)
          const pinY = cy - (radius - 8) * Math.cos(pinRad)

          // Flip text when angle is in the right half (0 to 180) so text is always right-side up
          const isFlipped = aMid > 0 && aMid < 180
          const textY = cy - radius * 0.55

          return (
            <g key={member.id}>
              {/* Borderless Colored Slice with rich gradient */}
              <path
                d={pathData}
                fill={`url(#sliceGrad-${i % SLICE_GRADIENTS.length})`}
                stroke="none"
              />

              {/* Subtle translucent slice divider spoke */}
              <line
                x1={cx}
                y1={cy}
                x2={x1}
                y2={y1}
                stroke="rgba(255, 255, 255, 0.35)"
                strokeWidth="1.2"
              />

              {/* Member Name Label - Right-side up on every slice */}
              <g transform={`rotate(${aMid} ${cx} ${cy})`}>
                <text
                  x={cx}
                  y={textY}
                  textAnchor="middle"
                  transform={`rotate(${isFlipped ? -90 : 90} ${cx} ${textY})`}
                  fill="#ffffff"
                  fontSize={fontSize}
                  fontWeight="900"
                  letterSpacing="0.05em"
                  style={{
                    filter:
                      'drop-shadow(0 2px 4px rgba(0,0,0,0.95)) drop-shadow(0 0 2px rgba(0,0,0,0.8))',
                    userSelect: 'none',
                  }}
                >
                  {truncatedName}
                </text>
              </g>

              {/* Subtle Pin Stud on boundary */}
              <circle
                cx={pinX}
                cy={pinY}
                r="4"
                fill="url(#pegGold)"
                stroke="rgba(255,255,255,0.4)"
                strokeWidth="1"
                style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.6))' }}
              />
              <circle
                cx={pinX - 1}
                cy={pinY - 1}
                r="1.2"
                fill="#ffffff"
                opacity="0.9"
              />
            </g>
          )
        })}
      </g>
    )
  }

  const isTurnComplete =
    state.currentTurn?.phase === 'turn_complete' ||
    state.currentTurn?.phase === 'elimination_pending'

  return (
    <div className="fixed inset-0 w-screen h-screen min-h-screen z-50 bg-gradient-to-b from-slate-100 via-indigo-50/30 to-slate-200 text-slate-900 flex flex-col justify-between overflow-hidden">
      <style>{`
        @keyframes carnivalChase {
          0%, 100% {
            opacity: 0.35;
            filter: drop-shadow(0 0 2px rgba(245, 158, 11, 0.4));
          }
          50% {
            opacity: 1;
            filter: drop-shadow(0 0 10px #fef08a);
            fill: #ffffff;
          }
        }
        @keyframes needleWobbleFast {
          0% { transform: rotate(0deg); }
          25% { transform: rotate(-7deg); }
          50% { transform: rotate(0deg); }
          75% { transform: rotate(6deg); }
          100% { transform: rotate(0deg); }
        }
      `}</style>

      {/* ─── Compact Top Ribbon: Minimal vertical height, all info visible ─── */}
      <div className="bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2.5 z-10 shrink-0">
        {/* Left: Active Team + Survival Pill + Roster Badges */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-black text-slate-900 flex items-center gap-1">
              <span>🎡</span> {headerTitle ? `${headerTitle} • ${activeTeam.name}` : activeTeam.name}
            </span>
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700">
              <span className="text-emerald-600">{aliveMembers.length}</span>
              <span className="text-slate-400 mx-1">/</span>
              <span className="text-slate-600">{activeTeam.members.length}</span>
            </span>
          </div>

          {/* Member Roster: Slim pill badges showing survival status */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeTeam.members.map((m) => {
              const isElim = m.status === 'eliminated'
              return (
                <span
                  key={m.id}
                  title={`${m.name} (${isElim ? 'Eliminated' : 'Surviving'})`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border transition-all ${
                    isElim
                      ? 'bg-red-50 text-red-500 border-red-200 line-through opacity-70'
                      : 'bg-emerald-50 text-emerald-900 border-emerald-300 shadow-2xs'
                  }`}
                >
                  <span className="text-[9px]">{isElim ? '✕' : '●'}</span>
                  <span>{m.name}</span>
                </span>
              )
            })}
          </div>
        </div>

        {/* Right: Quick Action Controls (Collapsible Navbar) */}
        {!isControlsExpanded ? (
          <div className="flex items-center gap-1.5">
            {isTurnComplete && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setFullScreen(false)
                  onCompleteTurn()
                }}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg shadow-sm transition-all cursor-pointer"
              >
                {completeTurnButtonLabel ?? 'Start Next Turn →'}
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={() => {
                  setFullScreen(false)
                  onClose()
                }}
                className="p-1 px-2 text-xs font-bold rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 shadow-2xs transition-all cursor-pointer"
                title="Close Wheel"
              >
                ✕ Close
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsControlsExpanded(true)}
              className="p-1 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white/90 hover:bg-slate-100 text-slate-500 hover:text-slate-800 shadow-2xs transition-all flex items-center cursor-pointer active:scale-95"
              title="Expand Controls"
              aria-label="Expand Controls"
            >
              <span className="text-[10px] leading-none text-slate-400">▼</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 animate-in fade-in duration-150">
            <button
              type="button"
              onClick={() => setIsControlsExpanded(false)}
              className="p-1.5 px-2.5 text-xs font-bold rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 transition-all flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95"
              title="Collapse Controls"
              aria-label="Collapse Controls"
            >
              <span className="text-[10px] leading-none">▲</span>
            </button>

            {/* Compact manual eliminate */}
            {!isTurnComplete && aliveMembers.length > 0 && (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1">
                <select
                  value={manualMemberId}
                  onChange={(e) => setManualMemberId(e.target.value)}
                  disabled={disabled || aliveMembers.length === 0}
                  className="px-2 py-1 text-xs font-semibold rounded bg-white border border-slate-300 text-slate-800 focus:outline-none focus:ring-1 focus:ring-red-500 shadow-2xs"
                >
                  <option value="">Manual Eliminate...</option>
                  {aliveMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={disabled || !manualMemberId}
                  onClick={handleManualEliminate}
                  className="px-2.5 py-1 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-extrabold text-xs rounded transition-all cursor-pointer active:scale-95 shadow-2xs"
                >
                  Eliminate
                </button>
              </div>
            )}

            {!isTurnComplete && !secondChanceUsed && onSecondChance && (
              <button
                type="button"
                disabled={disabled}
                onClick={onSecondChance}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-xs font-bold rounded-lg shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
              >
                <span>↺</span> Second Chance
              </button>
            )}

            {!isTurnComplete && (
              <button
                type="button"
                disabled={disabled}
                onClick={async () => {
                  timeoutsRef.current.forEach(clearTimeout)
                  timeoutsRef.current = []
                  clearPendingWheelResult(gameId, turnNumber)
                  setSelectedMember(null)
                  if (onNoElimination) {
                    await onNoElimination()
                  } else if (onStartNextTurn) {
                    onStartNextTurn()
                  } else if (onCompleteTurn) {
                    setFullScreen(false)
                    onCompleteTurn()
                  } else {
                    setFullScreen(false)
                  }
                }}
                className="px-3 py-1.5 text-xs font-bold rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 transition-colors cursor-pointer"
              >
                No Elimination
              </button>
            )}

            {isTurnComplete && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setFullScreen(false)
                  onCompleteTurn()
                }}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg shadow-sm transition-all cursor-pointer"
              >
                Start Next Turn →
              </button>
            )}

            <button
              type="button"
              onClick={() => setFullScreen(!isFullScreen)}
              className="p-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              title={isFullScreen ? 'Exit Full Screen' : 'Enter Full Screen'}
            >
              {isFullScreen ? '⤓' : '⛶'}
            </button>
          </div>
        )}
      </div>

      {/* ─── Main Viewport Area: Spin the Wheel Dominates the Screen ─── */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 sm:p-4 my-auto w-full relative">
        {/* Ambient Stage Lighting Glow */}
        <div className="absolute w-[450px] h-[450px] sm:w-[600px] sm:h-[600px] md:w-[720px] md:h-[720px] rounded-full bg-gradient-to-tr from-amber-400/20 via-indigo-500/15 to-purple-600/20 blur-3xl pointer-events-none transform -translate-y-2" />


        {spinError && (
          <div className="mb-2 p-2 px-3 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg shadow-2xs z-10">
            ⚠️ {spinError}
          </div>
        )}

        {/* Scaled Wheel Graphic (Significantly Larger) */}
        <div className="relative w-full max-w-[560px] sm:max-w-[640px] md:max-w-[700px] lg:max-w-[760px] xl:max-w-[800px] aspect-square max-h-[72vh] flex items-center justify-center z-10">
          <svg
            viewBox="0 0 400 400"
            className="w-full h-full drop-shadow-[0_20px_45px_rgba(79,70,229,0.3)] overflow-visible select-none"
          >
            <defs>
              {/* Metallic Gold Outer Rim Gradient */}
              <linearGradient id="goldRimGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fffbeb" />
                <stop offset="15%" stopColor="#fde047" />
                <stop offset="35%" stopColor="#d97706" />
                <stop offset="55%" stopColor="#78350f" />
                <stop offset="75%" stopColor="#f59e0b" />
                <stop offset="90%" stopColor="#fef08a" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>

              {/* Brass Peg Stud Gradient */}
              <radialGradient id="pegGold" cx="30%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="30%" stopColor="#fef08a" />
                <stop offset="70%" stopColor="#d97706" />
                <stop offset="100%" stopColor="#78350f" />
              </radialGradient>

              {/* Chrome Spoke Gradient */}
              <linearGradient id="chromeSpokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
                <stop offset="50%" stopColor="#94a3b8" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0.8" />
              </linearGradient>

              {/* Glass Sheen Reflection Arc Overlay */}
              <linearGradient id="glassSheenGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
                <stop offset="45%" stopColor="#ffffff" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>

              {/* Center Medallion Jewel */}
              <radialGradient id="centerHubGrad" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#4f46e5" />
                <stop offset="50%" stopColor="#312e81" />
                <stop offset="100%" stopColor="#1e1b4b" />
              </radialGradient>

              {/* Pointer Needle Gradient - Dynamically matches selected member's slice color */}
              <linearGradient id="pointerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={arrowGrad ? arrowGrad.light : '#f87171'} />
                <stop offset="35%" stopColor={arrowGrad ? arrowGrad.from : '#ef4444'} />
                <stop offset="80%" stopColor={arrowGrad ? arrowGrad.to : '#dc2626'} />
                <stop offset="100%" stopColor={arrowGrad ? arrowGrad.to : '#991b1b'} />
              </linearGradient>

              {/* Slice Rich Radial Gradients */}
              {SLICE_GRADIENTS.map((g, idx) => (
                <radialGradient
                  key={g.id}
                  id={`sliceGrad-${idx}`}
                  cx="50%"
                  cy="50%"
                  r="50%"
                  fx="35%"
                  fy="35%"
                >
                  <stop offset="0%" stopColor={g.light} />
                  <stop offset="40%" stopColor={g.from} />
                  <stop offset="100%" stopColor={g.to} />
                </radialGradient>
              ))}
            </defs>

            {/* Outer Decorative Rings with High Contrast Shadow */}
            <circle cx="200" cy="200" r="196" fill="#090d16" />
            <circle cx="200" cy="200" r="184" fill="none" stroke="url(#goldRimGradient)" strokeWidth="18" />
            <circle cx="200" cy="200" r="174" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />

            {/* 28 Perimeter Carnival Chase Lights with Metallic Bezel Sockets */}
            {CARNIVAL_BULBS.map((bulb) => {
              const delay = bulb.phase * 0.12
              return (
                <g key={bulb.id}>
                  {/* Socket cup */}
                  <circle
                    cx={bulb.cx}
                    cy={bulb.cy}
                    r="6.8"
                    fill="#451a03"
                    stroke="#78350f"
                    strokeWidth="1"
                  />
                  {/* Lamp bulb */}
                  <circle
                    cx={bulb.cx}
                    cy={bulb.cy}
                    r="4.8"
                    fill={isSpinning ? '#fef08a' : '#fde047'}
                    stroke="#b45309"
                    strokeWidth="1"
                    style={{
                      animation: isSpinning
                        ? `carnivalChase 0.48s infinite ease-in-out ${delay}s`
                        : 'none',
                    }}
                  />
                  {/* Bulb specular glint */}
                  <circle
                    cx={bulb.cx - 1.2}
                    cy={bulb.cy - 1.2}
                    r="1.4"
                    fill="#ffffff"
                    opacity="0.9"
                  />
                </g>
              )
            })}

            {/* Rotating Wheel Group */}
            <g
              style={{
                transform: `rotate(${wheelRotation}deg)`,
                transformOrigin: '200px 200px',
                transitionProperty: 'transform',
                transitionDuration: isSpinning ? transitionDuration : '0ms',
                transitionTimingFunction: isSpinning ? transitionTiming : 'ease',
              }}
            >
              {renderWheelSlices()}
              {/* Acrylic Glass Sheen Overlay (borderless) */}
              <path
                d="M 32 200 A 168 168 0 0 1 368 200 Z"
                fill="url(#glassSheenGrad)"
                pointerEvents="none"
              />
            </g>

            {/* Sleek Minimal Center Pivot Dot */}
            <g className="drop-shadow-lg pointer-events-none">
              {/* Outer chrome/gold pivot ring */}
              <circle
                cx="200"
                cy="200"
                r="14"
                fill="url(#goldRimGradient)"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              {/* Inner metallic jewel matching arrow/slice color */}
              <circle
                cx="200"
                cy="200"
                r="9"
                fill={arrowGrad ? arrowGrad.from : '#1e293b'}
                stroke="rgba(255, 255, 255, 0.7)"
                strokeWidth="1"
              />
              {/* Specular Glint */}
              <circle
                cx="197"
                cy="197"
                r="2.5"
                fill="#ffffff"
                opacity="0.9"
              />
            </g>

            {/* Stationary Top Pointer Needle (12 o'clock, pointing into the wheel) */}
            <g
              className="pointer-events-none"
              style={{
                filter: arrowGrad
                  ? `drop-shadow(0 0 16px ${arrowGrad.from}) drop-shadow(0 0 28px ${arrowGrad.light}) drop-shadow(0 6px 12px rgba(0,0,0,0.8))`
                  : 'drop-shadow(0 6px 12px rgba(0,0,0,0.6))',
                animation: isSpinning ? 'needleWobbleFast 0.12s infinite ease-in-out' : 'none',
                transformOrigin: '200px 16px',
                transition: 'filter 0.35s ease',
              }}
            >
              <polygon
                points="200,52 184,8 216,8"
                fill="url(#pointerGrad)"
                stroke="#ffffff"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              {/* White/Silver Spine Accent */}
              <line
                x1="200"
                y1="16"
                x2="200"
                y2="46"
                stroke="#ffffff"
                strokeWidth="1.5"
                opacity="0.9"
              />
              <circle
                cx="200"
                cy="16"
                r="6.5"
                fill={arrowGrad ? arrowGrad.from : '#ef4444'}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <circle
                cx="198.5"
                cy="14.5"
                r="2"
                fill="#ffffff"
                opacity="0.95"
              />
            </g>
          </svg>
        </div>

        {/* Status / Announcement / Action Controls below the wheel */}
        <div className="mt-3 w-full max-w-md mx-auto text-center shrink-0">
          {isSpinning && (
            <div className="space-y-1 text-center animate-pulse">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-600 text-white text-xs font-black tracking-wider uppercase shadow-md">
                <span>🎡</span> Spinning the Wheel... (5s)
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                Selecting an eliminated member from {aliveMembers.length} surviving members...
              </p>
            </div>
          )}

          {!isSpinning && selectedMember && (
            <div className="bg-red-50 border-2 border-red-400 p-4 rounded-2xl text-center space-y-2.5 shadow-md w-full animate-in fade-in zoom-in-95 duration-200">
              <span className="sr-only">Wheel Landed On — Eliminated Member:</span>
              <div className="text-2xl sm:text-3xl font-black text-red-700 font-mono bg-white border border-red-200 py-2.5 px-4 rounded-xl shadow-inner">
                {getMemberDisplayName(selectedMember.name, activeTeam.name)}
              </div>
              <div className="flex flex-wrap gap-2 justify-center pt-0.5">
                <button
                  type="button"
                  onClick={handleConfirmElimination}
                  disabled={disabled}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer hover:scale-105"
                >
                  <span>✕</span> Confirm Elimination
                </button>
                <button
                  type="button"
                  onClick={handleSpinOrRespin}
                  disabled={disabled}
                  className="px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-300 transition-all cursor-pointer shadow-2xs"
                >
                  ↺ Spin Again
                </button>
                <button
                  type="button"
                  onClick={handleCancelPending}
                  disabled={disabled}
                  className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-300 transition-all cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!isSpinning && !selectedMember && (
            <div className="space-y-2 text-center w-full">
              {!isTurnComplete && aliveMembers.length > 0 && (
                <button
                  type="button"
                  disabled={disabled || isSpinning}
                  onClick={handleSpinOrRespin}
                  className="w-full py-4 px-8 bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:via-purple-700 hover:to-indigo-800 disabled:opacity-50 text-white font-black text-lg sm:text-xl rounded-2xl shadow-xl hover:shadow-indigo-500/35 transition-all hover:scale-[1.03] active:scale-95 text-center cursor-pointer flex items-center justify-center gap-2.5 border border-indigo-400/30"
                >
                  <span className="text-2xl animate-spin" style={{ animationDuration: '4s' }}>🎡</span>
                  <span>Spin the Wheel</span>
                </button>
              )}
              {aliveMembers.length === 0 && (
                <div className="text-xs text-slate-500 font-medium">
                  No surviving members left in {activeTeam.name} to eliminate.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Post-Elimination / Turn Complete Banner */}
        {isTurnComplete && (
          <div className="mt-3 p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-center space-y-2 shadow-sm text-emerald-950 w-full max-w-md">
            <div className="text-lg font-black text-emerald-700 flex items-center justify-center gap-1.5">
              <span>✓</span> {turnCompleteTitle ?? 'Elimination Confirmed'}
            </div>
            <p className="text-xs text-slate-600 font-medium">
              {turnCompleteDescription ?? (isPassedTurn && activePassedQuestionIndex === 1
                ? `Elimination applied for Question 1. ${activeTeam?.name ?? 'Team'} must now answer Question 2 (Own Question)!`
                : 'Member status has been updated. Click below to continue to the next turn.')}
            </p>
            <div className="flex items-center justify-center gap-2">
              {isPassedTurn && activePassedQuestionIndex === 1 && onProceedToSecondQuestion ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onProceedToSecondQuestion}
                  className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-black text-xs rounded-xl shadow transition-all hover:scale-105 cursor-pointer flex items-center gap-1.5"
                >
                  <span>▶</span> Proceed to Question 2 (Own Question) →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (onStartNextTurn) {
                      onStartNextTurn()
                    } else {
                      setFullScreen(false)
                      onCompleteTurn()
                    }
                  }}
                  className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-black text-xs rounded-lg shadow transition-all hover:scale-105 cursor-pointer"
                >
                  {completeTurnButtonLabel ?? 'Start Next Turn →'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFullScreen(false)
                  if (onClose) onClose()
                }}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 transition-all cursor-pointer"
              >
                {onClose ? 'Close' : 'Dashboard'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
