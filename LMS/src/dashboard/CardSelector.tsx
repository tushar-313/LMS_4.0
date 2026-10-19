/**
 * Card Selector & Organiser Catalogue Component
 *
 * Implements the manual physical card selection workflow:
 * - Reference of all 22 cards (Green, Blue, Red tiers).
 * - Organiser selects the physical card announced by a team.
 * - Enters target team, member, or choice where required.
 * - Shows proposed effect and timing validation.
 * - Explicit organiser confirmation applies the effect through the engine.
 */

import React, { useState } from 'react'
import { CardTier, CardType } from '../engine/types'
import type { GameState, MemberId, TeamId } from '../engine/types'
import { CARD_DEFINITIONS } from '../engine/cards/card-definitions'
import { validateCardProposal } from '../engine/cards/card-workflow'

interface CardSelectorProps {
  state: GameState
  onPlayCard: (params: {
    cardType: CardType
    sourceTeamId: TeamId
    targetTeamId?: TeamId
    selectedMemberId?: MemberId
    choice?: string
  }) => void
  disabled?: boolean
}

export const CardSelector: React.FC<CardSelectorProps> = ({
  state,
  onPlayCard,
  disabled,
}) => {
  const [selectedCardType, setSelectedCardType] = useState<CardType | null>(null)
  const [sourceTeamId, setSourceTeamId] = useState<string>(
    state.currentTurn?.activeTeamId || (state.teams[0]?.id ?? '')
  )
  const [targetTeamId, setTargetTeamId] = useState<string>('')
  const [selectedMemberId, setSelectedMemberId] = useState<string>('')
  const [choice, setChoice] = useState<string>('')
  const [tierFilter, setTierFilter] = useState<'all' | CardTier>('all')

  const cardList = Object.values(CARD_DEFINITIONS)
  const filteredCards = tierFilter === 'all'
    ? cardList
    : cardList.filter((c) => c.tier === tierFilter)

  const activeDef = selectedCardType ? CARD_DEFINITIONS[selectedCardType] : null

  // Validate proposal dynamically
  const proposalValidation = activeDef && sourceTeamId
    ? validateCardProposal(state, {
        cardType: activeDef.type,
        sourceTeamId: sourceTeamId as TeamId,
        targetTeamId: targetTeamId ? (targetTeamId as TeamId) : undefined,
        selectedMemberId: selectedMemberId ? (selectedMemberId as MemberId) : undefined,
        choice: choice || undefined,
      })
    : null

  const handleApply = () => {
    if (!activeDef || !sourceTeamId) return
    onPlayCard({
      cardType: activeDef.type,
      sourceTeamId: sourceTeamId as TeamId,
      targetTeamId: targetTeamId ? (targetTeamId as TeamId) : undefined,
      selectedMemberId: selectedMemberId ? (selectedMemberId as MemberId) : undefined,
      choice: choice || undefined,
    })
  }

  // Get members for member selection dropdown
  const memberSourceTeam = state.teams.find((t) => t.id === (targetTeamId || sourceTeamId))
  const availableMembers = memberSourceTeam ? memberSourceTeam.members : []

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="pb-3 mb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Power Cards — Physical Card Entry
          </h3>
          <p className="text-xs text-slate-500">
            Select the physical card announced by a team to validate & apply.
          </p>
        </div>

        {/* Tier filter tabs */}
        <div className="flex rounded-md shadow-sm border border-slate-200 overflow-hidden text-xs">
          <button
            type="button"
            onClick={() => setTierFilter('all')}
            className={`px-3 py-1 font-semibold ${
              tierFilter === 'all' ? 'bg-slate-800 text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            All (22)
          </button>
          <button
            type="button"
            onClick={() => setTierFilter(CardTier.Green)}
            className={`px-3 py-1 font-semibold ${
              tierFilter === CardTier.Green ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            Green (8)
          </button>
          <button
            type="button"
            onClick={() => setTierFilter(CardTier.Blue)}
            className={`px-3 py-1 font-semibold ${
              tierFilter === CardTier.Blue ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-800 hover:bg-blue-100'
            }`}
          >
            Blue (8)
          </button>
          <button
            type="button"
            onClick={() => setTierFilter(CardTier.Red)}
            className={`px-3 py-1 font-semibold ${
              tierFilter === CardTier.Red ? 'bg-red-600 text-white' : 'bg-red-50 text-red-800 hover:bg-red-100'
            }`}
          >
            Red (6)
          </button>
        </div>
      </div>

      {/* Card Grid / List */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mb-4 max-h-56 overflow-y-auto p-1">
        {filteredCards.map((c) => {
          const isSelected = selectedCardType === c.type
          let tierBadgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300'
          if (c.tier === CardTier.Blue) tierBadgeColor = 'bg-blue-100 text-blue-800 border-blue-300'
          if (c.tier === CardTier.Red) tierBadgeColor = 'bg-red-100 text-red-800 border-red-300'

          return (
            <button
              key={c.type}
              type="button"
              disabled={disabled}
              onClick={() => setSelectedCardType(c.type)}
              className={`p-2 rounded text-left border text-xs transition-all ${
                isSelected
                  ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-400 font-bold'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold uppercase border ${tierBadgeColor}`}>
                  {c.tier}
                </span>
              </div>
              <div className="font-semibold text-slate-800 truncate">{c.name}</div>
            </button>
          )
        })}
      </div>

      {/* Selected Card Details and Action Inputs */}
      {activeDef && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-base font-bold text-slate-900">{activeDef.name}</h4>
            <span className="text-xs font-mono text-slate-500 uppercase">{activeDef.tier} Tier</span>
          </div>

          <p className="text-xs text-slate-700 mb-2 font-medium">{activeDef.description}</p>
          <div className="text-[11px] text-slate-500 italic mb-3">
            <strong>Timing:</strong> {activeDef.timingRule}
          </div>

          {/* Form Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3 pt-2 border-t border-slate-200">
            {/* Source Team */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Playing Team:
              </label>
              <select
                value={sourceTeamId}
                onChange={(e) => setSourceTeamId(e.target.value)}
                disabled={disabled}
                className="w-full text-xs p-2 border border-slate-300 rounded bg-white"
              >
                {state.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.id === state.currentTurn?.activeTeamId ? '(Active Turn)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Target Team (if required) */}
            {activeDef.requiresTarget && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Target Team:
                </label>
                <select
                  value={targetTeamId}
                  onChange={(e) => setTargetTeamId(e.target.value)}
                  disabled={disabled}
                  className="w-full text-xs p-2 border border-slate-300 rounded bg-white"
                >
                  <option value="">Select target team...</option>
                  {state.teams
                    .filter((t) => t.id !== sourceTeamId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Target Member (if required) */}
            {activeDef.requiresMemberSelection && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Selected Member:
                </label>
                <select
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  disabled={disabled}
                  className="w-full text-xs p-2 border border-slate-300 rounded bg-white"
                >
                  <option value="">Select member...</option>
                  {availableMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Choice input for Joker/TradeTheDead */}
            {(activeDef.type === CardType.Joker || activeDef.type === CardType.TradeTheDead) && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Specific Choice / Option:
                </label>
                <input
                  type="text"
                  value={choice}
                  onChange={(e) => setChoice(e.target.value)}
                  disabled={disabled}
                  placeholder="e.g. Card type to mimic or trade"
                  className="w-full text-xs p-2 border border-slate-300 rounded bg-white"
                />
              </div>
            )}
          </div>

          {/* Validation Feedback */}
          {proposalValidation && (
            <div className="mb-3">
              {proposalValidation.errors.length > 0 ? (
                <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">
                  <div className="font-bold">Card Not Allowed Currently:</div>
                  <ul className="list-disc list-inside mt-0.5">
                    {proposalValidation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between">
                  <span>Card is eligible to play in this turn window.</span>
                  {proposalValidation.warnings.length > 0 && (
                    <span className="text-[11px] text-amber-700">
                      ({proposalValidation.warnings[0]})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Confirm Button */}
          <button
            type="button"
            onClick={handleApply}
            disabled={disabled || !proposalValidation?.valid}
            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider rounded shadow-sm transition-colors text-center"
          >
            Confirm & Apply {activeDef.name}
          </button>
        </div>
      )}
    </div>
  )
}
