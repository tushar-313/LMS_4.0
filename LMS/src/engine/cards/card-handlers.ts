/**
 * Card Effect Handlers & State Application
 *
 * Implements Stage 5 (Apply) and Stage 6 (Record) of the organiser-control policy
 * for physical power cards.
 *
 * Executes validated card effects immutably and appends structured audit events.
 * Does not simulate digital card inventories or reject based on inventory records.
 */

import {
  CardType,
  EffectStatus,
  GameEventType,
  MemberStatus,
  TeamStatus,
  TurnPhase,
} from '../types'
import type {
  ActiveEffect,
  CardInstance,
  GameEvent,
  GameState,
  Timestamp,
} from '../types'
import { createEffectId, createEventId, now } from '../id-factory'
import { CARD_DEFINITIONS } from './card-definitions'
import type { CardPlayProposal } from './card-workflow'
import { validateCardProposal, hasActiveIronWall } from './card-workflow'
import { eliminateMember, reviveMember } from '../elimination'
import { addTimerModifier, stopTimer } from '../timer-engine'

export interface CardExecutionSuccess {
  readonly success: true
  readonly state: GameState
  readonly events: readonly GameEvent[]
  readonly card: CardInstance
}

export interface CardExecutionFailure {
  readonly success: false
  readonly state: GameState
  readonly errors: readonly string[]
}

export type CardExecutionResult = CardExecutionSuccess | CardExecutionFailure

/**
 * Stage 5 & 6: Applies a confirmed physical card play proposal to the game state.
 * Validates first. If validation fails, returns state unchanged with errors.
 */
