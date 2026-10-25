/**
 * Core type definitions for Last Man Standing 4.0
 *
 * These types define the complete data model for the game engine.
 * They are framework-independent and must not reference React, DOM, or browser APIs.
 *
 * DESIGN PRINCIPLES:
 * - All IDs are branded string types for type safety
 * - Enums use string values for serialization and debugging
 * - State types are deeply readonly where practical
 * - Timestamps are ISO 8601 strings for serialization
 */

// ─── Branded ID Types ───────────────────────────────────────────────────────

/** Opaque branded type helper for compile-time ID safety */
type Brand<T, B extends string> = T & { readonly __brand: B }

export type TeamId = Brand<string, 'TeamId'>
export type MemberId = Brand<string, 'MemberId'>
export type QuestionId = Brand<string, 'QuestionId'>
export type EventId = Brand<string, 'EventId'>

/** ISO 8601 timestamp string */
export type Timestamp = string

// ─── Game Phase ─────────────────────────────────────────────────────────────

export enum GamePhase {
  /** Initial setup: teams created, questions loaded */
  Setup = 'setup',
  /** Round 1: live survival quiz with 20 teams → 5 qualifying teams */
  Round1 = 'round1',
  /** Transition between Round 1 and Tiles */
  Intermission = 'intermission',
  /** Final round: Tiles game with the 5 qualifying teams */
  Tiles = 'tiles',
  /** Game is finished */
  Finished = 'finished',
}

// ─── Member & Team ──────────────────────────────────────────────────────────

export enum MemberStatus {
  Active = 'active',
  Eliminated = 'eliminated',
  /** A member who was eliminated then revived (functionally active) */
  Revived = 'revived',
  /** Protected from elimination */
  Protected = 'protected',
}

export interface Member {
  readonly id: MemberId
  readonly name: string
  readonly teamId: TeamId
  status: MemberStatus
  /** Monotonic counter: how many times this member has been eliminated */
  eliminationCount: number
  /** Monotonic counter: how many times this member has been revived */
  revivalCount: number
}

export enum TeamStatus {
  /** Team is actively playing */
  Active = 'active',
  /** All members eliminated — team is out */
  Eliminated = 'eliminated',
  /** Team has qualified for the Tiles round (top 5) */
  Qualified = 'qualified',
}

export interface Team {
  readonly id: TeamId
  readonly name: string
  members: Member[]
  status: TeamStatus
}

// ─── Timer State ────────────────────────────────────────────────────────────

export enum TimerStatus {
  Inactive = 'inactive',
  Running = 'running',
  Paused = 'paused',
  Expired = 'expired',
}

export interface TimerState {
  status: TimerStatus
  /** Total duration in milliseconds for this timer instance */
  totalDurationMs: number
  /** Absolute timestamp (ms since epoch) when the timer will expire. Set when Running. */
  deadlineMs: number | null
  /** Remaining ms when paused. Used to recalculate deadline on resume. */
  remainingMs: number
  /** Base duration before modifiers (used for reset/reference) */
  baseDurationMs: number
  /** Applied modifiers for audit trail */
  modifiers: TimerModifier[]
}

export interface TimerModifier {
  readonly source: 'manual' | 'edit'
  readonly description: string
  /** Positive = added time, negative = reduced time */
  readonly deltaMs: number
}

// ─── Turn & Question Lifecycle ──────────────────────────────────────────────

export enum TurnPhase {
  /** Waiting to start the turn — question is hidden until displayed */
  PreQuestion = 'pre_question',
  /** Question has been revealed and timer is running */
  QuestionActive = 'question_active',
  /** Team submitted answer, awaiting organiser adjudication */
  AwaitingJudgment = 'awaiting_judgment',
  /** Answer judged correct */
  AnswerCorrect = 'answer_correct',
  /** Answer judged wrong — elimination pending */
  AnswerWrong = 'answer_wrong',
  /** Timer expired without answer */
  TimerExpired = 'timer_expired',
  /** Elimination wheel is ready to spin or member selected */
  EliminationPending = 'elimination_pending',
  /** Turn is complete */
  TurnComplete = 'turn_complete',
}

