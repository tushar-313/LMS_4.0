/**
 * Event History & Action Audit Log
 *
 * Displays the append-only game event audit trail.
 */

import React from 'react'
import type { GameEvent } from '../engine/types'

interface EventHistoryLogProps {
  events: readonly GameEvent[]
}

export const EventHistoryLog: React.FC<EventHistoryLogProps> = ({ events }) => {
  const recentEvents = [...events].reverse().slice(0, 30)

  return (
    <div className="p-6 bg-white border border-slate-200 rounded-lg shadow-sm">
      <div className="pb-3 mb-3 border-b border-slate-100 flex items-center justify-between">
        <h3 className="text-base font-bold text-slate-900">
          Organizer Action Log (Audit Trail)
        </h3>
        <span className="text-xs text-slate-400 font-mono">
          Total Events: {events.length}
        </span>
      </div>

      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
        {recentEvents.length === 0 ? (
          <p className="text-xs text-slate-400 italic">No events recorded yet.</p>
        ) : (
          recentEvents.map((evt) => (
            <div
              key={evt.id}
              className="p-2 rounded bg-slate-50 border border-slate-100 text-xs flex items-start justify-between gap-3"
            >
              <div className="flex-grow">
                <span className="font-semibold text-slate-800">
                  {evt.description}
                </span>
              </div>
              <div className="flex-shrink-0 text-[10px] text-slate-400 font-mono text-right">
                <span>Turn {evt.turnNumber}</span>
                <span className="mx-1">•</span>
                <span>{new Date(evt.timestamp).toLocaleTimeString()}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
