/**
 * Organizer Dashboard Component
 *
 * Primary command center for conducting Last Man Standing 4.0.
 * Light-themed, high-contrast, designed for live projector operation.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  ActionType,
  CardType,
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
import {
  parseQuestionCSV,
  type ParsedQuestion,
} from '../questions/csv-parser'
import {
  createQuestionBankState,
  loadQuestions,
  selectRandomQuestion,
  syncUsedQuestionsFromGameState,
  getRemainingQuestionCount,
  findQuestionById,
  type QuestionBankState,
} from '../questions/question-bank'
import { TimerDisplay } from './TimerDisplay'
import { QuestionViewer } from './QuestionViewer'
import { WheelSection } from './WheelSection'
import { CardSelector } from './CardSelector'
import { TeamGrid } from './TeamGrid'
import { EventHistoryLog } from './EventHistoryLog'

const QUESTION_BANK_STORAGE_KEY = 'lms_question_bank_csv'

function loadSavedQuestionBank(): QuestionBankState {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const savedCSV = window.localStorage.getItem(QUESTION_BANK_STORAGE_KEY)
      if (savedCSV) {
        const parseRes = parseQuestionCSV(savedCSV)
        if (parseRes.success) {
          return loadQuestions(parseRes.questions)
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  return createQuestionBankState()
}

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
  const [revision, setRevision] = useState<number>(0)
  const [bank, setBank] = useState<QuestionBankState>(() => loadSavedQuestionBank())

  const [detectedSavedGame, setDetectedSavedGame] = useState<SavedGameDetectedInfo | null>(null)
  const [isInitializing, setIsInitializing] = useState<boolean>(true)
  const [notification, setNotification] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [saveStatus, setSaveStatus] = useState<string>('Ready')

  const fileInputRef = useRef<HTMLInputElement>(null)
  const backupInputRef = useRef<HTMLInputElement>(null)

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
          // No saved game: automatically initialize clean 20-team session
          await handleStartNewGame(true)
        }
      } catch (err) {
        setNotification({
          type: 'error',
          message: `Storage initialization check failed: ${err instanceof Error ? err.message : String(err)}`,
        })
      } finally {
        setIsInitializing(false)
      }
    }

    checkStartup()
  }, [])

  // ─── Resume Game ──────────────────────────────────────────────────────────

  const handleResumeGame = async () => {
    try {
      setIsSaving(true)
      const res = await session.resumeGame()
      if (res.success) {
        setState(res.state)
        setRevision(res.revision)
        setDetectedSavedGame(null)
        setBank((prev) => syncUsedQuestionsFromGameState(prev, res.state))
        setNotification({
          type: 'success',
          message: `Resumed saved game at Turn ${res.state.currentTurn?.turnNumber ?? 0} (Revision ${res.revision}).`,
        })
      } else {
        setNotification({
          type: 'error',
          message: `Failed to resume game: ${res.error}`,
        })
      }
    } finally {
      setIsSaving(false)
    }
  }

  // ─── Start New Game ───────────────────────────────────────────────────────

  const handleStartNewGame = async (force = false) => {
    try {
      setIsSaving(true)
      const initial = createInitialState({ teamCount: 20, membersPerTeam: 4 })
      const res = await session.startNewGame(initial, { force })
      if (res.success) {
        setState(res.state)
        setRevision(res.revision)
        setDetectedSavedGame(null)
        // Reset question usage
        setBank((prev) => loadQuestions(prev.questions))
        setNotification({
          type: 'success',
          message: 'Initialized fresh 20-team game session (Round 1 ready).',
        })
      } else {
        setNotification({
          type: 'error',
          message: res.error,
        })
      }
    } finally {
      setIsSaving(false)
    }
  }

  // ─── Execute Engine Action Wrapper ────────────────────────────────────────

  const executeAction = useCallback(async (action: any): Promise<boolean> => {
    setIsSaving(true)
    setSaveStatus('Saving...')
    try {
      const res = await session.executeAction(action)
      if (res.success) {
        setState(res.state)
        setRevision(res.revision)
        setSaveStatus(`Saved (Rev ${res.revision})`)

        // Update bank used questions
        setBank((prev) => syncUsedQuestionsFromGameState(prev, res.state))

        if (res.warnings && res.warnings.length > 0) {
          setNotification({ type: 'warning', message: res.warnings[0]! })
        }
        return true
      } else {
        setNotification({
          type: 'error',
          message: `Action rejected: ${res.error || res.engineErrors?.join(', ')}`,
        })
        setSaveStatus('Action rejected')
        return false
      }
    } catch (err) {
      setNotification({
        type: 'error',
        message: `Persistence error: ${err instanceof Error ? err.message : String(err)}`,
      })
      setSaveStatus('Error saving')
      return false
    } finally {
      setIsSaving(false)
    }
  }, [session])

  // ─── Question Bank CSV Upload ─────────────────────────────────────────────

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) return

      const parseRes = parseQuestionCSV(text)
      if (parseRes.success) {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(QUESTION_BANK_STORAGE_KEY, text)
          }
        } catch {
          // Ignore storage quota error
        }
        const newBank = loadQuestions(parseRes.questions)
        const synced = state ? syncUsedQuestionsFromGameState(newBank, state) : newBank
        setBank(synced)
        setNotification({
          type: 'success',
          message: `Successfully loaded ${parseRes.validRows} questions from "${file.name}".`,
        })
      } else {
        const errorMsg = parseRes.errors.slice(0, 3).map((err) => `Row ${err.row}: ${err.message}`).join(' | ')
        setNotification({
          type: 'error',
          message: `CSV parsing failed. ${errorMsg}`,
        })
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  // ─── Backup Export / Import ───────────────────────────────────────────────

  const handleExportBackup = async () => {
    try {
      const envelope = await session.exportBackup()
      const jsonStr = JSON.stringify(envelope, null, 2)
      const blob = new Blob([jsonStr], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `lms_backup_${state?.gameId ?? 'game'}_rev${revision}.json`
      a.click()
      URL.revokeObjectURL(url)
      setNotification({ type: 'success', message: 'Game backup downloaded successfully.' })
    } catch (err) {
      setNotification({ type: 'error', message: `Export failed: ${String(err)}` })
    }
  }

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = async (event) => {
      const text = event.target?.result as string
      if (!text) return

      try {
        const res = await session.importBackup(text)
        if (res.success) {
          setState(res.state)
          setRevision(res.revision)
          setNotification({
            type: 'success',
            message: `Backup restored successfully (Revision ${res.revision}).`,
          })
        } else {
          setNotification({ type: 'error', message: `Import rejected: ${res.error}` })
        }
      } catch (err) {
        setNotification({ type: 'error', message: `Import error: ${String(err)}` })
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  // ─── Turn & Auto Question Workflow ────────────────────────────────────────

  const currentTurn = state?.currentTurn ?? null
  const activeTeam: Team | null = currentTurn && state
    ? (state.teams.find((t) => t.id === currentTurn.activeTeamId) ?? null)
    : null

  const assignedQuestion: ParsedQuestion | null = currentTurn?.currentQuestionId
    ? findQuestionById(bank, currentTurn.currentQuestionId as QuestionId)
    : null

  // Auto assign question when turn starts without one
  useEffect(() => {
    if (!state || state.phase !== GamePhase.Round1 || !currentTurn) return

    if (currentTurn.phase === TurnPhase.PreQuestion && !currentTurn.currentQuestionId) {
      const selection = selectRandomQuestion(bank)
      if (selection.success) {
        executeAction({
          type: ActionType.AssignQuestion,
          questionId: selection.question.id,
          timestamp: new Date().toISOString(),
        })
      } else {
        setNotification({
          type: 'warning',
          message: selection.error,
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

  const handleSubmitAndJudge = async (answerText: string, isCorrect: boolean) => {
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

  const handleEliminateMember = (memberId: string) => {
    executeAction({
      type: ActionType.EliminateMember,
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

  const handlePlayCard = (params: {
    cardType: CardType
    sourceTeamId: TeamId
    targetTeamId?: TeamId
    selectedMemberId?: MemberId
    choice?: string
  }) => {
    executeAction({
      type: ActionType.PlayCard,
      ...params,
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
        <div className="max-w-md w-full bg-white p-6 rounded-lg border border-slate-300 shadow-md">
          <h2 className="text-xl font-bold text-slate-900 mb-2">Saved Game Session Detected</h2>
          <p className="text-sm text-slate-600 mb-4">
            An existing game session was found in local storage with{' '}
            <strong>{detectedSavedGame.aliveTeamsCount ?? 20} teams remaining</strong> at Revision {detectedSavedGame.revision}.
          </p>
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleResumeGame}
              className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded transition-colors shadow-sm"
            >
              Resume Saved Game
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Are you certain? Overwriting will permanently discard the saved game.')) {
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

          {/* Status & Utility Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-500 px-2 py-1 rounded bg-slate-100 border border-slate-200">
              {saveStatus}
            </span>

            {/* CSV File Input */}
            <input
              type="file"
              ref={fileInputRef}
              accept=".csv"
              onChange={handleCSVUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded shadow-xs transition-colors"
            >
              Upload Questions CSV
            </button>

            {/* Backup Input */}
            <input
              type="file"
              ref={backupInputRef}
              accept=".json"
              onChange={handleImportBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportBackup}
              className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded shadow-xs transition-colors"
            >
              Export Backup
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded shadow-xs transition-colors"
            >
              Import Backup
            </button>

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

        {/* Global Game Status Ribbon */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-1.5 text-xs text-slate-600 flex flex-wrap items-center justify-between max-w-7xl mx-auto">
          <div className="flex items-center gap-4">
            <span>
              Phase: <strong className="text-slate-900 uppercase">{state.phase}</strong>
            </span>
            <span>
              Turn: <strong className="text-slate-900">{currentTurn?.turnNumber ?? 0}</strong>
            </span>
            <span>
              Turn Phase: <strong className="text-slate-900 uppercase">{currentTurn?.phase.replace('_', ' ') ?? 'None'}</strong>
            </span>
            <span>
              Active Team: <strong className="text-slate-900">{activeTeam?.name ?? 'None'}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              Questions Bank: <strong className="text-indigo-700">{remainingQuestions} unused</strong> / {bank.questions.length} loaded
            </span>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Alerts / Notifications */}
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

        {/* Empty Question Bank Notice */}
        {bank.questions.length === 0 && (
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 text-sm flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div>
              <strong className="block text-amber-950 font-bold mb-0.5">Question Bank Not Loaded</strong>
              <span className="text-xs text-amber-800">
                Please upload your question bank file (e.g. <code>LMS_4.0_Testing_Question_Bank.csv</code>) using the button to enable automatic question selection.
              </span>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-semibold text-xs rounded shadow-xs transition-colors"
            >
              Upload Questions CSV
            </button>
          </div>
        )}

        {/* Phase Start Banner */}
        {state.phase === GamePhase.Setup && (
          <div className="p-6 bg-white border border-slate-200 rounded-lg text-center shadow-sm">
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Event Setup Phase</h2>
            <p className="text-slate-600 text-sm max-w-lg mx-auto mb-4">
              All 20 teams (4 members each) are initialized and ready in the engine.
              Click below to officially start Round 1.
            </p>
            <button
              type="button"
              onClick={handleStartGame}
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
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Current Turn Control:
                </span>
                {activeTeam ? (
                  <span className="text-base font-bold text-slate-900">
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
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded shadow-sm transition-colors"
                  >
                    Start Next Team Turn
                  </button>
                )}

                {isTurnActive && (
                  <button
                    type="button"
                    onClick={handleCompleteTurn}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs rounded transition-colors"
                  >
                    Complete Turn
                  </button>
                )}
              </div>
            </div>

            {/* Center Grid: Left = Question & Wheel & Timer; Right = Power Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Question & Timer Area (2 Columns wide) */}
              <div className="lg:col-span-2 space-y-6">
                {currentTurn && (
                  <TimerDisplay
                    timer={currentTurn.timer}
                    onStart={handleStartTimer}
                    onPause={handlePauseTimer}
                    onResume={handleResumeTimer}
                    onExpire={handleExpireTimer}
                    disabled={isSaving}
                  />
                )}

                {/* Question Viewer */}
                <QuestionViewer
                  question={assignedQuestion}
                  turnPhase={currentTurn?.phase ?? TurnPhase.PreQuestion}
                  submittedAnswer={currentTurn?.submittedAnswer ?? null}
                  answerJudgment={currentTurn?.answerJudgment ?? null}
                  onSubmitAndJudge={handleSubmitAndJudge}
                  disabled={isSaving}
                />

                {/* Spin the Wheel Section (shown on wrong answer or pending elimination) */}
                {isAnswerWrongOrElim && (
                  <WheelSection
                    state={state}
                    activeTeam={activeTeam}
                    onConfirmElimination={handleEliminateMember}
                    disabled={isSaving}
                  />
                )}
              </div>

              {/* Right Column: Physical Power Cards & Log */}
              <div className="space-y-6">
                <CardSelector
                  state={state}
                  onPlayCard={handlePlayCard}
                  disabled={isSaving}
                />

                <EventHistoryLog events={state.eventHistory} />
              </div>
            </div>

            {/* Bottom: Team Survival & Qualification Tracker */}
            <TeamGrid
              state={state}
              activeTeamId={activeTeam?.id ?? null}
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
