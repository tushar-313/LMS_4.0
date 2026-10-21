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

import React, { useState, useEffect } from 'react'
import type { GameState, Member, Team } from '../engine/types'
import {
  spinWheel,
  savePendingWheelResult,
  getPendingWheelResult,
  clearPendingWheelResult,
  getEligibleMembersForWheel,
} from '../wheel/wheel-selection'

interface WheelSectionProps {
  state: GameState
  activeTeam: Team | null
  isFullScreen?: boolean
  onToggleFullScreen?: (val: boolean) => void
  secondChanceUsed?: boolean
  onConfirmElimination: (memberId: string) => void
  onNoElimination: () => void
  onCompleteTurn: () => void
  onSecondChance?: () => void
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
  onSecondChance,
  disabled,
}) => {
  const [isSpinning, setIsSpinning] = useState(false)
  const [displayedName, setDisplayedName] = useState<string>('')
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [spinError, setSpinError] = useState<string | null>(null)
  const [internalFullScreen, setInternalFullScreen] = useState(true)
  const isFullScreen = isFullScreenProp !== undefined ? isFullScreenProp : internalFullScreen

  const setFullScreen = (val: boolean) => {
    setInternalFullScreen(val)
    if (onToggleFullScreen) {
      onToggleFullScreen(val)
    }
    if (!val && typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
  }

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
          setDisplayedName(stillAlive.name)
        } else {
          clearPendingWheelResult(gameId, turnNumber)
          setSelectedMember(null)
          setDisplayedName('')
        }
      } else {
        setSelectedMember(null)
        setDisplayedName('')
      }
    }
  }, [gameId, turnNumber, activeTeam])

  if (!activeTeam || !isFullScreen) {
    return null
  }

  const aliveMembers = activeTeam ? getEligibleMembersForWheel(activeTeam) : []
  const eliminatedMembers = activeTeam
    ? activeTeam.members.filter((m) => m.status === 'eliminated')
    : []

  const handleSpinOrRespin = () => {
    setSpinError(null)
    const result = spinWheel(state, activeTeam.id)

    if (!result.success) {
      setSpinError(result.error)
      return
    }

    const victim = result.selectedMember
    savePendingWheelResult(gameId, turnNumber, victim)

    setIsSpinning(true)
    const eligibleNames = result.eligibleMembers.map((m) => m.name)
    let count = 0
    const maxShuffles = 16

    const interval = setInterval(() => {
      count++
      const randomIdx = Math.floor(Math.random() * eligibleNames.length)
      setDisplayedName(eligibleNames[randomIdx] ?? victim.name)

      if (count >= maxShuffles) {
        clearInterval(interval)
        setIsSpinning(false)
        setSelectedMember(victim)
        setDisplayedName(victim.name)
      }
    }, 70)
  }

  const handleConfirmElimination = () => {
    if (!selectedMember) return
    clearPendingWheelResult(gameId, turnNumber)
    setFullScreen(false)
    onConfirmElimination(selectedMember.id)
    setSelectedMember(null)
    setDisplayedName('')
  }

  const handleCancelPending = () => {
    clearPendingWheelResult(gameId, turnNumber)
    setSelectedMember(null)
    setDisplayedName('')
  }

  const handleManualEliminate = () => {
    if (!manualMemberId) return
    const member = activeTeam.members.find((m) => m.id === manualMemberId)
    if (!member) return

    clearPendingWheelResult(gameId, turnNumber)
    setFullScreen(false)
    onConfirmElimination(member.id)
    setManualMemberId('')
  }

  const isTurnComplete = state.currentTurn?.phase === 'turn_complete'

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-100 text-slate-900 overflow-y-auto p-4 md:p-8 flex flex-col justify-between space-y-6"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-2xl md:text-3xl font-black text-slate-900 flex items-center gap-2">
            <span>🎡</span> Adjudication & Elimination
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Active Team:{' '}
            <strong className="text-indigo-600 font-extrabold">
              {activeTeam.name}
            </strong>{' '}
            ({aliveMembers.length} alive members)
          </p>
        </div>

        {/* Global Controls & Overrides */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Full Screen Toggle */}
          <button
            type="button"
            onClick={() => setFullScreen(!isFullScreen)}
            className="px-3.5 py-2 text-xs font-bold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors flex items-center gap-1.5"
            title={isFullScreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          >
            <span>{isFullScreen ? '⤓' : '⛶'}</span>
            <span>{isFullScreen ? 'Exit Full Screen' : 'Full Screen'}</span>
          </button>

          {!isTurnComplete && !secondChanceUsed && onSecondChance && (
            <button
              type="button"
              disabled={disabled}
              onClick={onSecondChance}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-xs font-bold rounded-lg shadow-sm transition-all flex items-center gap-1"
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
              className="px-4 py-2 text-xs font-bold rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 shadow-2xs transition-colors"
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
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-md transition-all hover:scale-105"
            >
              Start Next Turn →
            </button>
          )}
        </div>
      </div>

      {spinError && (
        <div className="p-3 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-xl shadow-2xs">
          ⚠️ {spinError}
        </div>
      )}

      {/* ─── Team Members Display: Showing All Left or Eliminated + Quick Manual Elimination ─── */}
      <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-600">
              {activeTeam.name} — Member Roster & Survival Status:
            </span>
            <span className="text-xs font-bold text-slate-700">
              <strong className="text-emerald-600 font-extrabold">
                {aliveMembers.length} Left
              </strong>{' '}
              ·{' '}
              <strong className="text-red-600 font-extrabold">
                {eliminatedMembers.length} Eliminated
              </strong>
            </span>
          </div>

          {/* Small compact manual eliminate on top */}
          {!isTurnComplete && (
            <div className="flex items-center gap-2">
              <select
                value={manualMemberId}
                onChange={(e) => setManualMemberId(e.target.value)}
                disabled={disabled || aliveMembers.length === 0}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500 shadow-2xs"
              >
                <option value="">Manual Eliminate Member...</option>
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
                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-lg shadow-sm transition-all whitespace-nowrap cursor-pointer active:scale-95"
              >
                Eliminate
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          {activeTeam.members.map((m) => {
            const isElim = m.status === 'eliminated'
            return (
              <div
                key={m.id}
                className={`p-2.5 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 transition-all ${
                  isElim
                    ? 'bg-red-50/70 border-red-200 text-red-600 line-through opacity-75'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-950 shadow-2xs'
                }`}
              >
                <div className="flex items-center gap-1.5 truncate">
                  <span className="text-[10px]">{isElim ? '✕' : '●'}</span>
                  <span className="truncate">{m.name}</span>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                    isElim
                      ? 'bg-red-200 text-red-800'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {isElim ? 'Out' : 'Left'}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* ─── Main Viewport Area: Spin the Wheel prominently displayed without scrolling ─── */}
      <div className="space-y-6 max-w-4xl mx-auto w-full my-auto py-2">
        <div className="p-6 md:p-8 rounded-2xl border-2 border-indigo-200 bg-white shadow-md space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-sm md:text-base font-black uppercase tracking-wider flex items-center gap-2 text-indigo-700">
              <span>🎡</span> Spin the Wheel
            </span>
            {selectedMember && (
              <span className="text-xs font-black uppercase px-2.5 py-1 rounded-md bg-amber-100 border border-amber-300 text-amber-800 animate-pulse">
                Pending Confirmation
              </span>
            )}
          </div>

          {/* Wheel Selection Box prominently in viewport */}
          <div className="py-8 px-6 rounded-2xl text-center min-h-[160px] flex flex-col items-center justify-center border-2 border-dashed border-indigo-100 bg-indigo-50/30 transition-all shadow-inner">
            {isSpinning && (
              <div className="space-y-2 animate-pulse">
                <span className="text-xs uppercase font-extrabold tracking-widest text-indigo-600">
                  🎡 Spinning the Wheel for {activeTeam.name}...
                </span>
                <div className="text-3xl md:text-6xl font-black font-mono text-indigo-700 tracking-wider">
                  {displayedName}
                </div>
              </div>
            )}

            {!isSpinning && selectedMember && (
              <div className="space-y-4 w-full max-w-md mx-auto">
                <span className="text-xs uppercase font-black tracking-widest text-red-600">
                  🎯 Wheel Landed On:
                </span>
                <div className="text-2xl md:text-4xl font-black text-red-700 font-mono bg-red-50 border-2 border-red-400 px-6 py-3 rounded-2xl shadow-md">
                  {selectedMember.name}
                </div>
                <div className="flex flex-wrap gap-2.5 justify-center pt-2">
                  <button
                    type="button"
                    onClick={handleConfirmElimination}
                    disabled={disabled}
                    className="px-6 py-3 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black text-sm rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer hover:scale-[1.02]"
                  >
                    <span>✕</span> Confirm Elimination
                  </button>
                  <button
                    type="button"
                    onClick={handleSpinOrRespin}
                    disabled={disabled}
                    className="px-4 py-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-300 transition-all cursor-pointer shadow-2xs"
                  >
                    ↺ Spin Again
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelPending}
                    disabled={disabled}
                    className="px-3.5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-300 transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {!isSpinning && !selectedMember && (
              <div className="space-y-2">
                <div className="text-base md:text-xl font-extrabold text-slate-900">
                  Randomly selects one eligible member of {activeTeam.name}.
                </div>
                <div className="text-xs text-slate-500 font-medium">
                  Click below to spin the wheel in front of the audience.
                </div>
              </div>
            )}
          </div>

          {!selectedMember && !isTurnComplete && (
            <button
              type="button"
              disabled={disabled || isSpinning || aliveMembers.length === 0}
              onClick={handleSpinOrRespin}
              className="w-full max-w-md mx-auto block py-4 px-6 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-black text-lg rounded-xl shadow-lg transition-all hover:scale-[1.02] active:scale-95 text-center cursor-pointer"
            >
              {isSpinning ? '🎡 Spinning...' : '🎡 Spin the Wheel'}
            </button>
          )}
        </div>

        {/* ─── Post-Elimination / Turn Complete Banner ─── */}
        {isTurnComplete && (
          <div className="p-6 rounded-2xl border-2 border-emerald-300 bg-emerald-50 text-center space-y-4 shadow-md text-emerald-950">
            <div className="text-xl md:text-3xl font-black text-emerald-700 flex items-center justify-center gap-2">
              <span>✓</span> Elimination Confirmed
            </div>
            <p className="text-xs md:text-sm text-slate-600 max-w-lg mx-auto font-medium">
              {activeTeam.name} member status has been updated. The remaining team members are displayed above. Click below to continue to the next turn.
            </p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setFullScreen(false)
                onCompleteTurn()
              }}
              className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-black text-base rounded-xl shadow-lg transition-all hover:scale-105 cursor-pointer"
            >
              Start Next Turn →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
