/**
 * Power Cards Workflow & Validation Engine
 *
 * Implements the organiser-controlled card approval lifecycle for physical cards:
 * 1. Propose: Organiser selects announced card type, team, and parameters.
 * 2. Validate: Checks phase, active turn, timing window, turn restrictions, targets, and members.
 * 3. Preview: Provides human-readable effect description, target, and consequences (non-mutating).
 * 4. Confirm or Reject: Explicit organiser decision gate.
 * 5. Apply: Executes the validated effect immutably in the engine.
 * 6. Record: Generates detailed audit events in event history.
 *
 * PHYSICAL CARD ARCHITECTURE:
 * Teams hold physical cards outside the application. The system does not maintain
 * or simulate private team card inventories. The organiser is responsible for
 * confirming that the team physically holds and is entitled to use the card.
 */

import {
  ActivationWindow,
  CardTier,
  CardType,
  GameEventType,
  GamePhase,
  MemberStatus,
  TeamStatus,
  TurnPhase,
} from '../types'
import type {
  CardDefinition,
  CardInstanceId,
  GameState,
  MemberId,
  TeamId,
} from '../types'
import { CARD_DEFINITIONS } from './card-definitions'
import { isMemberAlive } from '../elimination'

export interface CardPlayProposal {
  readonly cardType: CardType
  readonly sourceTeamId: TeamId
  readonly targetTeamId?: TeamId
  readonly selectedMemberId?: MemberId
  readonly secondaryMemberId?: MemberId // for TradeTheDead: eliminated member
  readonly choice?: string // e.g., 'revive' | 'shield' for Interception
  readonly cardInstanceId?: CardInstanceId
}

export interface CardPlayPreview {
  readonly valid: boolean
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
  readonly cardType?: CardType
  readonly cardName?: string
  readonly tier?: CardTier
  readonly description?: string
  readonly timingRule?: string
  readonly sourceTeamName?: string
  readonly targetTeamName?: string
  readonly selectedMemberName?: string
  readonly secondaryMemberName?: string
  readonly summaryOfEffect?: string
  readonly consequences?: readonly string[]
}

/**
 * Determines current applicable activation window from game and turn state.
 */
export function getCurrentActivationWindow(state: GameState): ActivationWindow | null {
  if (state.phase !== GamePhase.Round1 || !state.currentTurn) {
    return null
  }

  const turn = state.currentTurn
  switch (turn.phase) {
    case TurnPhase.PreQuestion:
      return ActivationWindow.BeforeQuestion
    case TurnPhase.QuestionActive:
      return ActivationWindow.DuringQuestion
    case TurnPhase.AnswerWrong:
    case TurnPhase.TimerExpired:
    case TurnPhase.EliminationPending:
      return ActivationWindow.AfterWrongAnswer
    case TurnPhase.AnswerCorrect:
      return ActivationWindow.AfterCorrectAnswer
    default:
      return null
  }
}

/**
 * Checks if a team currently has an active Iron Wall effect.
 */
export function hasActiveIronWall(state: GameState, teamId: TeamId): boolean {
  return state.activeEffects.some(
    (eff) =>
      eff.cardType === CardType.IronWall &&
      eff.sourceTeamId === teamId &&
      eff.status === 'in_progress' &&
      (eff.data as { roundsRemaining?: number }).roundsRemaining! > 0,
  )
}

/**
 * Validates a card proposal against all official rules and invariants.
 * Does NOT reject for lack of digital inventory records (physical cards are held by teams).
 */
