/**
 * Wheel Section Component
 *
 * Implements the random "Spin the Wheel" participant selection and manual overrides:
 * - Truly random selection from eligible non-eliminated members.
 * - "Spin Again" button allowing the organiser to reroll the wheel.
 * - "Eliminate Without Wheel": manual member selection with explicit confirmation.
 * - "No Elimination" button for exceptional situations (allows normal progression).
 * - Shuffling animation for engagement.
 * - Never eliminates automatically; requires explicit organiser confirmation.
 * - Preserves pending selection across page refreshes.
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

  // Manual elimination state
  const [manualMemberId, setManualMemberId] = useState<string>('')

  const turnNumber = state.currentTurn?.turnNumber ?? 0
  const gameId = state.gameId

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

  if (!activeTeam) {
    return null
  }

  const aliveMembers = activeTeam ? getEligibleMembersForWheel(activeTeam) : []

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
      setDisplayedName(eligibleNames[randomIdx] || victim.name)

      if (count >= maxShuffles) {
        clearInterval(interval)
        setIsSpinning(false)
        setSelectedMember(victim)
        setDisplayedName(victim.name)
      }
    }, 85)
  }

  const handleConfirmElimination = () => {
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

  const handleManualEliminate = () => {
    if (!manualMemberId) return
    const member = activeTeam.members.find((m) => m.id === manualMemberId)
    if (!member) return

    const confirmed = window.confirm(
      `Confirm manual elimination of ${member.name} from ${activeTeam.name} without using the wheel?`
    )
    if (confirmed) {
      clearPendingWheelResult(gameId, turnNumber)
      onConfirmElimination(member.id)
      setManualMemberId('')
    }
  }

  const isTurnComplete = state.currentTurn?.phase === 'turn_complete'

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-xl shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-lg font-extrabold text-slate-900">
            Adjudication & Elimination
          </h3>
          <p className="text-xs text-slate-500">
            Active Team: <strong className="text-slate-800">{activeTeam.name}</strong> ({aliveMembers.length} alive members)
          </p>
        </div>

        {/* Global Second Chance & No Elimination Overrides */}
        <div className="flex items-center gap-2">
          {!isTurnComplete && !secondChanceUsed && onSecondChance && (
            <button
              type="button"
              disabled={disabled}
              onClick={onSecondChance}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1"
            >
              <span>↺</span> Second Chance
            </button>
          )}

          {!isTurnComplete && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                if (window.confirm(`Apply No Elimination for ${activeTeam.name}? No members will be eliminated, and you may proceed to the next turn.`)) {
                  clearPendingWheelResult(gameId, turnNumber)
                  onNoElimination()
                }
              }}
              className="px-3.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold rounded-lg transition-colors"
            >
              No Elimination
            </button>
          )}

          {isTurnComplete && (
            <button
              type="button"
              disabled={disabled}
              onClick={onCompleteTurn}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg shadow-sm transition-colors"
            >
              Start Next Turn →
            </button>
          )}
        </div>
      </div>

      {spinError && (
        <div className="p-3 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg">
          {spinError}
        </div>
      )}

      {/* Grid: 2 Columns (Wheel on Left, Manual on Right) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Spin the Wheel */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase text-purple-700">Option 1: Spin the Wheel</span>
              {selectedMember && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                  Pending Confirmation
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Randomly selects one eligible member of {activeTeam.name}.
            </p>
          </div>

          {/* Wheel Selection Box */}
          <div className="py-4 px-3 bg-white border border-slate-200 rounded-lg text-center min-h-[110px] flex flex-col items-center justify-center">
            {isSpinning && (
              <div className="space-y-1">
                <span className="text-[11px] uppercase font-bold tracking-wider text-purple-600 animate-pulse">
                  Spinning Wheel...
                </span>
                <div className="text-2xl font-black text-slate-800 font-mono">
                  {displayedName}
                </div>
              </div>
            )}

            {!isSpinning && selectedMember && (
              <div className="space-y-2">
                <span className="text-[11px] uppercase font-bold tracking-wider text-red-600">
                  Wheel Selected:
                </span>
                <div className="text-2xl font-black text-red-700 font-mono bg-red-50 border border-red-200 px-4 py-1 rounded">
                  {selectedMember.name}
                </div>
                <div className="flex flex-wrap gap-2 justify-center pt-1">
                  <button
                    type="button"
                    onClick={handleConfirmElimination}
                    disabled={disabled}
                    className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded shadow-sm transition-colors"
                  >
                    Confirm Elimination
                  </button>
                  <button
                    type="button"
                    onClick={handleSpinOrRespin}
                    disabled={disabled}
                    className="px-3 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-800 font-bold text-xs rounded border border-purple-300 transition-colors"
                  >
                    Spin Again
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelPending}
                    disabled={disabled}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs rounded transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {!isSpinning && !selectedMember && (
              <div className="text-xs text-slate-400">
                Click below to spin the wheel for {activeTeam.name}.
              </div>
            )}
          </div>

          {!selectedMember && (
            <button
              type="button"
              disabled={disabled || isSpinning || aliveMembers.length === 0}
              onClick={handleSpinOrRespin}
              className="w-full py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-lg shadow-sm transition-colors text-center"
            >
              {isSpinning ? 'Spinning...' : 'Spin the Wheel'}
            </button>
          )}
        </div>

        {/* Right: Eliminate Without Wheel */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between space-y-4">
          <div>
            <span className="text-xs font-bold uppercase text-slate-700 block mb-1">
              Option 2: Eliminate Without Wheel
            </span>
            <p className="text-xs text-slate-500">
              Directly select a specific eligible member to eliminate manually.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Choose Eligible Member:
              </label>
              <select
                value={manualMemberId}
                onChange={(e) => setManualMemberId(e.target.value)}
                disabled={disabled || aliveMembers.length === 0}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-medium focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                <option value="">-- Select Member to Eliminate --</option>
                {aliveMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({activeTeam.name})
                  </option>
                ))}
              </select>
            </div>

            <div className="text-[11px] text-slate-400">
              Requires explicit confirmation dialog. Updates status and leaderboard immediately.
            </div>
          </div>

          <button
            type="button"
            disabled={disabled || !manualMemberId}
            onClick={handleManualEliminate}
            className="w-full py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-lg shadow-sm transition-colors text-center"
          >
            Eliminate Selected Member
          </button>
        </div>
      </div>
    </div>
  )
}