export interface TurnState {
  /** Monotonically increasing turn number */
  turnNumber: number
  /** Team whose turn it is */
  activeTeamId: TeamId
  /** Current phase within this turn */
  phase: TurnPhase
  /** Current question for this turn, if assigned */
  currentQuestionId: QuestionId | null
  /** Optional second question displayed on same screen */
  secondQuestionId?: QuestionId | null
  /** Whether the question has been displayed to the team */
  questionRevealed: boolean
  /** Whether a second chance question was used on this turn */
  secondChanceUsed?: boolean
  /** Timer state for this turn */
  timer: TimerState
  /** Team's answer text, if submitted */
  submittedAnswer: string | null
  /** Host's judgment: true = correct, false = wrong, null = not yet judged */
  answerJudgment: boolean | null
  /** History of judgments for questions answered on this turn */
  turnQuestionResults?: Array<{ questionId: QuestionId; isCorrect: boolean }>
  /** Whether this turn received a passed question from previous team */
  isPassedTurn?: boolean
  /** ID of the team who passed the question */
  passedFromTeamId?: TeamId | null
  /** Name of the team who passed the question */
  passedFromTeamName?: string | null
  /** ID of the passed question */
  passedQuestionId?: QuestionId | null
  /** ID of this team's own question */
  ownQuestionId?: QuestionId | null
  /** Which question is currently active on a passed turn (1 = passed, 2 = own) */
  activeQuestionIndex?: 1 | 2
  /** Recorded result for question 1 on passed turn */
  q1Result?: { answer: string; isCorrect: boolean } | null
  /** Recorded result for question 2 on passed turn */
  q2Result?: { answer: string; isCorrect: boolean } | null
}

// ─── Game Event History ─────────────────────────────────────────────────────

export interface GameEvent {
  readonly id: EventId
  readonly timestamp: Timestamp
  readonly turnNumber: number
  readonly type: GameEventType
  readonly payload: GameEventPayload
  /** Human-readable description */
  readonly description: string
}

export enum GameEventType {
  // Game lifecycle
  GameStarted = 'game_started',
  PhaseChanged = 'phase_changed',

  // Turn lifecycle
  TurnStarted = 'turn_started',
  TurnCompleted = 'turn_completed',
  TurnSkipped = 'turn_skipped',

  // Question lifecycle
  QuestionAssigned = 'question_assigned',
  QuestionRevealed = 'question_revealed',
  QuestionAnswered = 'question_answered',
  QuestionSkipped = 'question_skipped',
  QuestionPassed = 'question_passed',
  TurnPassed = 'turn_passed',
  QuestionCancelled = 'question_cancelled',
  SecondChanceGranted = 'second_chance_granted',

  // Timer
  TimerStarted = 'timer_started',
  TimerPaused = 'timer_paused',
  TimerResumed = 'timer_resumed',
  TimerExpired = 'timer_expired',
  TimerModified = 'timer_modified',

  // Member state
  MemberEliminated = 'member_eliminated',
  MemberRevived = 'member_revived',
  MemberProtected = 'member_protected',
  MemberProtectionExpired = 'member_protection_expired',

  // Team state
  TeamEliminated = 'team_eliminated',
  TeamQualified = 'team_qualified',

  // Wheel
  WheelSpun = 'wheel_spun',

  // Host actions
  HostOverride = 'host_override',
  HostCorrection = 'host_correction',
  NoEliminationApplied = 'no_elimination_applied',

  // System
  GlobalFiltersUpdated = 'global_filters_updated',
  StateBackupCreated = 'state_backup_created',
  StateRestored = 'state_restored',
}

export type GameEventPayload = Record<string, unknown>

// ─── Question Domain & Difficulty ───────────────────────────────────────────

export enum QuestionDomain {
  AIML = 'ai_ml',
  WebDev = 'web_dev',
  CPDSA = 'cp_dsa',
  Web3 = 'web3',
  TechTrivia = 'tech_trivia',
  Cybersecurity = 'cbs',
  CBS = 'cbs',
}

export enum QuestionDifficulty {
  Easy = 'easy',
  Medium = 'medium',
  Hard = 'hard',
}

export interface Question {
  readonly id: QuestionId
  readonly name: string
  readonly domain: QuestionDomain
  readonly difficulty: QuestionDifficulty
  readonly questionText: string
  readonly options: readonly string[]
  readonly correctAnswer: string
  readonly explanation: string
}

// ─── Complete Game State ────────────────────────────────────────────────────

