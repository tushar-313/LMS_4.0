/**
 * Dashboard Component Types
 */

import type { CardType } from '../engine/types'

export interface OrganizerDashboardProps {
  initialDbName?: string
}

export interface CardSelectionState {
  cardType: CardType | null
  sourceTeamId: string
  targetTeamId: string
  selectedMemberId: string
  choice: string
}