export function validateCardProposal(
  state: GameState,
  proposal: CardPlayProposal,
): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []

  // 1. Definition check
  const def: CardDefinition | undefined = CARD_DEFINITIONS[proposal.cardType]
  if (!def) {
    errors.push(`Unknown card type "${proposal.cardType}".`)
    return { valid: false, errors, warnings }
  }

  // 2. Phase Check: Power cards only allowed in Round 1
  if (state.phase !== GamePhase.Round1) {
    errors.push(
      `Power cards can only be played in Round 1 (current phase: "${state.phase}").`,
    )
    return { valid: false, errors, warnings }
  }

  // 3. Active turn check
  if (!state.currentTurn) {
    errors.push('No turn is currently active.')
    return { valid: false, errors, warnings }
  }

  // 4. Source Team Existence & Status
  const sourceTeam = state.teams.find((t) => t.id === proposal.sourceTeamId)
  if (!sourceTeam) {
    errors.push(`Source team with ID "${proposal.sourceTeamId}" does not exist.`)
    return { valid: false, errors, warnings }
  }
  if (sourceTeam.status === TeamStatus.Eliminated) {
    errors.push(`Eliminated team "${sourceTeam.name}" cannot play power cards.`)
    return { valid: false, errors, warnings }
  }
  if (sourceTeam.status === TeamStatus.Qualified) {
    errors.push(`Qualified team "${sourceTeam.name}" cannot play power cards.`)
    return { valid: false, errors, warnings }
  }

  // 5. One card per team per question rule
  const turn = state.currentTurn
  const teamAlreadyPlayedCardThisTurn =
    (turn.activeTeamId === proposal.sourceTeamId && turn.cardUsedThisTurn) ||
    state.eventHistory.some(
      (e) =>
        e.type === GameEventType.CardPlayed &&
        e.turnNumber === turn.turnNumber &&
        e.payload['sourceTeamId'] === proposal.sourceTeamId,
    )

  if (teamAlreadyPlayedCardThisTurn) {
    errors.push(
      `Team "${sourceTeam.name}" has already played a power card on this question. Rulebook prohibits stacking cards on the same question.`,
    )
  }

  // 6. Timing Window Validation
  const currentWindow = getCurrentActivationWindow(state)
  const isReactive = proposal.cardType === CardType.Interception
  const isAnyTime = def.activationWindows.includes(ActivationWindow.AnyTimeDuringTurn)

  let windowAllowed = false
  if (isReactive) {
    // Interception: played when a rival team answers wrong
    if (
      turn.activeTeamId !== proposal.sourceTeamId &&
      (turn.phase === TurnPhase.AnswerWrong ||
        (turn.phase === TurnPhase.TimerExpired && turn.answerJudgment === false))
    ) {
      windowAllowed = true
    } else {
      errors.push(
        `Interception can only be played reactively right after a rival team answers incorrectly.`,
      )
    }
  } else if (currentWindow && def.activationWindows.includes(currentWindow)) {
    windowAllowed = true
  } else if (isAnyTime && turn.activeTeamId === proposal.sourceTeamId) {
    windowAllowed = true
  }

  if (!isReactive && !windowAllowed) {
    errors.push(
      `Card "${def.name}" cannot be played in the current window (turn phase: "${turn.phase}"). ${def.timingRule}`,
    )
  }

  // 7. Target Team Validation
  if (def.requiresTarget) {
    if (!proposal.targetTeamId) {
      errors.push(`Card "${def.name}" requires selecting a target rival team.`)
    } else {
      const targetTeam = state.teams.find((t) => t.id === proposal.targetTeamId)
      if (!targetTeam) {
        errors.push(`Target team "${proposal.targetTeamId}" does not exist.`)
      } else {
        if (targetTeam.id === proposal.sourceTeamId) {
          errors.push(`Card "${def.name}" cannot target your own team.`)
        }
        if (targetTeam.status === TeamStatus.Eliminated) {
          errors.push(`Target team "${targetTeam.name}" is already eliminated.`)
        }
        if (targetTeam.status === TeamStatus.Qualified) {
          errors.push(`Target team "${targetTeam.name}" has already qualified and cannot be targeted.`)
        }
        // Iron Wall Immunity Check
        if (hasActiveIronWall(state, targetTeam.id)) {
          errors.push(
            `Target team "${targetTeam.name}" is immune to rival power card effects due to active Iron Wall.`,
          )
        }
      }
    }
  }

  // 8. Member Selection Validation
  if (def.requiresMemberSelection) {
    if (!proposal.selectedMemberId) {
      errors.push(`Card "${def.name}" requires selecting a team member.`)
    } else {
      const member = sourceTeam.members.find((m) => m.id === proposal.selectedMemberId)
      if (!member) {
        errors.push(
          `Selected member "${proposal.selectedMemberId}" does not belong to team "${sourceTeam.name}".`,
        )
      } else {
        // Specific card member status requirements
        if (proposal.cardType === CardType.ReviveLight) {
          if (member.status !== MemberStatus.Eliminated) {
            errors.push(
              `Revive Light can only target an eliminated member (member "${member.name}" is currently ${member.status}).`,
            )
          }
        } else if (proposal.cardType === CardType.ProtectOne) {
          if (!isMemberAlive(member)) {
            errors.push(
              `Protect One can only target an active member (member "${member.name}" is eliminated).`,
            )
          }
          if (member.status === MemberStatus.Protected) {
            errors.push(`Member "${member.name}" is already protected.`)
          }
        } else if (proposal.cardType === CardType.Sacrifice) {
          if (!isMemberAlive(member)) {
            errors.push(
              `Sacrifice can only select a living member to eliminate (member "${member.name}" is already eliminated).`,
            )
          }
        } else if (proposal.cardType === CardType.DoubleOrNothing) {
          if (!isMemberAlive(member)) {
            errors.push(
              `Double or Nothing can only select an active member (member "${member.name}" is eliminated).`,
            )
          }
        }
      }
    }
  }

  // 9. Card-Specific Constraints
  switch (proposal.cardType) {
    case CardType.PassItOn: {
      const activeAliveTeams = state.teams.filter(
        (t) =>
          t.id !== sourceTeam.id &&
          t.status === TeamStatus.Active &&
          t.members.some((m) => m.status !== MemberStatus.Eliminated),
      )
      const availableReceivers = activeAliveTeams.filter((t) => !hasActiveIronWall(state, t.id))
      if (activeAliveTeams.length > 0 && availableReceivers.length === 0) {
        errors.push(
          'Pass It On cannot be played: all eligible rival teams are immune due to active Iron Wall.',
        )
      }
      break
    }

    case CardType.TradeTheDead: {
      if (!proposal.secondaryMemberId) {
        errors.push(
          'Trade the Dead requires selecting both an alive member and an eliminated member to swap.',
        )
      } else {
        const aliveMember = sourceTeam.members.find((m) => m.id === proposal.selectedMemberId)
        const deadMember = sourceTeam.members.find((m) => m.id === proposal.secondaryMemberId)
        if (!aliveMember || !isMemberAlive(aliveMember)) {
          errors.push('Trade the Dead: Primary selected member must be currently alive.')
        }
        if (!deadMember || deadMember.status !== MemberStatus.Eliminated) {
          errors.push('Trade the Dead: Secondary selected member must be currently eliminated.')
        }
      }
      break
    }

    case CardType.Joker: {
      warnings.push(
        'Organiser confirmation: Verify that source team physically holds an unconsumed Tier 1 Green card and target team physically holds an unconsumed Tier 3 Red card. Teams physically exchange cards.',
      )
      break
    }

    case CardType.Interception: {
      const existingInterception = state.activeEffects.some(
        (eff) =>
          eff.cardType === CardType.Interception &&
          eff.createdAtTurn === turn.turnNumber &&
          eff.status === 'in_progress',
      )
      if (existingInterception) {
        errors.push(
          'Another team has already intercepted this question. Only one team may intercept per question.',
        )
      }
      if (proposal.choice && !['revive', 'shield'].includes(proposal.choice)) {
        errors.push('Interception choice must be either "revive" or "shield".')
      }
      break
    }

    case CardType.ExtraTime: {
      if (!turn.timer || turn.timer.status !== 'running') {
        warnings.push('Timer is not currently running for this question.')
      }
      break
    }

    case CardType.Momentum: {
      if (turn.phase !== TurnPhase.AnswerCorrect) {
        errors.push('Momentum can only be played immediately after a correct answer.')
      }
      break
    }
  }

  return { valid: errors.length === 0, errors, warnings }
}

