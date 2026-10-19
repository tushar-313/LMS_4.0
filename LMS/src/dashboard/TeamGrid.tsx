/**
 * Team Grid & Survival Overview Component
 *
 * Displays all 20 teams, survivor counts, member statuses,
 * and qualification towards the final 5 Tiles round.
 */

import React from 'react'
import { MemberStatus, TeamStatus } from '../engine/types'
import type { GameState, Team } from '../engine/types'
import { getEligibleAliveTeams } from '../engine/qualification'

interface TeamGridProps {
  state: GameState
  activeTeamId: string | null
  onCheckQualification: () => void
  onConfirmQualification: () => void
  disabled?: boolean
}

export const TeamGrid: React.FC<TeamGridProps> = ({
  state,
  activeTeamId,
  onCheckQualification,
  onConfirmQualification,
  disabled,
}) => {
  const aliveTeams = getEligibleAliveTeams(state)
  const isQualificationReady = aliveTeams.length <= state.qualificationTarget

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="pb-3 mb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Team Survival & Qualification Tracker
          </h3>
          <p className="text-xs text-slate-500">
            {aliveTeams.length} of {state.teams.length} teams alive • Target for final Tiles round: {state.qualificationTarget} teams
          </p>
        </div>

        {/* Qualification Controls */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCheckQualification}
            disabled={disabled}
            className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded border border-slate-300 transition-colors"
          >
            Check Status
          </button>

          {isQualificationReady && (
            <button
              type="button"
              onClick={onConfirmQualification}
              disabled={disabled}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-sm animate-pulse transition-colors"
            >
              Confirm Qualification (Final 5)
            </button>
          )}
        </div>
      </div>

      {isQualificationReady && (
        <div className="mb-4 p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-xs font-bold text-emerald-900 flex items-center justify-between">
          <span>
            QUALIFICATION THRESHOLD REACHED: Only {aliveTeams.length} surviving teams remain!
          </span>
          <span className="text-[11px] font-normal text-emerald-700">
            Organiser confirmation required to finalize.
          </span>
        </div>
      )}

      {/* Grid of 20 teams */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto p-1">
        {state.teams.map((team: Team) => {
          const isActiveTurn = team.id === activeTeamId
          const aliveMembers = team.members.filter((m) => m.status !== MemberStatus.Eliminated)
          const isQualified = team.status === TeamStatus.Qualified
          const isEliminated = team.status === TeamStatus.Eliminated || aliveMembers.length === 0

          let cardBorder = 'border-slate-200 bg-white'
          if (isActiveTurn) {
            cardBorder = 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-400'
          } else if (isQualified) {
            cardBorder = 'border-emerald-500 bg-emerald-50/40'
          } else if (isEliminated) {
            cardBorder = 'border-slate-200 bg-slate-100/60 opacity-60'
          }

          return (
            <div
              key={team.id}
              className={`p-3 rounded-lg border text-xs flex flex-col justify-between transition-all ${cardBorder}`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-800 truncate" title={team.name}>
                    {team.name}
                  </span>
                  {isActiveTurn && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase bg-indigo-600 text-white">
                      Active
                    </span>
                  )}
                  {isQualified && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase bg-emerald-600 text-white">
                      Qualified
                    </span>
                  )}
                  {isEliminated && !isQualified && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase bg-red-600 text-white">
                      Out
                    </span>
                  )}
                </div>

                <div className="text-[11px] text-slate-500 mb-2">
                  Survivors: <strong className="text-slate-800">{aliveMembers.length} / {team.members.length}</strong>
                </div>
              </div>

              {/* Member status badges */}
              <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-100">
                {team.members.map((m) => {
                  let badge = 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  let icon = '●'
                  if (m.status === MemberStatus.Eliminated) {
                    badge = 'bg-red-100 text-red-600 border-red-200 line-through'
                    icon = '✕'
                  } else if (m.status === MemberStatus.Protected) {
                    badge = 'bg-amber-100 text-amber-800 border-amber-200'
                    icon = '🛡'
                  }

                  return (
                    <span
                      key={m.id}
                      title={`${m.name} (${m.status})`}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border flex items-center gap-1 ${badge}`}
                    >
                      <span className="text-[8px]">{icon}</span>
                      <span className="truncate max-w-[65px]">{m.name}</span>
                    </span>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
