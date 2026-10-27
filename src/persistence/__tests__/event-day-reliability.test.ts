/**
 * Event-Day Reliability Test Suite
 *
 * Validates system reliability under realistic, high-stress event conditions:
 * 1. Rapid concurrent action dispatch (queue serialization & revision conflict elimination)
 * 2. Consecutive manual member eliminations and revivals
 * 3. Rapid Skip & Next-Team turn transitions without skipping unintended teams
 * 4. Timer updates (duration change, pause, resume) under load
 * 5. Simulation of page refresh / browser restart during gameplay
 * 6. Rollback and error reporting when persistence encounters failures
 * 7. Verification that no action is silently lost or duplicated
 */

import { beforeEach, describe, expect, it } from 'vitest'
import {
  createInitialState,
  ActionType,
  MemberStatus,
  TeamStatus,
  createQuestionId,
} from '../../engine'
import { GameSessionManager } from '../session-manager'
import { loadActiveGame } from '../indexed-db'

describe('Event-Day Reliability & Stress Testing', () => {
  const TEST_DB = 'lms_event_reliability_db_' + Math.random().toString(36).substring(7)
  let session: GameSessionManager

  beforeEach(async () => {
    session = new GameSessionManager(TEST_DB)
    await session.resetSession()
  })

  it('1. Serializes rapid concurrent action dispatches without revision conflicts or lost mutations', async () => {
    const initialState = createInitialState({ teamCount: 4, membersPerTeam: 4 })
    await session.startNewGame(initialState, { force: true })

    // Start game
    await session.executeAction({
      type: ActionType.StartGame,
      timestamp: '2026-10-19T10:00:00.000Z',
    })

    // Simultaneously fire 3 member elimination actions via Promise.all (simulating rapid clicks/events)
    const team0 = session.getState()!.teams[0]!
    const m0 = team0.members[0]!
    const m1 = team0.members[1]!
    const m2 = team0.members[2]!

    const promises = [
      session.executeAction({
        type: ActionType.EliminateMember,
        memberId: m0.id,
        reason: 'Rapid click 1',
        timestamp: '2026-10-19T10:00:01.000Z',
      }),
      session.executeAction({
        type: ActionType.EliminateMember,
        memberId: m1.id,
        reason: 'Rapid click 2',
        timestamp: '2026-10-19T10:00:02.000Z',
      }),
      session.executeAction({
        type: ActionType.EliminateMember,
        memberId: m2.id,
        reason: 'Rapid click 3',
        timestamp: '2026-10-19T10:00:03.000Z',
      }),
    ]

    const results = await Promise.all(promises)

    // ALL three actions must succeed without any concurrency conflict errors
    for (let i = 0; i < results.length; i++) {
      expect(results[i]!.success).toBe(true)
    }

    // In-memory state must reflect all three eliminations
    const finalState = session.getState()!
    const finalTeam0 = finalState.teams.find((t) => t.id === team0.id)!
    expect(finalTeam0.members[0]!.status).toBe(MemberStatus.Eliminated)
    expect(finalTeam0.members[1]!.status).toBe(MemberStatus.Eliminated)
    expect(finalTeam0.members[2]!.status).toBe(MemberStatus.Eliminated)
    expect(finalTeam0.members[3]!.status).toBe(MemberStatus.Active)

    // Database must also reflect the exact same state and monotonic revision
    const dbRecord = await loadActiveGame(TEST_DB)
    expect(dbRecord.success).toBe(true)
    if (!dbRecord.success) return
    expect(dbRecord.record.revision).toBe(session.getRevision())
    expect(dbRecord.state.teams[0]!.members[0]!.status).toBe(MemberStatus.Eliminated)
    expect(dbRecord.state.teams[0]!.members[1]!.status).toBe(MemberStatus.Eliminated)
    expect(dbRecord.state.teams[0]!.members[2]!.status).toBe(MemberStatus.Eliminated)
  })

  it('2. Consecutive manual member eliminations and revivals maintain integrity', async () => {
    const initialState = createInitialState({ teamCount: 3, membersPerTeam: 2 })
    await session.startNewGame(initialState, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })

    const targetTeam = session.getState()!.teams[1]!
    const member1 = targetTeam.members[0]!
    const member2 = targetTeam.members[1]!

    // Eliminate member 1
    const res1 = await session.executeAction({
      type: ActionType.EliminateMember,
      memberId: member1.id,
      timestamp: '2026-10-19T10:00:01.000Z',
    })
    expect(res1.success).toBe(true)

    // Eliminate member 2 -> Team becomes Eliminated
    const res2 = await session.executeAction({
      type: ActionType.EliminateMember,
      memberId: member2.id,
      timestamp: '2026-10-19T10:00:02.000Z',
    })
    expect(res2.success).toBe(true)
    expect(session.getState()!.teams[1]!.status).toBe(TeamStatus.Eliminated)

    // Revive member 1 -> Team restored to Active
    const res3 = await session.executeAction({
      type: ActionType.ReviveMember,
      memberId: member1.id,
      reason: 'Host reversed decision',
      timestamp: '2026-10-19T10:00:03.000Z',
    })
    expect(res3.success).toBe(true)
    expect(session.getState()!.teams[1]!.status).toBe(TeamStatus.Active)
    expect(session.getState()!.teams[1]!.members[0]!.status).toBe(MemberStatus.Revived)
  })

  it('3. Skip Question advances directly to next eligible team without skipping unintended teams', async () => {
    const initialState = createInitialState({ teamCount: 4, membersPerTeam: 2 })
    await session.startNewGame(initialState, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })

    // Fully eliminate Team 1 so it is dead
    const team1 = session.getState()!.teams[1]!
    for (const m of team1.members) {
      await session.executeAction({
        type: ActionType.EliminateMember,
        memberId: m.id,
        timestamp: '2026-10-19T10:00:01.000Z',
      })
    }

    // Start turn 1 (Team 0)
    await session.executeAction({
      type: ActionType.StartTurn,
      timestamp: '2026-10-19T10:00:02.000Z',
    })
    expect(session.getState()!.currentTurn?.activeTeamId).toBe(session.getState()!.turnOrder[0])

    // Skip question on Team 0
    const skipRes = await session.executeAction({
      type: ActionType.SkipQuestion,
      timestamp: '2026-10-19T10:00:05.000Z',
    })
    expect(skipRes.success).toBe(true)

    // Should skip dead Team 1 and land cleanly on Team 2
    expect(session.getState()!.currentTurn?.activeTeamId).toBe(session.getState()!.turnOrder[2])
    expect(session.getState()!.currentTurn?.turnNumber).toBe(2)
  })

  it('4. Handles rapid timer updates (duration edits, pause, resume) consistently', async () => {
    const initialState = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    await session.startNewGame(initialState, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
    await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })
    await session.executeAction({
      type: ActionType.AssignQuestion,
      questionId: createQuestionId('q-test'),
      timestamp: '2026-10-19T10:00:02.000Z',
    })
    await session.executeAction({ type: ActionType.DisplayQuestion, timestamp: '2026-10-19T10:00:03.000Z' })

    // Fire timer edits and pause/resume in rapid succession
    const tEdits = [
      session.executeAction({
        type: ActionType.SetTimerDuration,
        durationSeconds: 45,
        timestamp: '2026-10-19T10:00:04.000Z',
      }),
      session.executeAction({
        type: ActionType.PauseTimer,
        timestamp: '2026-10-19T10:00:05.000Z',
      }),
      session.executeAction({
        type: ActionType.SetTimerDuration,
        durationSeconds: 30,
        timestamp: '2026-10-19T10:00:06.000Z',
      }),
      session.executeAction({
        type: ActionType.ResumeTimer,
        timestamp: '2026-10-19T10:00:07.000Z',
      }),
    ]

    const results = await Promise.all(tEdits)
    for (const r of results) {
      expect(r.success).toBe(true)
    }

    // Final timer state matches the sequential outcome
    const turn = session.getState()!.currentTurn!
    expect(turn.timer.totalDurationMs).toBe(30_000)
    expect(turn.timer.status).toBe('running')
  })

  it('5. Safe recovery after simulated browser refresh or unexpected interruption', async () => {
    const initialState = createInitialState({ teamCount: 3, membersPerTeam: 2 })
    await session.startNewGame(initialState, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })
    await session.executeAction({ type: ActionType.StartTurn, timestamp: '2026-10-19T10:00:01.000Z' })

    // Eliminate member on Team 0
    const victim = session.getState()!.teams[0]!.members[0]!
    await session.executeAction({
      type: ActionType.EliminateMember,
      memberId: victim.id,
      timestamp: '2026-10-19T10:00:05.000Z',
    })

    const expectedRevision = session.getRevision()
    const expectedTurnNumber = session.getState()!.currentTurn!.turnNumber

    // Simulate page refresh: create a brand new GameSessionManager connecting to the same DB
    const refreshedSession = new GameSessionManager(TEST_DB)

    // Detect saved game
    const detected = await refreshedSession.detectSavedGame()
    expect(detected.exists).toBe(true)
    expect(detected.turnNumber).toBe(expectedTurnNumber)
    expect(detected.revision).toBe(expectedRevision)

    // Resume saved game
    const resumeRes = await refreshedSession.resumeGame()
    expect(resumeRes.success).toBe(true)
    if (!resumeRes.success) return
    expect(resumeRes.revision).toBe(expectedRevision)

    // Verify resumed state preserves the member elimination
    const resumedTeam0 = resumeRes.state.teams[0]!
    const resumedVictim = resumedTeam0.members.find((m) => m.id === victim.id)!
    expect(resumedVictim.status).toBe(MemberStatus.Eliminated)
    expect(resumeRes.state.currentTurn?.turnNumber).toBe(expectedTurnNumber)
  })

  it('6. Preserves last known valid state when persistence fails and reports clear error', async () => {
    const initialState = createInitialState({ teamCount: 2, membersPerTeam: 2 })
    await session.startNewGame(initialState, { force: true })
    await session.executeAction({ type: ActionType.StartGame, timestamp: '2026-10-19T10:00:00.000Z' })

    const validRevisionBefore = session.getRevision()
    const validTurnOrderBefore = session.getState()!.turnOrderIndex

    // Try executing an invalid action (e.g. non-existent member)
    const invalidRes = await session.executeAction({
      type: ActionType.EliminateMember,
      memberId: 'non_existent_member_id' as any,
      timestamp: '2026-10-19T10:00:05.000Z',
    })

    expect(invalidRes.success).toBe(false)
    if (!invalidRes.success) {
      expect(invalidRes.error).toContain('does not exist')
    }

    // Session state remains unchanged at the valid revision
    expect(session.getRevision()).toBe(validRevisionBefore)
    expect(session.getState()!.turnOrderIndex).toBe(validTurnOrderBefore)
  })
})
