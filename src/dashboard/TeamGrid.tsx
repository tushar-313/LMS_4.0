/**
 * Team Grid & Survival Overview Component
 *
 * Displays all 20 teams, survivor counts, member statuses,
 * qualification towards the final 5 Tiles round, and manual
 * member status management (Alive <-> Eliminated).
 */

import React, { useState } from 'react'
import { MemberStatus, TeamStatus } from '../engine/types'
import type { GameState, Member, Team } from '../engine/types'
import { getEligibleAliveTeams } from '../engine/qualification'
import { getMemberDisplayName } from './WheelSection'

interface TeamGridProps {
  state: GameState
  activeTeamId: string | null
  onCheckQualification: () => void
  onConfirmQualification: () => void
  onEliminateMember?: (memberId: string) => void
  onReviveMember?: (memberId: string) => void
  disabled?: boolean
}

export const TeamGrid: React.FC<TeamGridProps> = ({
  state,
  activeTeamId,
  onCheckQualification,
  onConfirmQualification,
  onEliminateMember,
  onReviveMember,
  disabled,
}) => {
  const aliveTeams = getEligibleAliveTeams(state)
  const isQualificationReady = aliveTeams.length <= state.qualificationTarget

  // Manual Member Status Override Modal state
  const [targetMemberInfo, setTargetMemberInfo] = useState<{
    member: Member
    team: Team
  } | null>(null)

  // Dropdown-based modal opener state
  const [isDropdownModalOpen, setIsDropdownModalOpen] = useState(false)
  const [selectedTeamId, setSelectedTeamId] = useState<string>('')
  const [selectedMemberId, setSelectedMemberId] = useState<string>('')

  const handleOpenDropdownModal = () => {
    const firstTeam = state.teams[0]
    if (firstTeam) {
      setSelectedTeamId(firstTeam.id)
      setSelectedMemberId(firstTeam.members[0]?.id ?? '')
    }
    setIsDropdownModalOpen(true)
  }

  const handleApplyStatusChange = (
    member: Member,
    _team: Team,
    action: 'eliminate' | 'revive',
  ) => {
    if (action === 'eliminate' && onEliminateMember) {
      onEliminateMember(member.id)
    } else if (action === 'revive' && onReviveMember) {
      onReviveMember(member.id)
    }
    setTargetMemberInfo(null)
    setIsDropdownModalOpen(false)
  }

  const activeSelectedTeam = state.teams.find((t) => t.id === selectedTeamId)
  const activeSelectedMember = activeSelectedTeam?.members.find((m) => m.id === selectedMemberId)

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="pb-3 mb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Team Survival & Qualification Tracker
          </h3>
          <p className="text-xs text-slate-500">
            {aliveTeams.length} of {state.teams.length} teams alive
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenDropdownModal}
            disabled={disabled}
            className="px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold rounded border border-amber-300 transition-colors flex items-center gap-1"
          >
            <span>⚙</span> Change Member Status
          </button>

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
        <div className="mb-4 p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-xs font-bold text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            QUALIFICATION THRESHOLD REACHED: Only {aliveTeams.length} surviving teams remain!
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-normal text-emerald-700">
              Organiser confirmation required to finalize.
            </span>
            <a
              href="/round2"
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-extrabold shadow-sm flex items-center gap-1 cursor-pointer"
            >
              <span>🎯</span> Go to Round 2 ➔
            </a>
          </div>
        </div>
      )}

      {/* List of 20 teams - One team displayed in each row */}
      <div className="flex flex-col gap-2 max-h-[480px] overflow-y-auto p-1">
        {state.teams.map((team: Team) => {
          const isActiveTurn = team.id === activeTeamId
          const aliveMembers = team.members.filter((m) => m.status !== MemberStatus.Eliminated)
          const isQualified = team.status === TeamStatus.Qualified
          const isEliminated = team.status === TeamStatus.Eliminated || aliveMembers.length === 0

          let cardBorder = 'border-slate-200 bg-white hover:border-slate-300'
          if (isActiveTurn) {
            cardBorder = 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-400'
          } else if (isQualified) {
            cardBorder = 'border-emerald-500 bg-emerald-50/40'
          } else if (isEliminated) {
            cardBorder = 'border-slate-200 bg-slate-100/60 opacity-60'
          }

          return (
            <div
              key={team.id}
              className={`p-3 px-4 rounded-xl border text-xs flex flex-wrap md:flex-nowrap items-center justify-between gap-3 transition-all shadow-2xs ${cardBorder}`}
            >
              {/* Left Column: Team Identifier, Active/Status Badge, and Survivor Count */}
              <div className="flex items-center gap-3 min-w-[240px] flex-shrink-0">
                <span className="font-extrabold text-sm text-slate-800" title={team.name}>
                  {team.name}
                </span>

                {isActiveTurn && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-indigo-600 text-white tracking-wide shadow-2xs">
                    Active
                  </span>
                )}
                {isQualified && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-emerald-600 text-white tracking-wide shadow-2xs">
                    Qualified
                  </span>
                )}
                {isEliminated && !isQualified && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-red-600 text-white tracking-wide">
                    Out
                  </span>
                )}

                <span className="text-xs text-slate-500 font-medium">
                  Survivors: <strong className="text-slate-800 font-bold">{aliveMembers.length} / {team.members.length}</strong>
                </span>
              </div>

              {/* Right Column: Member status badges in a single row */}
              <div className="flex flex-wrap items-center gap-2">
                {team.members.map((m) => {
                  let badge = 'bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200'
                  let icon = '●'
                  if (m.status === MemberStatus.Eliminated) {
                    badge = 'bg-red-100 text-red-600 border-red-200 line-through hover:bg-red-200'
                    icon = '✕'
                  } else if (m.status === MemberStatus.Protected) {
                    badge = 'bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-200'
                    icon = '🛡'
                  }

                  const cleanName = getMemberDisplayName(m.name, team.name)

                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={`${m.name} (${m.status}) — Click to change status`}
                      title={`${m.name} (${m.status}) — Click to change status`}
                      onClick={() => setTargetMemberInfo({ member: m, team })}
                      disabled={disabled}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs ${badge}`}
                    >
                      <span className="text-[10px]">{icon}</span>
                      <span className="whitespace-nowrap">{cleanName}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {/* ─── Modal 1: Confirmation for Clicked Member ─── */}
      {targetMemberInfo && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="text-base font-bold text-slate-900">
                Manual Member Status Override
              </h4>
              <button
                type="button"
                onClick={() => setTargetMemberInfo(null)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Member:</span>
                <span className="font-bold text-slate-900">{targetMemberInfo.member.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Team:</span>
                <span className="font-semibold text-slate-800">{targetMemberInfo.team.name}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Current Status:</span>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
                    targetMemberInfo.member.status === MemberStatus.Eliminated
                      ? 'bg-red-100 text-red-700'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {targetMemberInfo.member.status === MemberStatus.Eliminated ? 'Eliminated' : 'Alive'}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600">
              {targetMemberInfo.member.status === MemberStatus.Eliminated
                ? 'Restoring this member to Alive will increase team survivors and restore team eligibility if the team was previously eliminated.'
                : 'Marking this member as Eliminated will decrease team survivors and eliminate the team if all members are out.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTargetMemberInfo(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
              >
                Cancel
              </button>

              {targetMemberInfo.member.status === MemberStatus.Eliminated ? (
                <button
                  type="button"
                  onClick={() =>
                    handleApplyStatusChange(
                      targetMemberInfo.member,
                      targetMemberInfo.team,
                      'revive',
                    )
                  }
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors"
                >
                  Confirm Restore to Alive
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    handleApplyStatusChange(
                      targetMemberInfo.member,
                      targetMemberInfo.team,
                      'eliminate',
                    )
                  }
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors"
                >
                  Confirm Mark as Eliminated
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal 2: Dropdown Selector for Any Team / Member ─── */}
      {isDropdownModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="text-base font-bold text-slate-900">
                Select Member to Change Status
              </h4>
              <button
                type="button"
                onClick={() => setIsDropdownModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Select Team:
                </label>
                <select
                  value={selectedTeamId}
                  onChange={(e) => {
                    setSelectedTeamId(e.target.value)
                    const t = state.teams.find((team) => team.id === e.target.value)
                    if (t && t.members[0]) {
                      setSelectedMemberId(t.members[0].id)
                    }
                  }}
                  className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  {state.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.members.filter((m) => m.status !== MemberStatus.Eliminated).length}/{t.members.length} alive)
                    </option>
                  ))}
                </select>
              </div>

              {activeSelectedTeam && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    2. Select Member:
                  </label>
                  <select
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                    className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white text-slate-800"
                  >
                    {activeSelectedTeam.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {getMemberDisplayName(m.name, activeSelectedTeam.name)} — [{m.status === MemberStatus.Eliminated ? 'Eliminated' : 'Alive'}]
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeSelectedMember && activeSelectedTeam && (
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                  <div>
                    Member: <strong className="text-slate-900">{activeSelectedMember.name}</strong>
                  </div>
                  <div>
                    Team: <strong className="text-slate-900">{activeSelectedTeam.name}</strong>
                  </div>
                  <div>
                    Current Status:{' '}
                    <span
                      className={`font-bold ${
                        activeSelectedMember.status === MemberStatus.Eliminated
                          ? 'text-red-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {activeSelectedMember.status === MemberStatus.Eliminated ? 'Eliminated' : 'Alive'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setIsDropdownModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
              >
                Cancel
              </button>

              {activeSelectedMember && activeSelectedTeam && (
                <>
                  {activeSelectedMember.status === MemberStatus.Eliminated ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyStatusChange(
                          activeSelectedMember,
                          activeSelectedTeam,
                          'revive',
                        )
                      }
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors"
                    >
                      Confirm: Mark as Alive
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyStatusChange(
                          activeSelectedMember,
                          activeSelectedTeam,
                          'eliminate',
                        )
                      }
                      className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors"
                    >
                      Confirm: Mark as Eliminated
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
