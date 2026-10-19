/**
 * ID Factory Utilities
 *
 * Generates branded IDs for type-safe identification throughout the game engine.
 * Uses crypto.randomUUID() for globally unique IDs.
 *
 * In test environments, these can be replaced with deterministic factories
 * by passing explicit IDs to the creation functions.
 */

import type {
  CardInstanceId,
  EffectId,
  EventId,
  MemberId,
  QuestionId,
  TeamId,
} from './types'

function uuid(): string {
  return crypto.randomUUID()
}

export function createTeamId(explicit?: string): TeamId {
  return (explicit ?? `team-${uuid()}`) as TeamId
}

export function createMemberId(explicit?: string): MemberId {
  return (explicit ?? `member-${uuid()}`) as MemberId
}

export function createQuestionId(explicit?: string): QuestionId {
  return (explicit ?? `q-${uuid()}`) as QuestionId
}

export function createCardInstanceId(explicit?: string): CardInstanceId {
  return (explicit ?? `card-${uuid()}`) as CardInstanceId
}

export function createEventId(explicit?: string): EventId {
  return (explicit ?? `event-${uuid()}`) as EventId
}

export function createEffectId(explicit?: string): EffectId {
  return (explicit ?? `effect-${uuid()}`) as EffectId
}

/**
 * Create a deterministic ID for testing purposes.
 * Prefix ensures IDs are visually distinguishable in test output.
 */
export function createTestId<T extends string>(
  prefix: string,
  index: number,
): T {
  return `${prefix}-test-${String(index).padStart(3, '0')}` as T
}

/**
 * Current timestamp as ISO 8601 string.
 */
export function now(): string {
  return new Date().toISOString()
}
