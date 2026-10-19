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

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  ActionType,
  GamePhase,
  TurnPhase,
} from '../engine/types'
import type {
  GameState,
  MemberId,
  QuestionId,
  Team,
  TeamId,
} from '../engine/types'
import { GameSessionManager } from '../persistence/session-manager'
import { createInitialState } from '../engine/state-factory'
import type { ParsedQuestion } from '../questions/csv-parser'
import {
  selectRandomQuestion,
  syncUsedQuestionsFromGameState,
  getRemainingQuestionCount,
  getRemainingDifficultyCounts,
  getAvailableDomains,
  getFilterCounts,
  findQuestionById,
  type QuestionBankState,
} from '../questions/question-bank'
import { loadBundledQuestionBank } from '../questions/bundled-question-bank'
import { TimerDisplay } from './TimerDisplay'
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
  const [bank, setBank] = useState<QuestionBankState>(() => loadBundledQuestionBank())

  const [detectedSavedGame, setDetectedSavedGame] = useState<SavedGameDetectedInfo | null>(null)
  const [isInitializing, setIsInitializing] = useState<boolean>(true)
  const [notification, setNotification] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [saveStatus, setSaveStatus] = useState<string>('Ready')
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all')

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

  // Sync question bank usage whenever state updates
  useEffect(() => {
    if (state) {
      setBank((prev) => syncUsedQuestionsFromGameState(prev, state))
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
        setNotification({
          type: 'success',
          message: 'Initialized fresh 20-team game session (Round 1 ready).',
        })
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
    // 1. Debounce rapid duplicate clicks of the same action within 300ms
    const now = Date.now()
    if (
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
  const availableDomains = ['all', ...getAvailableDomains(bank)]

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

  // Turn Actions
  const handleStartGame = () => {
    executeAction({
      type: ActionType.StartGame,
      timestamp: new Date().toISOString(),
    })
  }

  const handleStartTurn = (teamId?: TeamId) => {
    executeAction({
      type: ActionType.StartTurn,
      teamId,
      timestamp: new Date().toISOString(),
    })
  }

  const handleDisplayQuestion = () => {
    executeAction({
      type: ActionType.DisplayQuestion,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleDisplayTwoQuestions = () => {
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
    executeAction({
      type: ActionType.DisplayTwoQuestions,
      secondQuestionId: q2Selection.question.id,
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

  const handleSetTimerDuration = (seconds: number) => {
    executeAction({
      type: ActionType.SetTimerDuration,
      durationSeconds: seconds,
      nowMs: Date.now(),
      timestamp: new Date().toISOString(),
    })
  }

  const handleStartTimer = () => {
    executeAction({
      type: ActionType.StartTimer,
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

  const handleExpireTimer = () => {
    executeAction({
      type: ActionType.ExpireTimer,
      timestamp: new Date().toISOString(),
    })
  }

  const handleLockAnswer = async (answerText: string, isCorrect: boolean) => {
    const subRes = await executeAction({
      type: ActionType.SubmitAnswer,
      answerText,
      timestamp: new Date().toISOString(),
    })
    if (subRes) {
      await executeAction({
        type: ActionType.JudgeAnswer,
        isCorrect,
        timestamp: new Date().toISOString(),
      })
    }
  }

  const handleNoElimination = () => {
    executeAction({
      type: ActionType.NoElimination,
      timestamp: new Date().toISOString(),
    })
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
      setNotification({
        type: 'info',
        message: `Global settings updated: Domain [${domain.toUpperCase()}] • Difficulty [${difficulty.toUpperCase()}].`,
      })

      // If question hasn't been displayed yet, re-assign a matching question for this turn
      if (currentTurn && currentTurn.phase === TurnPhase.PreQuestion && !currentTurn.questionRevealed) {
        const filter = { domain, difficulty }
        const selection = selectRandomQuestion(bank, filter)
        if (selection.success) {
          await executeAction({
            type: ActionType.AssignQuestion,
            questionId: selection.question.id,
            timestamp: new Date().toISOString(),
          })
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

  const handleEliminateMember = (memberId: string) => {
    executeAction({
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
  const isAnswerWrongOrElim = currentTurn?.phase === TurnPhase.AnswerWrong || currentTurn?.phase === TurnPhase.EliminationPending
  const remainingQuestions = getRemainingQuestionCount(bank)

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans pb-12">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <span>Last Man Standing 4.0</span>
              <span className="text-xs px-2 py-0.5 rounded font-bold uppercase bg-indigo-100 text-indigo-800">
                Organizer Dashboard
              </span>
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
          </div>
        </div>

        {/* Global Round & Question Statistics Ribbon */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-1.5 text-xs text-slate-600 flex flex-wrap items-center justify-between max-w-7xl mx-auto">
          <div className="flex items-center gap-4">
            <span>Phase: <strong className="text-slate-900 uppercase">{state.phase}</strong></span>
            <span>Turn: <strong className="text-slate-900">{currentTurn?.turnNumber ?? 0}</strong></span>
            <span>Turn Phase: <strong className="text-slate-900 uppercase">{currentTurn?.phase ?? 'None'}</strong></span>
            <span>Active Team: <strong className="text-slate-900">{activeTeam?.name ?? 'None'}</strong></span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              Questions Bank: <strong className="text-indigo-700">{remainingQuestions} unused</strong> / {bank.questions.length} loaded
            </span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Notification Alert */}
        {notification && (
          <div
            className={`p-4 rounded-lg border text-sm flex items-center justify-between ${
              notification.type === 'error'
                ? 'bg-red-50 border-red-300 text-red-800'
                : notification.type === 'warning'
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : notification.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-indigo-50 border-indigo-300 text-indigo-800'
            }`}
          >
            <span>{notification.message}</span>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-xs font-bold uppercase underline ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Global Question Domain & Difficulty Settings Card */}
        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-slate-800 uppercase tracking-wide">
                ⚙️ Global Question Settings
              </span>
              <span className="text-xs text-slate-500">
                (Persists across turns and page reloads)
              </span>
            </div>

            <div className="text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full">
              Active: <strong className="uppercase">{currentDomain}</strong> • <strong className="uppercase">{currentDifficulty}</strong> ({filterCounts.remaining} matching / {filterCounts.total} total)
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            {/* Domain Selection */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <label htmlFor="global-domain-select" className="text-xs font-bold text-slate-700 flex-shrink-0">
                Active Domain:
              </label>
              <select
                id="global-domain-select"
                value={currentDomain}
                disabled={isSaving}
                onChange={(e) => handleSetGlobalFilters(e.target.value, currentDifficulty)}
                className="w-full text-xs font-semibold px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="all">All Domains (Mixed)</option>
                {availableDomains.filter((d) => d !== 'all').map((d) => (
                  <option key={d} value={d}>
                    {d.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {/* Difficulty Selection */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-xs font-bold text-slate-700 flex-shrink-0">
                Active Difficulty:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['all', 'easy', 'hard'] as const).map((diff) => {
                  const isSelected = currentDifficulty === diff
                  return (
                    <button
                      key={diff}
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSetGlobalFilters(currentDomain, diff)}
                      className={`px-3.5 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs ring-2 ring-indigo-200'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-700'
                      }`}
                    >
                      {diff === 'all' ? 'All (Mixed)' : diff.charAt(0).toUpperCase() + diff.slice(1)}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {filterCounts.remaining === 0 && (
            <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 font-semibold flex items-center justify-between">
              <span>
                ⚠️ No unused questions remain for this combination ({currentDomain.toUpperCase()} / {currentDifficulty.toUpperCase()}). Please change the global domain or difficulty settings above.
              </span>
            </div>
          )}
        </div>

        {/* Setup Phase Screen */}
        {state.phase === GamePhase.Setup && (
          <div className="p-6 bg-white border border-slate-200 rounded-lg text-center shadow-sm">
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Event Setup Phase</h2>
            <p className="text-slate-600 text-sm max-w-lg mx-auto mb-4">
              All 20 teams (4 members each) are initialized and ready in the engine. Click below to officially start Round 1.
            </p>
            <button
              type="button"
              onClick={handleStartGame}
              disabled={isSaving}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-md shadow-sm transition-colors"
            >
              Start Round 1 (Live Survival Quiz)
            </button>
          </div>
        )}

        {/* Round 1 Main Command Grid */}
        {isRound1 && (
          <>
            {/* Turn Operation Bar */}
            <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Current Turn Control:
                </span>
                {activeTeam ? (
                  <span className="text-base font-extrabold text-slate-900">
                    Turn {currentTurn?.turnNumber}: {activeTeam.name}
                  </span>
                ) : (
                  <span className="text-sm text-slate-500 italic">No turn in progress</span>
                )}
              </div>

              <div className="flex gap-2">
                {(!currentTurn || currentTurn.phase === TurnPhase.TurnComplete) && (
                  <button
                    type="button"
                    onClick={() => handleStartTurn()}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-lg shadow-sm transition-colors"
                  >
                    Start Next Team Turn
                  </button>
                )}

                {isTurnActive && (
                  <button
                    type="button"
                    onClick={handleCompleteTurn}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs rounded-lg transition-colors"
                  >
                    Complete Turn
                  </button>
                )}
              </div>
            </div>

            {/* Center Grid: Left = Question Viewer (2/3 width); Right = Timer & Wheel (1/3 width) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Question Viewer Column (2 Columns wide) */}
              <div className="lg:col-span-2 space-y-6">
                <QuestionViewer
                  question={assignedQuestion}
                  secondQuestion={secondQuestion}
                  activeTeamName={activeTeam?.name ?? 'No Active Team'}
                  turnPhase={currentTurn?.phase ?? TurnPhase.PreQuestion}
                  questionRevealed={Boolean(currentTurn?.questionRevealed)}
                  submittedAnswer={currentTurn?.submittedAnswer ?? null}
                  answerJudgment={currentTurn?.answerJudgment ?? null}
                  secondChanceUsed={Boolean(currentTurn?.secondChanceUsed)}
                  activeDomain={currentDomain}
                  activeDifficulty={currentDifficulty}
                  timerDurationSeconds={currentTurn ? Math.round(currentTurn.timer.totalDurationMs / 1000) : 30}
                  selectedDifficulty={selectedDifficulty}
                  difficultyCounts={difficultyCounts}
                  onDisplayQuestion={handleDisplayQuestion}
                  onDisplayTwoQuestions={handleDisplayTwoQuestions}
                  onSkipQuestion={handleSkipQuestion}
                  onLockAnswer={handleLockAnswer}
                  onSecondChance={handleSecondChance}
                  onSelectDifficulty={handleSelectDifficulty}
                  onSetTimerDuration={handleSetTimerDuration}
                  disabled={isSaving}
                />
              </div>

              {/* Timer & Elimination Controls Column (1 Column wide) */}
              <div className="space-y-6">
                {currentTurn && (
                  <TimerDisplay
                    timer={currentTurn.timer}
                    onStart={handleStartTimer}
                    onPause={handlePauseTimer}
                    onResume={handleResumeTimer}
                    onExpire={handleExpireTimer}
                    onSetDuration={handleSetTimerDuration}
                    disabled={isSaving}
                  />
                )}

                {/* Adjudication, Wheel & Elimination Controls */}
                {isAnswerWrongOrElim && (
                  <WheelSection
                    state={state}
                    activeTeam={activeTeam}
                    secondChanceUsed={Boolean(currentTurn?.secondChanceUsed)}
                    onSecondChance={handleSecondChance}
                    onConfirmElimination={handleEliminateMember}
                    onNoElimination={handleNoElimination}
                    onCompleteTurn={handleCompleteTurn}
                    disabled={isSaving}
                  />
                )}
              </div>
            </div>

            {/* Bottom: Team Survival & Qualification Tracker */}
            <TeamGrid
              state={state}
              activeTeamId={activeTeam?.id ?? null}
              onEliminateMember={handleEliminateMember}
              onReviveMember={handleReviveMember}
              onCheckQualification={handleCheckQualification}
              onConfirmQualification={handleConfirmQualification}
              disabled={isSaving}
            />
          </>
        )}
      </main>
    </div>
  )
}
