/**
 * Wheel Section Component
 *
 * Implements the random "Spin the Wheel" participant selection.
 * Features:
 * - Truly random selection from eligible non-eliminated, unshielded members.
 * - Injectable/testable random logic separated from animation.
 * - Shuffling animation for visual engagement.
 * - Does NOT automatically eliminate; organiser must confirm.
 * - Preserves pending selection across page refreshes.
 */

import React, { useState, useEffect } from 'react'
import type { GameState, Member, Team } from '../engine/types'
import {
  spinWheel,
  savePendingWheelResult,
  getPendingWheelResult,
  clearPendingWheelResult,
} from '../wheel/wheel-selection'

interface WheelSectionProps {
  state: GameState
  activeTeam: Team | null
  onConfirmElimination: (memberId: string) => void
  disabled?: boolean
}

export const WheelSection: React.FC<WheelSectionProps> = ({
  state,
  activeTeam,
  onConfirmElimination,
  disabled,
}) => {
  const [isSpinning, setIsSpinning] = useState(false)
  const [displayedName, setDisplayedName] = useState<string>('')
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [spinError, setSpinError] = useState<string | null>(null)

  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const gameId = state.gameId

  // Check for restored pending selection on mount / turn change
  useEffect(() => {
    if (gameId && turnNumber > 0) {
      const pending = getPendingWheelResult(gameId, turnNumber)
      if (pending) {
        setSelectedMember(pending)
        setDisplayedName(pending.name)
      } else {
        setSelectedMember(null)
        setDisplayedName('')
      }
    }
  }, [gameId, turnNumber])

  if (!activeTeam) {
    return null
  }

  const handleSpin = () => {
    setSpinError(null)
    const result = spinWheel(state, activeTeam.id)

    if (!result.success) {
      setSpinError(result.error)
      return
    }

    const victim = result.selectedMember
    // Persist pending selection so page refresh retains exact member
    savePendingWheelResult(gameId, turnNumber, victim)

    setIsSpinning(true)
    const eligibleNames = result.eligibleMembers.map((m) => m.name)
    let count = 0
    const maxShuffles = 18

    const interval = setInterval(() => {
      count++
      const randomIdx = Math.floor(Math.random() * eligibleNames.length)
      setDisplayedName(eligibleNames[randomIdx] || victim.name)

      if (count >= maxShuffles) {
        clearInterval(interval)
        setIsSpinning(false)
        setSelectedMember(victim)
        setDisplayedName(victim.name)
      }
    }, 90)
  }

  const handleConfirm = () => {
    if (!selectedMember) return
    clearPendingWheelResult(gameId, turnNumber)
    onConfirmElimination(selectedMember.id)
    setSelectedMember(null)
    setDisplayedName('')
  }

  const handleCancelPending = () => {
    clearPendingWheelResult(gameId, turnNumber)
    setSelectedMember(null)
    setDisplayedName('')
  }

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Spin the Wheel — Elimination Selection
          </h3>
          <p className="text-xs text-slate-500">
            Team: <span className="font-semibold text-slate-800">{activeTeam.name}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleSpin}
          disabled={disabled || isSpinning || selectedMember !== null}
          className="px-5 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-sm rounded-md shadow-sm transition-colors flex items-center gap-2"
        >
          {isSpinning ? 'Spinning...' : 'Spin the Wheel'}
        </button>
      </div>

      {spinError && (
        <div className="p-3 mb-4 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-md">
          {spinError}
        </div>
      )}

      {/* Animation & Selection Display */}
      <div className="py-6 px-4 bg-slate-50 border border-slate-200 rounded-lg text-center flex flex-col items-center justify-center min-h-[140px]">
        {isSpinning && (
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-widest text-purple-600 animate-pulse">
              Selecting eligible member...
            </span>
            <div className="text-3xl md:text-4xl font-extrabold text-slate-800 font-mono tracking-tight">
              {displayedName}
            </div>
          </div>
        )}

        {!isSpinning && selectedMember && (
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-widest text-red-600">
              Selected by Wheel:
            </span>
            <div className="text-3xl md:text-4xl font-extrabold text-red-700 font-mono tracking-tight bg-red-50 border border-red-200 px-6 py-2 rounded-lg">
              {selectedMember.name}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Member is NOT yet eliminated. Organiser confirmation is mandatory.
            </p>

            <div className="flex gap-2 mt-3">
              <button
                type="button"
                onClick={handleConfirm}
                disabled={disabled}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-sm rounded shadow-sm transition-colors"
              >
                Confirm Elimination of {selectedMember.name}
              </button>
              <button
                type="button"
                onClick={handleCancelPending}
                disabled={disabled}
                className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium rounded transition-colors"
              >
                Cancel / Respin
              </button>
            </div>
          </div>
        )}

        {!isSpinning && !selectedMember && !spinError && (
          <div className="text-slate-400 text-sm">
            Click <strong className="text-slate-600">&quot;Spin the Wheel&quot;</strong> to randomly select one eligible member for elimination.
          </div>
        )}
      </div>
    </div>
  )
}
