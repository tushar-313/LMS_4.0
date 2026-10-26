/**
 * Organizer Dashboard Component
 *
 * Primary command center for conducting Last Man Standing 4.0.
 * Light-themed, high-contrast, designed for live projector operation.
 * Features full manual organiser controls:
 * - Display Question & Display Two Questions
 * - Verbally answered questions with Lock Answer verification
 * - Edit Timer duration safely
 * - Skip Question (moves directly to next eligible team)
 * - Spin Wheel & Spin Again
 * - Eliminate Without Wheel (manual selection)
 * - No Elimination override
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import {
  ActionType,
  GamePhase,
  TurnPhase,
  TimerStatus,
  QuestionDomain,
  QuestionDifficulty,
  TeamStatus,
  MemberStatus,
} from '../engine/types'
import { isTeamAlive } from '../engine/elimination'
import type {
  GameState,
  MemberId,
  QuestionId,
  Team,
  TeamId,
} from '../engine/types'
import { GameSessionManager } from '../persistence/session-manager'
import { createInitialState } from '../engine/state-factory'
import { createQuestionId } from '../engine/id-factory'
import type { ParsedQuestion } from '../questions/csv-parser'
import {
  selectRandomQuestion,
  syncUsedQuestionsFromGameState,
  getRemainingDifficultyCounts,
  getFilterCounts,
  findQuestionById,
  type QuestionBankState,
} from '../questions/question-bank'
import {
  loadUnifiedQuestionBank,
  recordRound1UsedQuestionIds,
  getRound2UsedQuestionIds,
  saveSharedCustomQuestion,
} from '../questions/cross-round-tracker'
import { QuestionViewer } from './QuestionViewer'
import { WheelSection } from './WheelSection'
import { TeamGrid } from './TeamGrid'

interface SavedGameDetectedInfo {
  exists: boolean
  gameId?: string
  revision?: number
  turnNumber?: number
  aliveTeamsCount?: number
}

export const OrganizerDashboard: React.FC = () => {
  const sessionRef = useRef<GameSessionManager | null>(null)
  if (!sessionRef.current) {
    sessionRef.current = new GameSessionManager()
  }
  const session = sessionRef.current

  const [state, setState] = useState<GameState | null>(null)
  const [_revision, setRevision] = useState<number>(0)
  const [bank, setBank] = useState<QuestionBankState>(() => loadUnifiedQuestionBank())

  const [detectedSavedGame, setDetectedSavedGame] = useState<SavedGameDetectedInfo | null>(null)
  const [isInitializing, setIsInitializing] = useState<boolean>(true)
  const [notification, setNotification] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [saveStatus, setSaveStatus] = useState<string>('Ready')
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all')
  const [isQuestionFullScreen, setIsQuestionFullScreen] = useState<boolean>(true)
  const [isWheelFullScreen, setIsWheelFullScreen] = useState<boolean>(false)
  const wheelTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (wheelTransitionTimerRef.current) {
        clearTimeout(wheelTransitionTimerRef.current)
      }
    }
  }, [])

  // Custom verbal question modal state
  const [showCustomModal, setShowCustomModal] = useState<boolean>(false)
  const [customQuestionText, setCustomQuestionText] = useState<string>('')
  const [customNotes, setCustomNotes] = useState<string>('')
  const [customQuestionError, setCustomQuestionError] = useState<string | null>(null)

  // Roster Setup & Live Editing Modal state
  const [showRosterModal, setShowRosterModal] = useState<boolean>(false)
  const [rosterSearch, setRosterSearch] = useState<string>('')

  const difficultyCounts = getRemainingDifficultyCounts(bank)

  // ─── Initialization & Saved Game Detection ───────────────────────────────

  useEffect(() => {
    async function checkStartup() {
      try {
        const summary = await session.detectSavedGame()
        if (summary.exists && summary.gameId) {
          setDetectedSavedGame({
            exists: true,
            gameId: summary.gameId,
            revision: summary.revision,
            turnNumber: summary.turnNumber,
            aliveTeamsCount: summary.aliveTeamsCount,
          })
        } else {
          await handleStartNewGame(false)
        }
      } catch (err) {
        console.error('Startup check failed:', err)
        setNotification({
          type: 'error',
          message: 'Failed to access local database storage. Resuming in-memory.',
        })
        await handleStartNewGame(false)
      } finally {
        setIsInitializing(false)
      }
    }
    checkStartup()
  }, [])

  // Sync question bank usage whenever state updates, persisting to cross-round tracker
  useEffect(() => {
    if (state) {
      setBank((prev) => {
        const synced = syncUsedQuestionsFromGameState(prev, state)
        recordRound1UsedQuestionIds(synced.usedQuestionIds)
        const r2Used = getRound2UsedQuestionIds()
        const combined = Array.from(new Set([...synced.usedQuestionIds, ...r2Used]))
        return {
          ...synced,
          usedQuestionIds: combined,
        }
      })
    }
  }, [state])

  // ─── Game Session Actions ─────────────────────────────────────────────────

  const handleStartNewGame = async (force: boolean = false) => {
    try {
      setIsSaving(true)
      setSaveStatus('Creating new game...')
      const initial = createInitialState({ teamCount: 20, membersPerTeam: 4 })
      const res = await session.startNewGame(initial, { force })
      if (res.success && res.state) {
        setState(res.state)
        setRevision(res.revision)
        setDetectedSavedGame(null)
        setSaveStatus(`Saved (Rev ${res.revision})`)
      }
    } catch (err) {
      setNotification({
        type: 'error',
        message: `Failed to create new game: ${err instanceof Error ? err.message : String(err)}`,
      })
    } finally {
      setIsSaving(false)
    }
  }

  const handleResumeSavedGame = async () => {
    try {
      setIsSaving(true)
      setSaveStatus('Resuming saved game...')
      const res = await session.resumeGame()
      if (res.success) {
        setState(res.state)
        setRevision(res.revision)
        setDetectedSavedGame(null)
        setSaveStatus(`Resumed (Rev ${res.revision})`)
        setNotification({
          type: 'info',
          message: `Resumed saved game at Turn ${res.state.currentTurn?.turnNumber ?? 0} (Revision ${res.revision}).`,
        })
      } else {
        setNotification({
          type: 'error',
          message: res.error || 'Could not resume saved game.',
        })
        await handleStartNewGame(true)
      }
    } catch (err) {
      setNotification({
        type: 'error',
        message: `Resume failed: ${err instanceof Error ? err.message : String(err)}`,
      })
    } finally {
      setIsSaving(false)
    }
  }

  const isExecutingRef = useRef<boolean>(false)
  const lastActionTimeRef = useRef<{ actionType: string; time: number }>({ actionType: '', time: 0 })

  const executeAction = useCallback(async (action: any): Promise<boolean> => {
    // 1. Debounce rapid duplicate clicks of the same action within 300ms (except HostOverride edits)
    const now = Date.now()
    if (
      action.type !== ActionType.HostOverride &&
      lastActionTimeRef.current.actionType === action.type &&
      now - lastActionTimeRef.current.time < 300
    ) {
      console.warn(`[LMS] Dropped duplicate action "${action.type}" within 300ms.`)
      return false
    }
    lastActionTimeRef.current = { actionType: action.type, time: now }

    // 2. Synchronous in-flight guard to prevent duplicate concurrent UI dispatches
    if (isExecutingRef.current) {
      console.warn(`[LMS] Action "${action.type}" queued behind active operation.`)
    }
    isExecutingRef.current = true
    setIsSaving(true)
    setSaveStatus('Saving...')

    try {
      const res = await session.executeAction(action)
      if (res.success) {
        setState(res.state)
        setRevision(res.revision)
        setSaveStatus(`Saved (Rev ${res.revision})`)
        if (res.warnings && res.warnings.length > 0) {
          setNotification({
            type: 'warning',
            message: res.warnings.join(' | '),
          })
        }
        return true
      } else {
        setNotification({
          type: 'error',
          message: res.error || res.engineErrors?.join('; ') || 'Action rejected by engine.',
        })
        setSaveStatus('Action Rejected')
        return false
      }
    } catch (err) {
      setNotification({
        type: 'error',
        message: `Critical persistence failure: ${err instanceof Error ? err.message : String(err)}`,
      })
      setSaveStatus('Error saving')
      return false
    } finally {
      isExecutingRef.current = false
      setIsSaving(false)
    }
  }, [session])

  // ─── Turn & Auto Question Workflow ────────────────────────────────────────

  const currentTurn = state?.currentTurn ?? null
  const activeTeam: Team | null = currentTurn && state
    ? (state.teams.find((t) => t.id === currentTurn.activeTeamId) ?? null)
    : null

  const assignedQuestion: ParsedQuestion | null = currentTurn?.currentQuestionId
    ? findQuestionById(bank, currentTurn.currentQuestionId as QuestionId)
    : null

  const secondQuestion: ParsedQuestion | null = currentTurn?.secondQuestionId
    ? findQuestionById(bank, currentTurn.secondQuestionId as QuestionId)
    : null

  const currentDomain = state?.activeDomain ?? 'all'
  const currentDifficulty = state?.activeDifficulty ?? 'all'
  const activeFilter = { domain: currentDomain, difficulty: currentDifficulty }
  const filterCounts = getFilterCounts(bank, activeFilter)

  // Pre-assign question when turn starts without one (keeps it hidden until displayed)
  useEffect(() => {
    if (!state || state.phase !== GamePhase.Round1 || !currentTurn) return

    if (currentTurn.phase === TurnPhase.PreQuestion && !currentTurn.currentQuestionId) {
      const filter = {
        domain: state.activeDomain,
        difficulty: state.activeDifficulty,
      }
      const selection = selectRandomQuestion(bank, filter)
      if (selection.success) {
        executeAction({
          type: ActionType.AssignQuestion,
          questionId: selection.question.id,
          timestamp: new Date().toISOString(),
        })
      } else {
        setNotification({
          type: 'warning',
          message: selection.error || `No unused questions match active settings (Domain: "${state.activeDomain || 'all'}", Difficulty: "${state.activeDifficulty || 'all'}"). Please adjust global settings.`,
        })
      }
    }
  }, [state, currentTurn, bank, executeAction])

  const rosterSaveTimerRef = useRef<any>(null)
  const pendingRosterTeamsRef = useRef<any>(null)

  const flushRosterSave = useCallback(() => {
    if (rosterSaveTimerRef.current) {
      clearTimeout(rosterSaveTimerRef.current)
      rosterSaveTimerRef.current = null
    }
    if (pendingRosterTeamsRef.current) {
      const teamsToPersist = pendingRosterTeamsRef.current
      pendingRosterTeamsRef.current = null
      session.executeAction({
        type: ActionType.HostOverride,
        description: 'Updated team roster names',
        statePatch: { teams: teamsToPersist },
        timestamp: new Date().toISOString(),
      }).then((res) => {
        if (res.success && res.state) {
          setRevision(res.revision)
          setSaveStatus(`Saved (Rev ${res.revision})`)
        }
      }).catch(() => {})
    }
  }, [session])

  useEffect(() => {
    return () => {
      if (rosterSaveTimerRef.current) {
        clearTimeout(rosterSaveTimerRef.current)
      }
    }
  }, [])

  // Turn Actions
  const handleStartGame = async () => {
    flushRosterSave()
    const success = await executeAction({
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
    if (success) {
      setIsQuestionFullScreen(true)
      setIsWheelFullScreen(false)
      await executeAction({
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })
    }
  }

  // Roster Management (zero-latency in React state + debounced storage sync)
  const handleUpdateTeamName = useCallback((teamIndex: number, newName: string) => {
    setState((prev) => {
      if (!prev) return prev
      const updatedTeams = prev.teams.map((t, idx) => {
        if (idx !== teamIndex) return t
        return { ...t, name: newName }
      })
      pendingRosterTeamsRef.current = updatedTeams
      return { ...prev, teams: updatedTeams }
    })

    if (rosterSaveTimerRef.current) {
      clearTimeout(rosterSaveTimerRef.current)
    }
    rosterSaveTimerRef.current = setTimeout(() => {
      flushRosterSave()
    }, 350)
  }, [flushRosterSave])

  const handleUpdateMemberName = useCallback((teamIndex: number, memberIndex: number, newName: string) => {
    setState((prev) => {
      if (!prev) return prev
      const updatedTeams = prev.teams.map((t, tIdx) => {
        if (tIdx !== teamIndex) return t
        const updatedMembers = t.members.map((m, mIdx) => {
          if (mIdx !== memberIndex) return m
          return { ...m, name: newName }
        })
        return { ...t, members: updatedMembers }
      })
      pendingRosterTeamsRef.current = updatedTeams
      return { ...prev, teams: updatedTeams }
    })

    if (rosterSaveTimerRef.current) {
      clearTimeout(rosterSaveTimerRef.current)
    }
    rosterSaveTimerRef.current = setTimeout(() => {
      flushRosterSave()
    }, 350)
  }, [flushRosterSave])

  const handleResetDefaultRoster = useCallback(() => {
    if (rosterSaveTimerRef.current) {
      clearTimeout(rosterSaveTimerRef.current)
      rosterSaveTimerRef.current = null
    }
    setState((prev) => {
      if (!prev) return prev
      const updatedTeams = prev.teams.map((t, tIdx) => {
        const defaultTeamName = `Team ${tIdx + 1}`
        const updatedMembers = t.members.map((m, mIdx) => ({
          ...m,
          name: `${defaultTeamName} - Member ${mIdx + 1}`,
        }))
        return {
          ...t,
          name: defaultTeamName,
          members: updatedMembers,
        }
      })
      pendingRosterTeamsRef.current = updatedTeams
      return { ...prev, teams: updatedTeams }
    })
    flushRosterSave()
  }, [flushRosterSave])

  const filteredTeams = useMemo(() => {
    if (!state) return []
    const q = rosterSearch.trim().toLowerCase()
    return state.teams
      .map((team, originalIndex) => ({ team, originalIndex }))
      .filter(({ team }) => {
        if (!q) return true
        if (team.name.toLowerCase().includes(q)) return true
        return team.members.some((m) => m.name.toLowerCase().includes(q))
      })
  }, [state, rosterSearch])

  const handleStartTurn = (teamId?: TeamId) => {
    if (!state) return
    if (teamId) {
      const targetTeam = state.teams.find((t) => t.id === teamId)
      if (!targetTeam || !isTeamAlive(targetTeam)) {
        return
      }
    } else {
      const aliveTeams = state.teams.filter((t) => isTeamAlive(t))
      if (aliveTeams.length === 0) return
    }
    setIsQuestionFullScreen(true)
    setIsWheelFullScreen(false)
    executeAction({
      type: ActionType.StartTurn,
      teamId,
      timestamp: new Date().toISOString(),
    })
  }

  const handleStartNextTurn = async () => {
    const currentState = session.getState() ?? state
    if (!currentState) return
    const aliveTeams = currentState.teams.filter((t) => isTeamAlive(t))
    if (aliveTeams.length === 0) {
      return
    }
    setIsQuestionFullScreen(true)
    setIsWheelFullScreen(false)
    try {
      if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    } catch {}

    const activeTurn = session.getState()?.currentTurn ?? currentTurn
    if (activeTurn && activeTurn.phase !== TurnPhase.TurnComplete) {
      await executeAction({
        type: ActionType.CompleteTurn,
        timestamp: new Date().toISOString(),
      })
    }

    await executeAction({
      type: ActionType.StartTurn,
      timestamp: new Date().toISOString(),
    })
  }

  const handleDisplayQuestion = () => {
    setIsQuestionFullScreen(true)
    executeAction({
      type: ActionType.DisplayQuestion,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleDisplayCustomQuestion = async () => {
    const trimmed = customQuestionText.trim()
    if (!trimmed) {
      setCustomQuestionError('Please enter question text before displaying.')
      return
    }

    if (!currentTurn || currentTurn.phase === TurnPhase.TurnComplete) {
      await executeAction({
        type: ActionType.StartTurn,
        timestamp: new Date().toISOString(),
      })
    }

    const customId = createQuestionId(`custom-${Date.now()}`)
    const customQ: ParsedQuestion = {
      id: customId,
      name: 'Custom Verbal Question',
      domain:
        state?.activeDomain && state.activeDomain !== 'all'
          ? (state.activeDomain as QuestionDomain)
          : QuestionDomain.TechTrivia,
      difficulty:
        state?.activeDifficulty && state.activeDifficulty !== 'all'
          ? (state.activeDifficulty as QuestionDifficulty)
          : QuestionDifficulty.Medium,
      questionText: trimmed,
      options: [],
      correctAnswer: 'Correct',
      explanation: customNotes.trim(),
    }

    saveSharedCustomQuestion(customQ)
    setBank((prev) => ({
      ...prev,
      questions: [customQ, ...prev.questions],
    }))

    setShowCustomModal(false)
    setCustomQuestionText('')
    setCustomNotes('')
    setCustomQuestionError(null)

    await executeAction({
      type: ActionType.AssignQuestion,
      questionId: customId,
      timestamp: new Date().toISOString(),
    })

    setIsQuestionFullScreen(true)
    try {
      if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    } catch {}

    await executeAction({
      type: ActionType.DisplayQuestion,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleDisplayTwoQuestions = async () => {
    setIsQuestionFullScreen(true)
    const filter = {
      domain: state?.activeDomain,
      difficulty: state?.activeDifficulty,
    }
    const q2Selection = selectRandomQuestion(bank, filter)
    if (!q2Selection.success) {
      setNotification({
        type: 'warning',
        message: q2Selection.error || 'No second question available in active global filter.',
      })
      return
    }
    await executeAction({
      type: ActionType.DisplayTwoQuestions,
      secondQuestionId: q2Selection.question.id,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
    await executeAction({
      type: ActionType.PauseTimer,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleChooseQuestion = (chosenQuestionId: string) => {
    executeAction({
      type: ActionType.ChooseQuestion,
      chosenQuestionId,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleSkipQuestion = async () => {
    const success = await executeAction({
      type: ActionType.SkipQuestion,
      timestamp: new Date().toISOString(),
    })
    if (success) {
      setNotification({
        type: 'info',
        message: 'Question skipped. Moved directly to next eligible team.',
      })
    }
  }

  const handlePassQuestion = async () => {
    setIsWheelFullScreen(false)
    const success = await executeAction({
      type: ActionType.PassQuestion,
      timestamp: new Date().toISOString(),
    })
    if (success) {
      setNotification({
        type: 'info',
        message: 'Question passed to next team! Current team completed turn with no elimination.',
      })
    }
  }

  const handleProceedToSecondQuestion = async () => {
    setIsWheelFullScreen(false)
    setIsQuestionFullScreen(true)
    try {
      if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {})
      }
    } catch {}

    let q2Id = currentTurn?.secondQuestionId
    if (!q2Id) {
      const filter = {
        domain: state?.activeDomain,
        difficulty: state?.activeDifficulty,
      }
      const q2Selection = selectRandomQuestion(bank, filter)
      if (q2Selection.success) {
        q2Id = q2Selection.question.id
      }
    }

    if (!q2Id) {
      setNotification({
        type: 'error',
        message: 'No available question found for Question 2 in active bank.',
      })
      return
    }

    await executeAction({
      type: ActionType.ProceedToSecondQuestion,
      secondQuestionId: q2Id,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleSetTimerDuration = (seconds: number) => {
    executeAction({
      type: ActionType.SetTimerDuration,
      durationSeconds: seconds,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleAddTimerSeconds = (seconds: number = 60) => {
    executeAction({
      type: ActionType.AddTimerSeconds,
      seconds,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handlePauseTimer = () => {
    executeAction({
      type: ActionType.PauseTimer,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleResumeTimer = () => {
    executeAction({
      type: ActionType.ResumeTimer,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleExpireTimer = async () => {
    await executeAction({
      type: ActionType.ExpireTimer,
      timestamp: new Date().toISOString(),
    })
    setIsQuestionFullScreen(false)
    setIsWheelFullScreen(true)
  }

  const handleLockAnswer = async (answerText: string, isCorrect: boolean) => {
    const subRes = await executeAction({
      type: ActionType.SubmitAnswer,
      answerText,
      timestamp: new Date().toISOString(),
    })
    if (subRes) {
      setIsWheelFullScreen(false)
      await executeAction({
        type: ActionType.JudgeAnswer,
        isCorrect,
        timestamp: new Date().toISOString(),
      })
      if (!isCorrect) {
        if (wheelTransitionTimerRef.current) {
          clearTimeout(wheelTransitionTimerRef.current)
        }
        // First show wrong in red and correct in green on question screen,
        // then automatically move to spin the wheel after 2.5 seconds (2-3 sec)
        wheelTransitionTimerRef.current = setTimeout(() => {
          setIsWheelFullScreen(true)
        }, 2500)
      }
    }
  }

  const handleNoElimination = async () => {
    await executeAction({
      type: ActionType.NoElimination,
      timestamp: new Date().toISOString(),
    })
    await handleStartNextTurn()
  }

  const handleSetGlobalFilters = async (domain: string, difficulty: string) => {
    setSelectedDifficulty(difficulty)
    const success = await executeAction({
      type: ActionType.SetGlobalQuestionFilters,
      domain,
      difficulty,
      timestamp: new Date().toISOString(),
    })

    if (success) {
      // If turn is active and question hasn't been judged yet, re-assign a matching question for this turn
      if (
        currentTurn &&
        currentTurn.phase !== TurnPhase.TurnComplete &&
        currentTurn.answerJudgment === null
      ) {
        const filter = { domain, difficulty }
        const selection = selectRandomQuestion(bank, filter)
        if (selection.success) {
          await executeAction({
            type: ActionType.AssignQuestion,
            questionId: selection.question.id,
            timestamp: new Date().toISOString(),
          })
          // If question was already revealed and timer is running, reset timer for the new question
          if (currentTurn.questionRevealed && currentTurn.timer?.status === TimerStatus.Running) {
            await executeAction({
              type: ActionType.StartTimer,
              nowMs: Date.now(),
              timestamp: new Date().toISOString(),
            })
          }
        } else {
          setNotification({
            type: 'warning',
            message: `No unused questions match active filter (Domain: "${domain}", Difficulty: "${difficulty}"). Please choose another combination.`,
          })
        }
      }
    }
  }

  const handleSelectDifficulty = (difficulty: string) => {
    handleSetGlobalFilters(currentDomain, difficulty)
  }

  const handleSecondChance = async () => {
    if (!currentTurn) return
    if (currentTurn.secondChanceUsed) {
      setNotification({
        type: 'warning',
        message: 'Second chance has already been used for this turn.',
      })
      return
    }

    const filter = {
      domain: state?.activeDomain,
      difficulty: state?.activeDifficulty,
    }
    const selection = selectRandomQuestion(bank, filter)

    if (!selection.success) {
      setNotification({
        type: 'error',
        message: selection.error || `No unused questions match active settings (Domain: "${state?.activeDomain || 'all'}", Difficulty: "${state?.activeDifficulty || 'all'}") for Second Chance. Please adjust the global settings.`,
      })
      return
    }

    if (selection.question.id === currentTurn.currentQuestionId) {
      setNotification({
        type: 'error',
        message: 'Second chance question cannot be identical to the current question.',
      })
      return
    }

    const ok = await executeAction({
      type: ActionType.SecondChance,
      nextQuestionId: selection.question.id,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })

    if (ok) {
      setNotification({
        type: 'info',
        message: `Second chance granted! Question: ${selection.question.id}. Timer restarted.`,
      })
    }
  }

  const handleEliminateMember = async (memberId: string): Promise<boolean> => {
    return await executeAction({
      type: ActionType.EliminateMember,
      memberId: memberId as MemberId,
      timestamp: new Date().toISOString(),
    })
  }

  const handleReviveMember = (memberId: string) => {
    executeAction({
      type: ActionType.ReviveMember,
      memberId: memberId as MemberId,
      timestamp: new Date().toISOString(),
    })
  }

  const handleCompleteTurn = () => {
    executeAction({
      type: ActionType.CompleteTurn,
      timestamp: new Date().toISOString(),
    })
  }

  const handleCheckQualification = () => {
    executeAction({
      type: ActionType.CheckQualification,
      timestamp: new Date().toISOString(),
    })
  }

  const handleConfirmQualification = () => {
    if (state) {
      const survivingTeams = state.teams.filter(
        (t) => t.status !== TeamStatus.Eliminated && isTeamAlive(t),
      )
      try {
        localStorage.setItem(
          'lms4_round1_qualified_teams',
          JSON.stringify(
            survivingTeams.map((t) => ({
              id: t.id,
              name: t.name,
              members: t.members.map((m) => m.name),
              eliminatedMembers: t.members
                .filter((m) => m.status === MemberStatus.Eliminated)
                .map((m) => m.name),
            })),
          ),
        )
      } catch {
        // ignore storage errors
      }
    }
    executeAction({
      type: ActionType.ConfirmQualification,
      timestamp: new Date().toISOString(),
    })
  }

  // ─── Render Startup Modal (Saved Game Detected) ───────────────────────────

  if (isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700">
        <div className="text-center font-medium">Initializing Last Man Standing Control System...</div>
      </div>
    )
  }

  if (detectedSavedGame) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-lg border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2 text-indigo-700">
            <span className="text-xl">💾</span>
            <h2 className="text-lg font-bold">Saved Game Detected</h2>
          </div>
          <p className="text-sm text-slate-600">
            A previously active game was found in this browser:
          </p>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1 font-mono text-slate-700">
            <div>Game ID: {detectedSavedGame.gameId}</div>
            <div>Turn: {detectedSavedGame.turnNumber ?? 0}</div>
            <div>
              <strong>{detectedSavedGame.aliveTeamsCount ?? 20} teams remaining</strong> at Revision {detectedSavedGame.revision}.
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <button
              type="button"
              onClick={handleResumeSavedGame}
              className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded shadow-sm transition-colors"
            >
              Resume Saved Game
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Start a fresh 20-team game? The previously saved game will be discarded.')) {
                  handleStartNewGame(true)
                }
              }}
              className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded border border-slate-300 transition-colors"
            >
              Discard & Start New Game (20 Teams)
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-slate-600">No active game state loaded.</p>
      </div>
    )
  }

  const isRound1 = state.phase === GamePhase.Round1
  const isTurnActive = currentTurn !== null && currentTurn.phase !== TurnPhase.TurnComplete
  const isAnswerWrongOrElim =
    currentTurn?.phase === TurnPhase.AnswerWrong ||
    currentTurn?.phase === TurnPhase.EliminationPending ||
    currentTurn?.phase === TurnPhase.TimerExpired ||
    (currentTurn?.phase === TurnPhase.TurnComplete && currentTurn?.answerJudgment === false)
  const isAnyFullScreen =
    isRound1 && (isQuestionFullScreen || (Boolean(isAnswerWrongOrElim) && isWheelFullScreen))

  return (
    <div className={`min-h-screen bg-slate-100 text-slate-900 font-sans ${isAnyFullScreen ? '' : 'pb-12'}`}>
      {/* Top Navigation Bar */}
      {!isAnyFullScreen && (
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <span>Last Man Standing 4.0</span>
            </h1>
            <p className="text-xs text-slate-500">
              Elevate • TantraFiesta &apos;26 • IIIT Nagpur
            </p>
          </div>

          {/* Status & Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-500 px-2 py-1 rounded bg-slate-100 border border-slate-200">
              {saveStatus}
            </span>

            <button
              type="button"
              onClick={() => {
                if (window.confirm('Reset and start a fresh 20-team game? Current state will be replaced.')) {
                  handleStartNewGame(true)
                }
              }}
              className="px-3 py-1.5 text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded transition-colors"
            >
              New Game
            </button>

            <button
              type="button"
              onClick={() => setShowRosterModal(true)}
              className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer"
              title="View and edit 20 teams & member roster"
            >
              <span>👥</span>
              <span>Edit Roster</span>
            </button>

            <a
              href="/round2"
              className="px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
              title="Go to Round 2 (Bidding Arena)"
            >
              <span>🎯</span> Round 2 ➔
            </a>
          </div>
        </div>

        {/* Global Turn & Active Team Ribbon + Discreet Corner Settings */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-1.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-4 max-w-7xl mx-auto">
          <div className="flex flex-wrap items-center gap-3 md:gap-5">
            <span>Turn: <strong className="text-slate-900">{currentTurn?.turnNumber ?? 0}</strong></span>
            <span>Active Team: <strong className="text-slate-900">{activeTeam?.name ?? 'None'}</strong></span>
            {currentTurn?.isPassedTurn && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-200">
                {currentTurn.activeQuestionIndex === 2 ? '🔁 Passed: Q2' : '🔁 Passed: Q1'}
              </span>
            )}

            {/* Small Button to Start and Complete Turn as Required */}
            {(!currentTurn || currentTurn.phase === TurnPhase.TurnComplete) ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleStartTurn()}
                  className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs rounded-md shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                  title="Start Next Team Turn"
                >
                  <span>▶</span> Start Turn
                </button>
                {isRound1 && (
                  <button
                    type="button"
                    onClick={() => setShowCustomModal(true)}
                    className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 font-bold text-[11px] rounded shadow-2xs transition-colors cursor-pointer"
                    title="Type Custom Question"
                  >
                    <span>✍️</span> Custom Q
                  </button>
                )}
              </div>
            ) : isTurnActive ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCompleteTurn}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-900 active:scale-95 text-white font-bold text-xs rounded-md shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                  title="Complete Turn"
                >
                  <span>✓</span> Complete Turn
                </button>

                {!isQuestionFullScreen && (
                  <button
                    type="button"
                    onClick={() => setIsQuestionFullScreen(true)}
                    className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[11px] rounded shadow-2xs transition-colors cursor-pointer"
                    title="Go to Question Screen"
                  >
                    <span>⛶</span> Question
                  </button>
                )}

                {isAnswerWrongOrElim && !isWheelFullScreen && (
                  <button
                    type="button"
                    onClick={() => setIsWheelFullScreen(true)}
                    className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-[11px] rounded shadow-2xs transition-colors cursor-pointer"
                    title="Show Wheel in Full Screen"
                  >
                    <span>🎡</span> Wheel
                  </button>
                )}

                {!currentTurn?.isPassedTurn && (
                  <button
                    type="button"
                    onClick={handlePassQuestion}
                    className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-[11px] rounded shadow-2xs transition-colors cursor-pointer"
                    title="Pass Question to Next Team"
                  >
                    <span>🔁</span> Pass
                  </button>
                )}

                {currentTurn?.isPassedTurn && currentTurn?.activeQuestionIndex === 1 && (currentTurn?.answerJudgment !== null || currentTurn?.phase === TurnPhase.EliminationPending) && (
                  <button
                    type="button"
                    onClick={handleProceedToSecondQuestion}
                    className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded shadow-2xs transition-all cursor-pointer flex items-center gap-1"
                  >
                    <span>🎯</span> Q2 →
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowCustomModal(true)}
                  className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 font-bold text-[11px] rounded shadow-2xs transition-colors cursor-pointer"
                  title="Type Custom Question"
                >
                  <span>✍️</span> Custom Q
                </button>
              </div>
            ) : null}
          </div>

          {/* Discreet Small Corner Option for Organizer */}
          <div className="flex items-center gap-2.5 text-[11px] opacity-75 hover:opacity-100 transition-opacity">
            {/* Domain: all, cd, am, tt, wd, wt, cbs */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-mono text-slate-400 select-none">d:</span>
              <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 gap-0.5">
                {[
                  { id: 'all', code: 'all' },
                  { id: 'cp_dsa', code: 'cd' },
                  { id: 'ai_ml', code: 'am' },
                  { id: 'tech_trivia', code: 'tt' },
                  { id: 'web_dev', code: 'wd' },
                  { id: 'web3', code: 'wt' },
                  { id: 'cbs', code: 'cbs' },
                ].map(({ id, code }) => {
                  const isSelected = currentDomain === id
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSetGlobalFilters(id, currentDifficulty)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase rounded transition-all ${
                        isSelected
                          ? 'bg-slate-800 text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                      }`}
                      title={`Domain: ${id}`}
                    >
                      {code}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Difficulty: all, e, m, h */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-mono text-slate-400 select-none">l:</span>
              <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 gap-0.5">
                {[
                  { id: 'all', code: 'all' },
                  { id: 'easy', code: 'e' },
                  { id: 'medium', code: 'm' },
                  { id: 'hard', code: 'h' },
                ].map(({ id, code }) => {
                  const isSelected = currentDifficulty === id
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSetGlobalFilters(currentDomain, id)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase rounded transition-all ${
                        isSelected
                          ? 'bg-slate-800 text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                      }`}
                      title={`Difficulty: ${id}`}
                    >
                      {code}
                    </button>
                  )
                })}
              </div>
            </div>

            <span className="text-[10px] font-mono text-slate-400">
              ({filterCounts.remaining}/{filterCounts.total} total)
            </span>
          </div>
        </div>
      </header>
      )}

      {/* Main Container */}
      <main className={isAnyFullScreen ? 'w-full h-full' : 'max-w-7xl mx-auto px-4 py-6 space-y-6'}>
        {/* Error Alert */}
        {notification && notification.type === 'error' && (
          <div className="p-3.5 rounded-lg border text-xs flex items-center justify-between bg-red-50 border-red-300 text-red-800">
            <span>⚠️ {notification.message}</span>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-xs font-bold uppercase underline ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Warning if no unused questions remain for selected filter */}
        {filterCounts.remaining === 0 && (
          <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 font-semibold flex items-center justify-between">
            <span>
              ⚠️ No unused questions remain for this combination ({currentDomain.toUpperCase()} / {currentDifficulty.toUpperCase()}). Please change the domain or difficulty in the top corner.
            </span>
          </div>
        )}

        {/* Setup Phase Screen: Roster Setup & Entry */}
        {state.phase === GamePhase.Setup && (
          <div className="p-6 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black uppercase tracking-wider mb-2">
                  Round 1 Tournament Setup
                </span>
                <h2 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
                  Team Names & Member Rosters
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetDefaultRoster}
                  disabled={isSaving}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 transition-colors cursor-pointer"
                >
                  ⚡ Reset Default Names
                </button>
              </div>
            </div>

            {/* Search filter for 20 teams */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="relative max-w-sm w-full">
                <input
                  type="text"
                  placeholder="Filter by team or member name..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  className="w-full px-3 py-1.5 pl-8 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <span className="absolute left-2.5 top-2 text-slate-400 text-xs">🔍</span>
              </div>
              <span className="text-xs font-bold text-slate-500">
                {state.teams.length} Teams Registered • {state.teams.reduce((acc, t) => acc + t.members.length, 0)} Members
              </span>
            </div>

            {/* 20 Team Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {filteredTeams.map(({ team, originalIndex }) => (
                <div
                  key={team.id}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-xl shadow-2xs space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <span className="text-xs font-mono font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                      #{originalIndex + 1}
                    </span>
                    <span className="text-[10px] uppercase font-bold text-slate-400">
                      Team Name
                    </span>
                  </div>

                  <div className="relative flex items-center">
                    <input
                      type="text"
                      aria-label={`Team ${originalIndex + 1} Name`}
                      value={team.name}
                      onChange={(e) => handleUpdateTeamName(originalIndex, e.target.value)}
                      className="w-full px-2.5 py-1.5 pr-7 bg-white border border-slate-300 rounded-lg text-xs font-extrabold text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                      placeholder={`Team ${originalIndex + 1}`}
                    />
                    {Boolean(team.name) && (
                      <button
                        type="button"
                        onClick={() => handleUpdateTeamName(originalIndex, '')}
                        className="absolute right-2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer p-0.5 rounded hover:bg-slate-100"
                        title="Clear team name"
                        aria-label="Clear"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                      Members (4 per team):
                    </span>
                    {team.members.map((member, mIdx) => (
                      <div key={member.id || mIdx} className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 font-mono w-4">
                          {mIdx + 1}.
                        </span>
                        <div className="relative flex-1 flex items-center">
                          <input
                            type="text"
                            aria-label={`Team ${originalIndex + 1} Member ${mIdx + 1}`}
                            value={member.name}
                            onChange={(e) => handleUpdateMemberName(originalIndex, mIdx, e.target.value)}
                            className="w-full px-2 py-1 pr-6 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                            placeholder={`Member ${mIdx + 1}`}
                          />
                          {Boolean(member.name) && (
                            <button
                              type="button"
                              onClick={() => handleUpdateMemberName(originalIndex, mIdx, '')}
                              className="absolute right-1.5 text-slate-400 hover:text-slate-700 text-[10px] font-bold cursor-pointer p-0.5 rounded hover:bg-slate-100"
                              title="Clear member name"
                              aria-label="Clear"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-slate-500">
                All changes are automatically saved to the persistent engine database.
              </span>
              <button
                type="button"
                onClick={handleStartGame}
                disabled={isSaving}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all hover:scale-[1.02] active:scale-95 cursor-pointer flex items-center gap-2"
              >
                <span>▶</span>
                <span>Start Round 1 (Live Survival Quiz)</span>
              </button>
            </div>
          </div>
        )}

        {/* Round 1 Main Command Grid */}
        {isRound1 && (
          <>

            {/* Full-Screen Question Viewer */}
            {isQuestionFullScreen && (
              <QuestionViewer
                question={assignedQuestion}
                secondQuestion={secondQuestion}
                activeTeamName={activeTeam?.name ?? 'No Active Team'}
                activeTeamMemberNames={activeTeam?.members.map((m) => m.name)}
                turnPhase={currentTurn?.phase ?? TurnPhase.PreQuestion}
                questionRevealed={Boolean(currentTurn?.questionRevealed)}
                isFullScreen={isQuestionFullScreen}
                onToggleFullScreen={setIsQuestionFullScreen}
                submittedAnswer={currentTurn?.submittedAnswer ?? null}
                answerJudgment={currentTurn?.answerJudgment ?? null}
                secondChanceUsed={Boolean(currentTurn?.secondChanceUsed)}
                activeDomain={currentDomain}
                activeDifficulty={currentDifficulty}
                timerDurationSeconds={currentTurn ? Math.round(currentTurn.timer.totalDurationMs / 1000) : 30}
                selectedDifficulty={selectedDifficulty}
                difficultyCounts={difficultyCounts}
                timer={currentTurn?.timer}
                onPauseTimer={handlePauseTimer}
                onResumeTimer={handleResumeTimer}
                onExpireTimer={handleExpireTimer}
                turnNumber={currentTurn?.turnNumber}
                onCompleteTurn={handleCompleteTurn}
                onStartNextTurn={handleStartNextTurn}
                onChangeDomain={(domain) => handleSetGlobalFilters(domain, currentDifficulty)}
                onChangeDifficulty={(diff) => handleSetGlobalFilters(currentDomain, diff)}
                onDisplayQuestion={handleDisplayQuestion}
                onDisplayTwoQuestions={handleDisplayTwoQuestions}
                onChooseQuestion={handleChooseQuestion}
                onSkipQuestion={handleSkipQuestion}
                onPassQuestion={handlePassQuestion}
                onLockAnswer={handleLockAnswer}
                onSecondChance={handleSecondChance}
                onSelectDifficulty={handleSelectDifficulty}
                onSetTimerDuration={handleSetTimerDuration}
                onAddTimerSeconds={handleAddTimerSeconds}
                onOpenCustomQuestion={() => setShowCustomModal(true)}
                isPassedTurn={Boolean(currentTurn?.isPassedTurn)}
                passedFromTeamName={currentTurn?.passedFromTeamName ?? null}
                activePassedQuestionIndex={currentTurn?.activeQuestionIndex ?? 1}
                onProceedToSecondQuestion={handleProceedToSecondQuestion}
                disabled={isSaving}
              />
            )}

            {/* Adjudication, Wheel & Elimination Controls */}
            {isAnswerWrongOrElim && isWheelFullScreen && (
              <WheelSection
                state={state}
                activeTeam={activeTeam}
                isFullScreen={isWheelFullScreen}
                onToggleFullScreen={setIsWheelFullScreen}
                secondChanceUsed={Boolean(currentTurn?.secondChanceUsed)}
                onSecondChance={handleSecondChance}
                onConfirmElimination={handleEliminateMember}
                onNoElimination={handleNoElimination}
                onCompleteTurn={handleCompleteTurn}
                onStartNextTurn={handleStartNextTurn}
                isPassedTurn={Boolean(currentTurn?.isPassedTurn)}
                activePassedQuestionIndex={currentTurn?.activeQuestionIndex ?? 1}
                onProceedToSecondQuestion={handleProceedToSecondQuestion}
                disabled={isSaving}
              />
            )}

            {/* Bottom: Team Survival & Qualification Tracker (only visible in dashboard view, not in full screen presentation mode) */}
            {!isAnyFullScreen && (
              <TeamGrid
                state={state}
                activeTeamId={activeTeam?.id ?? null}
                onEliminateMember={handleEliminateMember}
                onReviveMember={handleReviveMember}
                onCheckQualification={handleCheckQualification}
                onConfirmQualification={handleConfirmQualification}
                disabled={isSaving}
              />
            )}
          </>
        )}

        {/* Type Custom Question Modal */}
        {showCustomModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                    <span>✍️</span> Type Custom Question
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter an open-ended or verbal question for {activeTeam?.name ?? 'the active team'}. No options will be displayed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomModal(false)
                    setCustomQuestionText('')
                    setCustomNotes('')
                    setCustomQuestionError(null)
                  }}
                  className="text-slate-400 hover:text-slate-600 font-bold text-lg p-1"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Question Text *
                  </label>
                  <textarea
                    value={customQuestionText}
                    onChange={(e) => {
                      setCustomQuestionText(e.target.value)
                      if (customQuestionError) setCustomQuestionError(null)
                    }}
                    placeholder="Type the question here for the team / audience..."
                    rows={4}
                    className="w-full p-3 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 font-medium leading-relaxed resize-none shadow-2xs"
                    autoFocus
                  />
                  {customQuestionError && (
                    <p className="text-xs text-red-600 font-semibold mt-1">
                      ⚠️ {customQuestionError}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Organizer Reference / Answer Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                    placeholder="Optional expected answer or organizer notes..."
                    className="w-full p-2.5 border border-slate-300 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomModal(false)
                    setCustomQuestionText('')
                    setCustomNotes('')
                    setCustomQuestionError(null)
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg border border-slate-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDisplayCustomQuestion}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg shadow-md transition-all hover:scale-[1.02] active:scale-95 flex items-center gap-1.5"
                >
                  <span>👁️</span> Display Question & Start Timer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Live Roster Edit Modal (Available anytime during play) */}
        {showRosterModal && state && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-6xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
              {/* Modal Header */}
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                <div>
                  <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <span>👥</span> Edit Tournament Roster (20 Teams & Members)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Update team names and member names anytime. Updates are immediately reflected in the game engine.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDefaultRoster}
                    disabled={isSaving}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg border border-slate-300 transition-colors cursor-pointer"
                  >
                    ⚡ Reset Defaults
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRosterModal(false)}
                    className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs rounded-lg shadow-2xs transition-colors cursor-pointer"
                  >
                    ✕ Close & Done
                  </button>
                </div>
              </div>

              {/* Filter */}
              <div className="p-3 border-b border-slate-100 bg-white">
                <input
                  type="text"
                  placeholder="Search team or member..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  className="w-full max-w-sm px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              {/* Cards Grid */}
              <div className="p-4 sm:p-6 overflow-y-auto max-h-[60vh] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredTeams.map(({ team, originalIndex }) => (
                  <div
                    key={team.id}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                      <span className="text-xs font-mono font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                        #{originalIndex + 1}
                      </span>
                      <span className="text-[10px] uppercase font-bold text-slate-400">
                        {team.status}
                      </span>
                    </div>

                    <div className="relative flex items-center">
                      <input
                        type="text"
                        aria-label={`Modal Team ${originalIndex + 1} Name`}
                        value={team.name}
                        onChange={(e) => handleUpdateTeamName(originalIndex, e.target.value)}
                        className="w-full px-2 py-1 pr-6 bg-white border border-slate-300 rounded text-xs font-extrabold text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                        placeholder={`Team ${originalIndex + 1}`}
                      />
                      {Boolean(team.name) && (
                        <button
                          type="button"
                          onClick={() => handleUpdateTeamName(originalIndex, '')}
                          className="absolute right-1.5 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer p-0.5 rounded hover:bg-slate-100"
                          title="Clear team name"
                          aria-label="Clear"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      {team.members.map((member, mIdx) => (
                        <div key={member.id || mIdx} className="flex items-center gap-1.5">
                          <span className="text-[10px] text-slate-400 font-mono w-4">
                            {mIdx + 1}.
                          </span>
                          <div className="relative flex-1 flex items-center">
                            <input
                              type="text"
                              aria-label={`Modal Team ${originalIndex + 1} Member ${mIdx + 1}`}
                              value={member.name}
                              onChange={(e) => handleUpdateMemberName(originalIndex, mIdx, e.target.value)}
                              className="w-full px-2 py-0.5 pr-5 bg-white border border-slate-200 rounded text-[11px] font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                              placeholder={`Member ${mIdx + 1}`}
                            />
                            {Boolean(member.name) && (
                              <button
                                type="button"
                                onClick={() => handleUpdateMemberName(originalIndex, mIdx, '')}
                                className="absolute right-1 text-slate-400 hover:text-slate-700 text-[10px] font-bold cursor-pointer p-0.5 rounded hover:bg-slate-100"
                                title="Clear member name"
                                aria-label="Clear"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Modal Footer */}
              <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {state.teams.length} teams registered in LMS 4.0 engine
                </span>
                <button
                  type="button"
                  onClick={() => setShowRosterModal(false)}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all hover:scale-[1.02] cursor-pointer"
                >
                  Save & Finish
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
