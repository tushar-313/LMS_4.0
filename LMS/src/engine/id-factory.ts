/**
 * ID Factory Utilities
 *
 * Generates branded IDs for type-safe identification throughout the game engine.
 * Uses crypto.randomUUID() for globally unique IDs.
 */

import type {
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

export function createEventId(explicit?: string): EventId {
  return (explicit ?? `event-${uuid()}`) as EventId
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