export function applyConfirmedCardPlay(
  state: GameState,
  proposal: CardPlayProposal,
  timestamp: Timestamp = now(),
  nowMs: number = Date.parse(timestamp) || Date.now(),
): CardExecutionResult {
  const validation = validateCardProposal(state, proposal)
  if (!validation.valid) {
    return {
      success: false,
      state,
      errors: validation.errors,
    }
  }

  const turn = state.currentTurn!
  const turnNumber = turn.turnNumber
  const def = CARD_DEFINITIONS[proposal.cardType]
  const sourceTeam = state.teams.find((t) => t.id === proposal.sourceTeamId)!
  const targetTeam = proposal.targetTeamId
    ? state.teams.find((t) => t.id === proposal.targetTeamId)
    : undefined

  const events: GameEvent[] = []

  // Create card execution record
  const cardInstance: CardInstance = {
    id: proposal.cardInstanceId ?? ((`card-played-${def.type}-${turnNumber}-${createEventId()}`) as any),
    cardType: proposal.cardType,
    tier: def.tier,
    ownerTeamId: sourceTeam.id,
    originalOwnerTeamId: sourceTeam.id,
    consumed: true,
    consumedAt: timestamp,
    consumedAtTurn: turnNumber,
  }

  // Base state after card played (records card in game state audit log)
  let nextState: GameState = {
    ...state,
    cards: [...state.cards.filter((c) => c.id !== cardInstance.id), cardInstance],
    currentTurn:
      turn.activeTeamId === sourceTeam.id
        ? {
            ...turn,
            cardUsedThisTurn: true,
            cardPlayedThisTurn: cardInstance.id,
          }
        : turn,
  }

  // Emit standard CardPlayed event
  const cardPlayedEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber,
    type: GameEventType.CardPlayed,
    payload: {
      cardInstanceId: cardInstance.id,
      cardType: proposal.cardType,
      cardName: def.name,
      tier: def.tier,
      sourceTeamId: sourceTeam.id,
      sourceTeamName: sourceTeam.name,
      targetTeamId: targetTeam?.id,
      targetTeamName: targetTeam?.name,
      selectedMemberId: proposal.selectedMemberId,
      secondaryMemberId: proposal.secondaryMemberId,
      choice: proposal.choice,
    },
    description: `Team "${sourceTeam.name}" played physical power card "${def.name}" (${def.tier.toUpperCase()}).`,
  }
  events.push(cardPlayedEvent)

  // Apply Card-Specific Logic
  switch (proposal.cardType) {
    // ─── GREEN CARDS ──────────────────────────────────────────────────────────

    case CardType.PassItOn: {
      // Find next alive team in circular order that is not immune via Iron Wall
      const activeAliveTeams = nextState.teams.filter(
        (t) => t.status === TeamStatus.Active && t.members.some((m) => m.status !== MemberStatus.Eliminated),
      )
      const currentIdx = activeAliveTeams.findIndex((t) => t.id === sourceTeam.id)
      let nextAliveTeam = null
      for (let i = 1; i < activeAliveTeams.length; i++) {
        const candidate = activeAliveTeams[(currentIdx + i) % activeAliveTeams.length]!
        if (!hasActiveIronWall(nextState, candidate.id)) {
          nextAliveTeam = candidate
          break
        }
      }
      if (!nextAliveTeam) {
        nextAliveTeam =
          activeAliveTeams[(currentIdx + 1) % activeAliveTeams.length] ?? activeAliveTeams[0]!
      }

      const passEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.PassItOn,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: nextAliveTeam.id,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.Pending,
        data: {
          kind: 'pass_it_on',
          passedQuestionId: turn.currentQuestionId,
          receivingTeamId: nextAliveTeam.id,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, passEffect],
        currentTurn: {
          ...nextState.currentTurn!,
          phase: TurnPhase.TurnComplete,
          timer: stopTimer(nextState.currentTurn!.timer),
        },
      }

      events.push({
        id: createEventId(),
        timestamp,
        turnNumber,
        type: GameEventType.CardEffectResolved,
        payload: {
          cardType: proposal.cardType,
          passedQuestionId: turn.currentQuestionId,
          receivingTeamId: nextAliveTeam.id,
          receivingTeamName: nextAliveTeam.name,
        },
        description: `Question passed to "${nextAliveTeam.name}". Team "${sourceTeam.name}" safe without penalty.`,
      })
      break
    }

    case CardType.ExtraTime: {
      const timerMod = {
        source: CardType.ExtraTime,
        description: 'Extra Time (+60s)',
        deltaMs: 60_000,
      }
      const updatedTimer = addTimerModifier(nextState.currentTurn!.timer, timerMod, nowMs)

      nextState = {
        ...nextState,
        currentTurn: {
          ...nextState.currentTurn!,
          timer: updatedTimer,
        },
      }

      events.push({
        id: createEventId(),
        timestamp,
        turnNumber,
        type: GameEventType.TimerModified,
        payload: {
          modifier: timerMod,
          newRemainingMs: updatedTimer.remainingMs,
          newTotalDurationMs: updatedTimer.totalDurationMs,
        },
        description: `Added 60 seconds to timer for team "${sourceTeam.name}".`,
      })
      break
    }

    case CardType.Shield: {
      const shieldEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.Shield,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: turnNumber,
        status: EffectStatus.InProgress,
        data: { kind: 'generic' },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, shieldEffect],
      }
      break
    }

    case CardType.SkipOne: {
      nextState = {
        ...nextState,
        currentTurn: {
          ...nextState.currentTurn!,
          phase: TurnPhase.TurnComplete,
          timer: stopTimer(nextState.currentTurn!.timer),
        },
      }

      events.push({
        id: createEventId(),
        timestamp,
        turnNumber,
        type: GameEventType.QuestionSkipped,
        payload: {
          teamId: sourceTeam.id,
          questionId: turn.currentQuestionId,
          reason: 'Skip One power card',
        },
        description: `Team "${sourceTeam.name}" skipped the question using Skip One. No penalty.`,
      })
      break
    }

    case CardType.ProtectOne: {
      const memberId = proposal.selectedMemberId!
      const updatedTeams = nextState.teams.map((t) => {
        if (t.id === sourceTeam.id) {
          return {
            ...t,
            members: t.members.map((m) =>
              m.id === memberId ? { ...m, status: MemberStatus.Protected } : m,
            ),
          }
        }
        return t
      })

      const protectEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.ProtectOne,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.InProgress,
        data: {
          kind: 'protect_one',
          protectedMemberId: memberId,
        },
      }

      nextState = {
        ...nextState,
        teams: updatedTeams,
        activeEffects: [...nextState.activeEffects, protectEffect],
      }

      const member = sourceTeam.members.find((m) => m.id === memberId)!
      events.push({
        id: createEventId(),
        timestamp,
        turnNumber,
        type: GameEventType.MemberProtected,
        payload: {
          memberId,
          memberName: member.name,
          teamId: sourceTeam.id,
        },
        description: `Member "${member.name}" of "${sourceTeam.name}" is protected from elimination.`,
      })
      break
    }

    case CardType.Consultancy: {
      const consultancyEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.Consultancy,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: turnNumber,
        status: EffectStatus.InProgress,
        data: { kind: 'generic' },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, consultancyEffect],
      }
      break
    }

    case CardType.Sacrifice: {
      const memberId = proposal.selectedMemberId!
      const elimRes = eliminateMember(
        nextState,
        memberId,
        'Sacrificed by team choice via Sacrifice power card',
        timestamp,
      )
      if (elimRes.success) {
        nextState = {
          ...elimRes.state,
          currentTurn: {
            ...elimRes.state.currentTurn!,
            phase: TurnPhase.EliminationPending,
          },
        }
        for (const ev of elimRes.events) {
          events.push(ev)
        }
      }
      break
    }

    case CardType.DoubleShot: {
      const doubleShotEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.DoubleShot,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: turnNumber,
        status: EffectStatus.InProgress,
        data: {
          kind: 'double_shot',
          results: [null, null],
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, doubleShotEffect],
      }
      break
    }

    // ─── BLUE CARDS ───────────────────────────────────────────────────────────

    case CardType.SecondChance: {
      const secondChanceEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.SecondChance,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: turnNumber,
        status: EffectStatus.InProgress,
        data: { kind: 'generic' },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, secondChanceEffect],
        currentTurn: {
          ...nextState.currentTurn!,
          phase: TurnPhase.PreQuestion,
          currentQuestionId: null,
          answerJudgment: null,
          submittedAnswer: null,
        },
      }
      break
    }

    case CardType.ReviveLight: {
      const memberId = proposal.selectedMemberId!
      const revRes = reviveMember(
        nextState,
        memberId,
        'Revived via Revive Light power card',
        timestamp,
      )
      if (revRes.success) {
        nextState = revRes.state
        for (const ev of revRes.events) {
          events.push(ev)
        }
      }
      break
    }

    case CardType.TradeTheDead: {
      const aliveMemberId = proposal.selectedMemberId!
      const deadMemberId = proposal.secondaryMemberId!

      // 1. Eliminate the alive member
      const elimRes = eliminateMember(
        nextState,
        aliveMemberId,
        'Sacrificed in Trade the Dead exchange',
        timestamp,
      )
      if (elimRes.success) {
        for (const ev of elimRes.events) events.push(ev)
        // 2. Revive the dead member
        const revRes = reviveMember(
          elimRes.state,
          deadMemberId,
          'Restored in Trade the Dead exchange',
          timestamp,
        )
        if (revRes.success) {
          nextState = revRes.state
          for (const ev of revRes.events) events.push(ev)
        }
      }
      break
    }

    case CardType.Joker: {
      const target = targetTeam!
      events.push({
        id: createEventId(),
        timestamp,
        turnNumber,
        type: GameEventType.CardTraded,
        payload: {
          sourceTeamId: sourceTeam.id,
          sourceTeamName: sourceTeam.name,
          targetTeamId: target.id,
          targetTeamName: target.name,
          note: 'Physical card trade: Tier 1 Green card swapped for Tier 3 Red card under organiser supervision.',
        },
        description: `Joker card played: Team "${sourceTeam.name}" physically swapped Green card for "${target.name}"'s Red card.`,
      })
      break
    }

    case CardType.StealTime: {
      const stealEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.StealTime,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: targetTeam!.id,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.Pending,
        data: {
          kind: 'steal_time',
          targetReduced: false,
          sourceBonus: false,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, stealEffect],
      }
      break
    }

    case CardType.DoubleOrNothing: {
      const memberId = proposal.selectedMemberId!
      nextState = {
        ...nextState,
        currentTurn: {
          ...nextState.currentTurn!,
          constraints: {
            ...nextState.currentTurn!.constraints,
            answerAlone: true,
            soloMemberId: memberId,
          },
        },
      }
      break
    }

    case CardType.Momentum: {
      const momentumEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.Momentum,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.InProgress,
        data: {
          kind: 'momentum',
          correctStreak: 1,
          requiredStreak: 3,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, momentumEffect],
      }
      break
    }

    case CardType.Spy: {
      const target = targetTeam!
      events.push({
        id: createEventId(),
        timestamp,
        turnNumber,
        type: GameEventType.CardEffectResolved,
        payload: {
          cardType: proposal.cardType,
          targetTeamId: target.id,
          targetTeamName: target.name,
          note: 'Organiser privately inspects and reveals rival team physical unused cards.',
        },
        description: `Spy played by "${sourceTeam.name}": organiser privately reveals "${target.name}"'s physical hand.`,
      })
      break
    }

    // ─── RED CARDS ────────────────────────────────────────────────────────────

    case CardType.Interception: {
      const interceptEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.Interception,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: turnNumber,
        status: EffectStatus.InProgress,
        data: {
          kind: 'generic',
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, interceptEffect],
      }
      break
    }

    case CardType.TimeBomb: {
      const timeBombEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.TimeBomb,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: targetTeam!.id,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.Pending,
        data: {
          kind: 'time_bomb',
          applied: false,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, timeBombEffect],
      }
      break
    }

    case CardType.KnockKnock: {
      const knockEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.KnockKnock,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: targetTeam!.id,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.Pending,
        data: {
          kind: 'generic',
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, knockEffect],
      }
      break
    }

    case CardType.Blackout: {
      const blackoutEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.Blackout,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: targetTeam!.id,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.Pending,
        data: {
          kind: 'blackout',
          applied: false,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, blackoutEffect],
      }
      break
    }

    case CardType.IronWall: {
      const ironWallEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.IronWall,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: null,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.InProgress,
        data: {
          kind: 'iron_wall',
          roundsRemaining: 2,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, ironWallEffect],
      }
      break
    }

    case CardType.TrickDemm: {
      const trickEffect: ActiveEffect = {
        id: createEffectId(),
        cardType: CardType.TrickDemm,
        cardInstanceId: cardInstance.id,
        sourceTeamId: sourceTeam.id,
        targetTeamId: targetTeam!.id,
        createdAtTurn: turnNumber,
        expiresAtTurn: null,
        status: EffectStatus.Pending,
        data: {
          kind: 'trick_demm',
          targetHarder: true,
          sourceEasier: true,
        },
      }

      nextState = {
        ...nextState,
        activeEffects: [...nextState.activeEffects, trickEffect],
      }
      break
    }
  }

  // Append generated events to audit history
  nextState = {
    ...nextState,
    eventHistory: [...nextState.eventHistory, ...events],
  }

  return {
    success: true,
    state: nextState,
    events,
    card: cardInstance,
  }
}

/**
 * Stage 4 Rejection: Handles explicit organiser rejection of a proposed card play.
 * Emits an audit event, leaving gameplay state untouched.
 */
export function rejectCardPlay(
  state: GameState,
  proposal: CardPlayProposal,
  reason: string,
  timestamp: Timestamp = now(),
): { state: GameState; event: GameEvent } {
  const def = CARD_DEFINITIONS[proposal.cardType]
  const sourceTeam = state.teams.find((t) => t.id === proposal.sourceTeamId)

  const rejectEvent: GameEvent = {
    id: createEventId(),
    timestamp,
    turnNumber: state.currentTurn?.turnNumber ?? 0,
    type: GameEventType.CardEffectCancelled,
    payload: {
      cardType: proposal.cardType,
      sourceTeamId: proposal.sourceTeamId,
      reason,
    },
    description: `Organiser rejected card play "${def?.name ?? proposal.cardType}" for "${sourceTeam?.name ?? proposal.sourceTeamId}": ${reason}.`,
  }

  return {
    state: {
      ...state,
      eventHistory: [...state.eventHistory, rejectEvent],
    },
    event: rejectEvent,
  }
}