/**
 * Builds a comprehensive human-readable preview of what will happen if this card is confirmed.
 */
export function buildCardPreview(
  state: GameState,
  proposal: CardPlayProposal,
  validation: { valid: boolean; errors: string[]; warnings: string[] },
): CardPlayPreview {
  const def = CARD_DEFINITIONS[proposal.cardType]
  const sourceTeam = state.teams.find((t) => t.id === proposal.sourceTeamId)
  const targetTeam = proposal.targetTeamId
    ? state.teams.find((t) => t.id === proposal.targetTeamId)
    : undefined
  const selectedMember = proposal.selectedMemberId
    ? sourceTeam?.members.find((m) => m.id === proposal.selectedMemberId)
    : undefined
  const secondaryMember = proposal.secondaryMemberId
    ? sourceTeam?.members.find((m) => m.id === proposal.secondaryMemberId)
    : undefined

  if (!def || !sourceTeam || !validation.valid) {
    return {
      valid: false,
      errors: validation.errors,
      warnings: validation.warnings,
      cardType: proposal.cardType,
      cardName: def?.name,
      tier: def?.tier,
      description: def?.description,
      timingRule: def?.timingRule,
      sourceTeamName: sourceTeam?.name,
      targetTeamName: targetTeam?.name,
      selectedMemberName: selectedMember?.name,
      secondaryMemberName: secondaryMember?.name,
    }
  }

  const consequences: string[] = [
    `Physical card "${def.name}" (${def.tier.toUpperCase()}) will be recorded as played for "${sourceTeam.name}".`,
    `Physical card must be surrendered to the organiser.`,
  ]

  let summaryOfEffect = def.description

  switch (proposal.cardType) {
    case CardType.PassItOn:
      summaryOfEffect = `Passes current question to next team in turn order.`
      consequences.push(
        `Team "${sourceTeam.name}" does not answer this question and avoids elimination.`,
        `The receiving team must answer both their own question and this passed question.`,
      )
      break

    case CardType.ExtraTime:
      summaryOfEffect = `Adds +60 seconds to current question timer.`
      consequences.push(`Timer deadline extended by 60,000ms.`)
      break

    case CardType.Shield:
      summaryOfEffect = `Shields team "${sourceTeam.name}" from elimination on this question.`
      consequences.push(
        `If "${sourceTeam.name}" answers incorrectly, no member will be eliminated.`,
      )
      break

    case CardType.SkipOne:
      summaryOfEffect = `Skips current question immediately.`
      consequences.push(
        `No one answers the question.`,
        `No member is eliminated. Turn completes cleanly.`,
      )
      break

    case CardType.ProtectOne:
      summaryOfEffect = `Protects member "${selectedMember?.name}" from elimination this round.`
      consequences.push(
        `Member "${selectedMember?.name}" is marked Protected for Round 1.`,
        `The wheel spin cannot eliminate this member.`,
      )
      break

    case CardType.Consultancy:
      summaryOfEffect = `Allows eliminated teammates to speak and assist with this question.`
      consequences.push(
        `Eliminated teammates may verbally consult with active players.`,
        `Teammates remain eliminated.`,
      )
      break

    case CardType.Sacrifice:
      summaryOfEffect = `Sacrifices "${selectedMember?.name}" instead of spinning the wheel.`
      consequences.push(
        `Wheel spin is bypassed.`,
        `Member "${selectedMember?.name}" will be eliminated immediately.`,
      )
      break

    case CardType.DoubleShot:
      summaryOfEffect = `Team will be asked two questions; at least one right avoids elimination.`
      consequences.push(
        `Active turn is configured for 2 sequential questions.`,
        `Getting either question right protects all team members from elimination.`,
      )
      break

    case CardType.SecondChance:
      summaryOfEffect = `Awards replacement question after wrong answer.`
      consequences.push(
        `Immediate elimination is postponed.`,
        `A replacement question will be assigned. Answering it right eliminates no one.`,
      )
      break

    case CardType.ReviveLight:
      summaryOfEffect = `Revives eliminated teammate "${selectedMember?.name}".`
      consequences.push(
        `Member "${selectedMember?.name}" status updated to Revived.`,
        `Team "${sourceTeam.name}" survivor count increases by 1.`,
      )
      break

    case CardType.TradeTheDead:
      summaryOfEffect = `Swaps alive "${selectedMember?.name}" for eliminated "${secondaryMember?.name}".`
      consequences.push(
        `Member "${selectedMember?.name}" becomes Eliminated.`,
        `Member "${secondaryMember?.name}" becomes Revived.`,
        `Net survivor count remains unchanged.`,
      )
      break

    case CardType.Joker:
      summaryOfEffect = `Physical card swap: Green card for Red card.`
      consequences.push(
        `"${sourceTeam.name}" physically exchanges their Green card with "${targetTeam?.name}"'s Red card.`,
        `Organiser physically confirms possession and oversees the trade.`,
      )
      break

    case CardType.StealTime:
      summaryOfEffect = `Rival "${targetTeam?.name}" gets 10s timer; "${sourceTeam.name}" gets +60s.`
      consequences.push(
        `Pending effect created: "${targetTeam?.name}" will have 10 seconds on their next question.`,
        `Pending effect created: "${sourceTeam.name}" will receive +60s on their next question.`,
      )
      break

    case CardType.DoubleOrNothing:
      summaryOfEffect = `Solo answer by "${selectedMember?.name}". Right = revive teammate. Wrong = lose member with no shield.`
      consequences.push(
        `Member "${selectedMember?.name}" must answer alone with no team discussion.`,
        `Correct answer allows reviving an eliminated teammate.`,
        `Wrong answer eliminates a member without Shield protection.`,
      )
      break

    case CardType.Momentum:
      summaryOfEffect = `Correct streak tracker initiated (requires 2 more consecutive correct).`
      consequences.push(
        `If next 2 questions are answered correctly in a row, a teammate is revived.`,
        `Any wrong answer cancels this effect.`,
      )
      break

    case CardType.Spy:
      summaryOfEffect = `Organiser privately reveals "${targetTeam?.name}"'s physical unused power cards.`
      consequences.push(
        `The organiser secretly inspects and shows "${targetTeam?.name}"'s physical hand to "${sourceTeam.name}".`,
      )
      break

    case CardType.Interception:
      summaryOfEffect = `Team "${sourceTeam.name}" intercepts rival's missed question.`
      consequences.push(
        `"${sourceTeam.name}" answers the missed question.`,
        `If right: ${proposal.choice === 'shield' ? 'shields team this round' : 'revives one teammate'}.`,
        `If wrong: no penalty.`,
      )
      break

    case CardType.TimeBomb:
      summaryOfEffect = `Halves timer on "${targetTeam?.name}"'s next question.`
      consequences.push(
        `Pending effect created: "${targetTeam?.name}"'s timer will be cut in half on their next turn.`,
      )
      break

    case CardType.KnockKnock:
      summaryOfEffect = `Host-approved technical challenge against "${targetTeam?.name}".`
      consequences.push(
        `"${targetTeam?.name}" must answer the challenge question.`,
        `If they miss, "${sourceTeam.name}" must answer it correctly to stay safe.`,
      )
      break

    case CardType.Blackout:
      summaryOfEffect = `Forces "${targetTeam?.name}" to answer next question alone without discussion.`
      consequences.push(
        `Pending constraint applied: "${targetTeam?.name}" must answer with no discussion.`,
      )
      break

    case CardType.IronWall:
      summaryOfEffect = `Grants "${sourceTeam.name}" immunity to rival power cards for 2 rounds.`
      consequences.push(
        `Rival teams cannot target "${sourceTeam.name}" with power cards for the next 2 full rotations.`,
        `Does not prevent normal eliminations from wrong answers.`,
      )
      break

    case CardType.TrickDemm:
      summaryOfEffect = `Gives harder question to "${targetTeam?.name}" and easier question to "${sourceTeam.name}".`
      consequences.push(
        `"${targetTeam?.name}"'s next question set to Hard difficulty.`,
        `"${sourceTeam.name}"'s next question set to Easy difficulty.`,
      )
      break
  }

  return {
    valid: true,
    errors: [],
    warnings: validation.warnings,
    cardType: proposal.cardType,
    cardName: def.name,
    tier: def.tier,
    description: def.description,
    timingRule: def.timingRule,
    sourceTeamName: sourceTeam.name,
    targetTeamName: targetTeam?.name,
    selectedMemberName: selectedMember?.name,
    secondaryMemberName: secondaryMember?.name,
    summaryOfEffect,
    consequences,
  }
}

/**
 * Stage 1, 2, 3: Pure function that evaluates a card proposal, runs validation,
 * and produces a full preview WITHOUT altering state.
 */
export function proposeCardPlay(
  state: GameState,
  proposal: CardPlayProposal,
): CardPlayPreview {
  const validation = validateCardProposal(state, proposal)
  return buildCardPreview(state, proposal, validation)
}