export interface GameState {
  /** Schema version for migration support */
  readonly schemaVersion: number
  /** Unique game instance ID */
  readonly gameId: string
  /** When this game was created */
  readonly createdAt: Timestamp
  /** Last time this state was persisted */
  lastPersistedAt: Timestamp

  /** Current game phase */
  phase: GamePhase
  /** Current turn state (null during Setup/Intermission/Finished) */
  currentTurn: TurnState | null

  /** All teams in the game */
  teams: Team[]
  /** Ordered list of team IDs representing the turn order */
  turnOrder: TeamId[]
  /** Index into turnOrder for the current/next team */
  turnOrderIndex: number

  /** Complete event history (append-only) */
  eventHistory: GameEvent[]

  /** Default timer duration in milliseconds */
  defaultTimerDurationMs: number

  /** Currently active global domain for question selection */
  activeDomain?: string
  /** Currently active global difficulty for question selection */
  activeDifficulty?: string

  /** Number of teams that must qualify to end Round 1 */
  qualificationTarget: number

  /** Pending passed question waiting to be received by next team */
  pendingPassedQuestionId?: QuestionId | null
  /** ID of the team who passed the question */
  pendingPassedFromTeamId?: TeamId | null
  /** Name of the team who passed the question */
  pendingPassedFromTeamName?: string | null

  /** Metadata about the question bank */
  questionBankStats: QuestionBankStats
}

export interface QuestionBankStats {
  totalQuestions: number
  availableByDomain: Record<QuestionDomain, number>
  availableByDifficulty: Record<QuestionDifficulty, number>
  consumedCount: number
  lowPoolThreshold: number
}

// ─── Actions ────────────────────────────────────────────────────────────────

export enum ActionType {
  // Setup
  InitializeGame = 'initialize_game',
  StartGame = 'start_game',
  ImportQuestions = 'import_questions',

  // Turn flow
  StartTurn = 'start_turn',
  AssignQuestion = 'assign_question',
  DisplayQuestion = 'display_question',
  DisplayTwoQuestions = 'display_two_questions',
  ChooseQuestion = 'choose_question',
  SkipQuestion = 'skip_question',
  PassQuestion = 'pass_question',
  ProceedToSecondQuestion = 'proceed_to_second_question',
  StartTimer = 'start_timer',
  PauseTimer = 'pause_timer',
  ResumeTimer = 'resume_timer',
  ExpireTimer = 'expire_timer',
  SetTimerDuration = 'set_timer_duration',
  AddTimerSeconds = 'add_timer_seconds',
  SubmitAnswer = 'submit_answer',
  JudgeAnswer = 'judge_answer',
  SecondChance = 'second_chance',
  NoElimination = 'no_elimination',
  CompleteTurn = 'complete_turn',

  // Elimination
  SpinWheel = 'spin_wheel',
  EliminateMember = 'eliminate_member',
  ReviveMember = 'revive_member',
  ProtectMember = 'protect_member',
  CheckQualification = 'check_qualification',
  ConfirmQualification = 'confirm_qualification',

  // Host
  SetGlobalQuestionFilters = 'set_global_question_filters',
  HostOverride = 'host_override',

  // Recovery
  CreateBackup = 'create_backup',
  RestoreBackup = 'restore_backup',
}

export interface BaseAction {
  readonly type: ActionType
  readonly timestamp: Timestamp
}

export interface ActionValidationResult {
  readonly valid: boolean
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
}

export interface ActionResult {
  readonly newState: GameState
  readonly events: readonly GameEvent[]
  readonly warnings: readonly string[]
}

// ─── Persistence ────────────────────────────────────────────────────────────

export interface PersistedGameData {
  readonly gameState: GameState
  readonly questions: Question[]
  readonly version: number
  readonly exportedAt: Timestamp
}

// ─── BroadcastChannel Messages ──────────────────────────────────────────────

export enum SyncMessageType {
  FullSync = 'full_sync',
  StateUpdate = 'state_update',
  TimerSync = 'timer_sync',
  RequestSync = 'request_sync',
  Heartbeat = 'heartbeat',
}

export interface SyncMessage {
  readonly type: SyncMessageType
  readonly timestamp: Timestamp
  readonly payload: unknown
}

// ─── Window Role ────────────────────────────────────────────────────────────

export enum WindowRole {
  Organizer = 'organizer',
  Audience = 'audience',
}
