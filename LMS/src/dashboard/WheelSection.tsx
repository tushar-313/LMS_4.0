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

const WHEEL_COLORS = [
  '#4F46E5', // Indigo
  '#059669', // Emerald
  '#D97706', // Amber
  '#DC2626', // Red
  '#7C3AED', // Violet
  '#0284C7', // Sky Blue
  '#DB2777', // Pink
  '#0D9488', // Teal
]

const CARNIVAL_BULBS = Array.from({ length: 24 }, (_, i) => {
  const angle = (i * 360) / 24
  const rad = (angle * Math.PI) / 180
  return {
    id: i,
    cx: Number((200 + 183 * Math.sin(rad)).toFixed(2)),
    cy: Number((200 - 183 * Math.cos(rad)).toFixed(2)),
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
    osc.frequency.setValueAtTime(800, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(150, ctx.currentTime + 0.035)
    gain.gain.setValueAtTime(0.18, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.035)
  } catch {}
}

function playFinishSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    ;[523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.09)
      gain.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.09)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.09 + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.09)
      osc.stop(ctx.currentTime + i * 0.09 + 0.45)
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
  onConfirmElimination: (memberId: string) => void
  onNoElimination: () => void
  onCompleteTurn: () => void
  onStartNextTurn?: () => void
  onSecondChance?: () => void
  isPassedTurn?: boolean
  activePassedQuestionIndex?: 1 | 2
  onProceedToSecondQuestion?: () => void
  defaultControlsExpanded?: boolean
  disabled?: boolean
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
  disabled,
}) => {
  const [isControlsExpanded, setIsControlsExpanded] = useState<boolean>(defaultControlsExpanded ?? false)
  const [wheelRotation, setWheelRotation] = useState<number>(0)
  const [isSpinning, setIsSpinning] = useState(false)
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [spinError, setSpinError] = useState<string | null>(null)
  const [internalFullScreen, setInternalFullScreen] = useState(true)
  const isFullScreen = isFullScreenProp !== undefined ? isFullScreenProp : internalFullScreen
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([])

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
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isFullScreen])

  const aliveMembers = activeTeam ? getEligibleMembersForWheel(activeTeam) : []
  const eliminatedMembers = activeTeam
    ? activeTeam.members.filter((m) => m.status === 'eliminated')
    : []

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
            const midAngle = (idx + 0.5) * sliceAngle
            const targetOffset = (360 - midAngle + 360) % 360
            setWheelRotation(targetOffset)
          }
        } else {
          clearPendingWheelResult(gameId, turnNumber)
          setSelectedMember(null)
        }
      } else {
        setSelectedMember(null)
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
    const N = aliveMembers.length
    const victimIndex = aliveMembers.findIndex((m) => m.id === victim.id)
    const safeIndex = victimIndex >= 0 ? victimIndex : 0
    const sliceAngle = 360 / N
    const midAngle = (safeIndex + 0.5) * sliceAngle

    const targetOffset = (360 - midAngle + 360) % 360
    const currentNormalized = wheelRotation % 360
    let additional = targetOffset - currentNormalized
    if (additional <= 0) {
      additional += 360
    }
    // Spin 8 full revolutions (2880 deg) + additional degrees for 5 seconds
    const finalRotation = wheelRotation + 8 * 360 + additional
    setWheelRotation(finalRotation)

    // Trigger audio tick progression (fast -> slow -> more slow)
    TICK_DELAYS.forEach((delay) => {
      const t = setTimeout(() => {
        playTickSound()
      }, delay)
      timeoutsRef.current.push(t)
    })

    // Land exactly at 5.0 seconds (5000ms)
    const finishTimeout = setTimeout(() => {
      setIsSpinning(false)
      setSelectedMember(victim)
      savePendingWheelResult(gameId, turnNumber, victim)
      playFinishSound()
    }, 5000)
    timeoutsRef.current.push(finishTimeout)
  }

  const handleConfirmElimination = () => {
    if (!selectedMember) return
    timeoutsRef.current.forEach(clearTimeout)
    timeoutsRef.current = []
    clearPendingWheelResult(gameId, turnNumber)
    onConfirmElimination(selectedMember.id)
    setSelectedMember(null)
  }

  const handleCancelPending = () => {
    timeoutsRef.current.forEach(clearTimeout)
    timeoutsRef.current = []
    clearPendingWheelResult(gameId, turnNumber)
    setSelectedMember(null)
    setIsSpinning(false)
  }

  const handleManualEliminate = () => {
    if (!manualMemberId) return
    const member = activeTeam.members.find((m) => m.id === manualMemberId)
    if (!member) return

    clearPendingWheelResult(gameId, turnNumber)
    onConfirmElimination(member.id)
    setManualMemberId('')
  }

  const renderWheelSlices = () => {
    const N = aliveMembers.length
    if (N === 0) {
      return (
        <circle
          cx="200"
          cy="200"
          r="175"
          fill="#94a3b8"
          stroke="#64748b"
          strokeWidth="4"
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
            r="165"
            fill={WHEEL_COLORS[0]}
            stroke="#0f172a"
            strokeWidth="3"
          />
          <text
            x="200"
            y="110"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="20"
            fontWeight="900"
            letterSpacing="0.06em"
            style={{
              filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.85))',
            }}
          >
            {cleanName}
          </text>
        </g>
      )
    }

    const sliceAngle = 360 / N
    const radius = 165
    const cx = 200
    const cy = 200

    return (
      <g>
        {aliveMembers.map((member, i) => {
          const a1 = i * sliceAngle
          const a2 = (i + 1) * sliceAngle
          const aMid = (i + 0.5) * sliceAngle
          const color = WHEEL_COLORS[i % WHEEL_COLORS.length]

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

          const pinRad = (a1 * Math.PI) / 180
          const pinX = cx + (radius - 6) * Math.sin(pinRad)
          const pinY = cy - (radius - 6) * Math.cos(pinRad)

          return (
            <g key={member.id}>
              <path
                d={pathData}
                fill={color}
                stroke="#0f172a"
                strokeWidth="2.5"
              />
              <g transform={`rotate(${aMid} ${cx} ${cy})`}>
                <text
                  x={cx}
                  y={cy - radius * 0.52}
                  textAnchor="middle"
                  transform={`rotate(90 ${cx} ${cy - radius * 0.52})`}
                  fill="#ffffff"
                  fontSize={fontSize}
                  fontWeight="900"
                  letterSpacing="0.05em"
                  style={{
                    filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.9))',
                    userSelect: 'none',
                  }}
                >
                  {truncatedName}
                </text>
              </g>
              {/* Chrome Divider Pin */}
              <circle
                cx={pinX}
                cy={pinY}
                r="3.5"
                fill="#f8fafc"
                stroke="#334155"
                strokeWidth="1.2"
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
    <div className="fixed inset-0 w-screen h-screen min-h-screen z-50 bg-slate-100 text-slate-900 flex flex-col justify-between overflow-hidden">
      <style>{`
        @keyframes carnivalChase {
          0%, 100% {
            opacity: 0.35;
            filter: drop-shadow(0 0 2px rgba(245, 158, 11, 0.4));
          }
          50% {
            opacity: 1;
            filter: drop-shadow(0 0 8px #fef08a);
            fill: #ffffff;
          }
        }
        @keyframes needleWobble {
          0% { transform: rotate(0deg); }
          25% { transform: rotate(-5deg); }
          75% { transform: rotate(5deg); }
          100% { transform: rotate(0deg); }
        }
      `}</style>

      {/* ─── Compact Top Ribbon: Minimal vertical height, all info visible ─── */}
      <div className="bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2.5 z-10 shrink-0">
        {/* Left: Active Team + Survival Pill + Roster Badges */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-black text-slate-900 flex items-center gap-1">
              <span>🎡</span> {activeTeam.name}
            </span>
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700">
              <span className="text-emerald-600">{aliveMembers.length} Left</span>
              <span className="text-slate-400 mx-1">·</span>
              <span className="text-red-500">{eliminatedMembers.length} Out</span>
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
                  <span
                    className={`text-[9px] uppercase px-1 rounded font-black ${
                      isElim ? 'bg-red-200 text-red-800' : 'bg-emerald-200 text-emerald-900'
                    }`}
                  >
                    {isElim ? 'Out' : 'Left'}
                  </span>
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
                Start Next Turn →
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
                onClick={() => {
                  if (
                    window.confirm(
                      `Apply No Elimination for ${activeTeam.name}? No members will be eliminated, and you may proceed to the next turn.`,
                    )
                  ) {
                    clearPendingWheelResult(gameId, turnNumber)
                    setFullScreen(false)
                    onNoElimination()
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
        {spinError && (
          <div className="mb-2 p-2 px-3 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg shadow-2xs">
            ⚠️ {spinError}
          </div>
        )}

        {/* Scaled Wheel Graphic */}
        <div className="relative w-full max-w-[480px] sm:max-w-[540px] md:max-w-[600px] lg:max-w-[650px] aspect-square max-h-[64vh] flex items-center justify-center">
          <svg
            viewBox="0 0 400 400"
            className="w-full h-full drop-shadow-[0_15px_35px_rgba(79,70,229,0.25)] overflow-visible select-none"
          >
            <defs>
              <linearGradient id="goldRimGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="25%" stopColor="#f59e0b" />
                <stop offset="50%" stopColor="#b45309" />
                <stop offset="75%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
              <radialGradient id="centerHubGrad" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#4338ca" />
                <stop offset="60%" stopColor="#312e81" />
                <stop offset="100%" stopColor="#1e1b4b" />
              </radialGradient>
              <linearGradient id="pointerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ef4444" />
                <stop offset="50%" stopColor="#dc2626" />
                <stop offset="100%" stopColor="#991b1b" />
              </linearGradient>
            </defs>

            {/* Outer Decorative Rings */}
            <circle cx="200" cy="200" r="195" fill="#0f172a" stroke="#1e293b" strokeWidth="4" />
            <circle cx="200" cy="200" r="183" fill="none" stroke="url(#goldRimGradient)" strokeWidth="18" />
            <circle cx="200" cy="200" r="173" fill="none" stroke="#0f172a" strokeWidth="3" />

            {/* 24 Perimeter Carnival Chase Lights */}
            {CARNIVAL_BULBS.map((bulb) => {
              const delay = bulb.phase * 0.14
              return (
                <g key={bulb.id}>
                  <circle
                    cx={bulb.cx}
                    cy={bulb.cy}
                    r="6.5"
                    fill="#78350f"
                    stroke="#451a03"
                    strokeWidth="1"
                  />
                  <circle
                    cx={bulb.cx}
                    cy={bulb.cy}
                    r="4.5"
                    fill={isSpinning ? '#fef08a' : '#fde047'}
                    stroke="#b45309"
                    strokeWidth="1"
                    style={{
                      animation: isSpinning
                        ? `carnivalChase 0.56s infinite ease-in-out ${delay}s`
                        : 'none',
                    }}
                  />
                  <circle
                    cx={bulb.cx - 1.2}
                    cy={bulb.cy - 1.2}
                    r="1.2"
                    fill="#ffffff"
                    opacity="0.85"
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
                transitionDuration: isSpinning ? '5000ms' : '0ms',
                transitionTimingFunction: isSpinning
                  ? 'cubic-bezier(0.12, 0.85, 0.18, 1)'
                  : 'ease',
              }}
            >
              {renderWheelSlices()}
              {/* Wheel Outer Border Ring */}
              <circle
                cx="200"
                cy="200"
                r="165"
                fill="none"
                stroke="#0f172a"
                strokeWidth="4"
              />
            </g>

            {/* 3D Center Hub */}
            <g className="drop-shadow-lg pointer-events-none">
              <circle
                cx="200"
                cy="200"
                r="36"
                fill="url(#goldRimGradient)"
                stroke="#78350f"
                strokeWidth="2"
              />
              <circle
                cx="200"
                cy="200"
                r="28"
                fill="url(#centerHubGrad)"
                stroke="#fbbf24"
                strokeWidth="2"
              />
              <circle
                cx="194"
                cy="194"
                r="16"
                fill="#ffffff"
                opacity="0.15"
              />
              <text
                x="200"
                y="207"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="20"
                fontWeight="bold"
                style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.6))' }}
              >
                🎡
              </text>
            </g>

            {/* Stationary Top Pointer Needle (12 o'clock, pointing into the wheel) */}
            <g
              className="pointer-events-none"
              style={{
                filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.5))',
                animation: isSpinning ? 'needleWobble 0.14s infinite ease-in-out' : 'none',
                transformOrigin: '200px 16px',
              }}
            >
              <polygon
                points="200,48 186,10 214,10"
                fill="url(#pointerGrad)"
                stroke="#ffffff"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle
                cx="200"
                cy="16"
                r="5"
                fill="#fbbf24"
                stroke="#78350f"
                strokeWidth="1.5"
              />
              <circle
                cx="199"
                cy="15"
                r="1.5"
                fill="#ffffff"
                opacity="0.8"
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
                  className="w-full py-3.5 px-6 bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-600 hover:from-indigo-700 hover:via-indigo-800 hover:to-purple-700 disabled:opacity-50 text-white font-black text-base sm:text-lg rounded-2xl shadow-lg hover:shadow-indigo-500/25 transition-all hover:scale-[1.02] active:scale-95 text-center cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>🎡</span> Spin the Wheel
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
              <span>✓</span> Elimination Confirmed
            </div>
            <p className="text-xs text-slate-600 font-medium">
              {isPassedTurn && activePassedQuestionIndex === 1
                ? `Elimination applied for Question 1. ${activeTeam?.name ?? 'Team'} must now answer Question 2 (Own Question)!`
                : 'Member status has been updated. Click below to continue to the next turn.'}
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
                  Start Next Turn →
                </button>
              )}
              <button
                type="button"
                onClick={() => setFullScreen(false)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 transition-all cursor-pointer"
              >
                Dashboard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
