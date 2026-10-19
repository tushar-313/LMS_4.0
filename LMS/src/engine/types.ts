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
export type CardInstanceId = Brand<string, 'CardInstanceId'>
export type EventId = Brand<string, 'EventId'>
export type EffectId = Brand<string, 'EffectId'>

/** ISO 8601 timestamp string */
export type Timestamp = string

// ─── Game Phase ─────────────────────────────────────────────────────────────

export enum GamePhase {
  /** Initial setup: teams created, questions imported, cards assigned */
  Setup = 'setup',
  /** Round 1: question-and-answer with power cards, 20 teams → 5 teams */
  Round1 = 'round1',
  /** Transition between Round 1 and Tiles */
  Intermission = 'intermission',
  /** Final round: Tiles game with the 5 qualifying teams, no power cards */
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
  /**
   * Protected from elimination for a specific scope.
   * The protection details (scope, expiry) are tracked via ActiveEffect.
   * A protected member is still considered "active" for gameplay purposes.
   */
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
  /** IDs of cards this team currently holds (not yet consumed) */
  cardInventory: CardInstanceId[]
  /** IDs of cards this team has consumed */
  consumedCards: CardInstanceId[]
}

// ─── Power Cards ────────────────────────────────────────────────────────────

export enum CardTier {
  Green = 'green',
  Blue = 'blue',
  Red = 'red',
}

/**
 * Canonical card type identifiers.
 * These map 1:1 to the 22 unique cards in the rulebook.
 */
export enum CardType {
  // Green Tier 1
  PassItOn = 'pass_it_on',
  ExtraTime = 'extra_time',
  Shield = 'shield',
  SkipOne = 'skip_one',
  ProtectOne = 'protect_one',
  Consultancy = 'consultancy',
  Sacrifice = 'sacrifice',
  DoubleShot = 'double_shot',

  // Blue Tier 2
  SecondChance = 'second_chance',
  ReviveLight = 'revive_light',
  TradeTheDead = 'trade_the_dead',
  Joker = 'joker',
  StealTime = 'steal_time',
  DoubleOrNothing = 'double_or_nothing',
  Momentum = 'momentum',
  Spy = 'spy',

  // Red Tier 3
  Interception = 'interception',
  TimeBomb = 'time_bomb',
  KnockKnock = 'knock_knock',
  Blackout = 'blackout',
  IronWall = 'iron_wall',
  TrickDemm = 'trick_demm',
}

/**
 * When a card can be activated relative to the question lifecycle.
 * Cards declare which windows they support; the engine validates against the current phase.
 */
export enum ActivationWindow {
  /** Before the question is revealed (e.g., SkipOne, Blackout) */
  BeforeQuestion = 'before_question',
  /** While the timer is running (e.g., ExtraTime, Consultancy) */
  DuringQuestion = 'during_question',
  /** After an incorrect answer, before elimination (e.g., Shield, SecondChance, Sacrifice) */
  AfterWrongAnswer = 'after_wrong_answer',
  /** After a correct answer (e.g., Momentum) */
  AfterCorrectAnswer = 'after_correct_answer',
  /** Reactive: in response to another team's event (e.g., Interception) */
  Reactive = 'reactive',
  /** Any time during the team's turn (e.g., Spy, Joker) */
  AnyTimeDuringTurn = 'any_time_during_turn',
}

/** Static card definition — shared metadata for a card type */
export interface CardDefinition {
  readonly type: CardType
  readonly tier: CardTier
  readonly name: string
  readonly description: string
  /** Official timing rule from the rulebook (e.g., 'When to play: before the question is read') */
  readonly timingRule: string
  /** Which activation windows this card supports */
  readonly activationWindows: readonly ActivationWindow[]
  /** Whether this card targets another team */
  readonly requiresTarget: boolean
  /** Whether this card requires selecting a specific member */
  readonly requiresMemberSelection: boolean
}

/** A specific card instance owned by a team */
export interface CardInstance {
  readonly id: CardInstanceId
  readonly cardType: CardType
  readonly tier: CardTier
  /** Team that currently owns this card */
  ownerTeamId: TeamId
  /** Original owner (relevant for Joker trades) */
  readonly originalOwnerTeamId: TeamId
  consumed: boolean
  /** Timestamp when consumed, if applicable */
  consumedAt: Timestamp | null
  /** The turn number when consumed */
  consumedAtTurn: number | null
}

// ─── Active Effects ─────────────────────────────────────────────────────────

/**
 * Represents a card effect that is currently active or pending resolution.
 * Effects can span multiple turns or resolve on a future event.
 */
export interface ActiveEffect {
  readonly id: EffectId
  readonly cardType: CardType
  readonly cardInstanceId: CardInstanceId
  /** Team that activated the card */
  readonly sourceTeamId: TeamId
  /** Team targeted by the effect, if applicable */
  readonly targetTeamId: TeamId | null
  /** Turn number when this effect was created */
  readonly createdAtTurn: number
  /**
   * Turn number when this effect expires (inclusive).
   * null = expires after the triggering event resolves.
   */
  readonly expiresAtTurn: number | null
  /** Current resolution status */
  status: EffectStatus
  /** Card-type-specific effect data */
  data: EffectData
}

export enum EffectStatus {
  /** Waiting for a trigger (e.g., StealTime waiting for target's next turn) */
  Pending = 'pending',
  /** Currently being resolved (e.g., DoubleShot mid-sequence) */
  InProgress = 'in_progress',
  /** Successfully completed */
  Resolved = 'resolved',
  /** Cancelled (e.g., by host override or Iron Wall immunity) */
  Cancelled = 'cancelled',
  /** Expired without triggering */
  Expired = 'expired',
}

/**
 * Union type for card-specific effect data.
 * Each card that creates a deferred or multi-step effect has its own shape.
 *
 * PROVISIONAL: Many of these will be refined once rule ambiguities are resolved.
 */
export type EffectData =
  | PassItOnEffect
  | StealTimeEffect
  | TimeBombEffect
  | IronWallEffect
  | MomentumEffect
  | DoubleShotEffect
  | BlackoutEffect
  | TrickDemmEffect
  | ProtectOneEffect
  | GenericEffect

export interface PassItOnEffect {
  readonly kind: 'pass_it_on'
  /** The question ID that was passed */
  passedQuestionId: QuestionId | null
  /** Team that must now answer the passed question in addition to their own */
  receivingTeamId: TeamId
}

export interface StealTimeEffect {
  readonly kind: 'steal_time'
  /** Target team gets 10s on their next question */
  targetReduced: boolean
  /** Source team gets 60s extra on their next question */
  sourceBonus: boolean
}

export interface TimeBombEffect {
  readonly kind: 'time_bomb'
  /** Target team's timer is halved on their next question */
  applied: boolean
}

export interface IronWallEffect {
  readonly kind: 'iron_wall'
  /** Number of rounds of immunity remaining */
  roundsRemaining: number
}

export interface MomentumEffect {
  readonly kind: 'momentum'
  /** How many consecutive correct answers achieved so far (need 2 after initial correct) */
  correctStreak: number
  /** Total correct answers needed after the initial trigger */
  readonly requiredStreak: number
}

export interface DoubleShotEffect {
  readonly kind: 'double_shot'
  /** Results of each question: null = not yet answered */
  results: [boolean | null, boolean | null]
}

export interface BlackoutEffect {
  readonly kind: 'blackout'
  /** The target team must answer their next question without discussion */
  applied: boolean
}

export interface TrickDemmEffect {
  readonly kind: 'trick_demm'
  /** Target gets harder question, source gets easier question */
  targetHarder: boolean
  sourceEasier: boolean
}

export interface ProtectOneEffect {
  readonly kind: 'protect_one'
  /** The member who is protected */
  protectedMemberId: MemberId
}

/** Fallback for effects that don't need additional data */
export interface GenericEffect {
  readonly kind: 'generic'
}

// ─── Questions ──────────────────────────────────────────────────────────────

export enum QuestionDomain {
  AIML = 'ai_ml',
  WebDev = 'web_dev',
  CPDSA = 'cp_dsa',
  Web3 = 'web3',
  TechTrivia = 'tech_trivia',
}

export enum QuestionDifficulty {
  Easy = 'easy',
  Medium = 'medium',
  Hard = 'hard',
}

export enum QuestionBank {
  Main = 'main',
  Reserve = 'reserve',
}

export enum QuestionStatus {
  /** Available for selection */
  Available = 'available',
  /** Currently displayed / in use */
  Active = 'active',
  /** Has been shown and answered (or skipped) — cannot be reused */
  Consumed = 'consumed',
  /** Reserved by the engine for a future effect (e.g., DoubleShot second question) */
  Reserved = 'reserved',
  /** Cancelled by host — treated as consumed for no-repeat purposes */
  Cancelled = 'cancelled',
}

export interface Question {
  readonly id: QuestionId
  readonly domain: QuestionDomain
  readonly difficulty: QuestionDifficulty
  readonly bank: QuestionBank
  /** The question text */
  readonly text: string
  /** The correct answer (never shown on audience display) */
  readonly correctAnswer: string
  /** Optional additional answer details for the host */
  readonly answerNotes: string | null
  /** Optional: multiple choice options, if applicable */
  readonly options: readonly string[] | null
  /** Round eligibility: which rounds can this question be used in */
  readonly eligibleRounds: readonly GamePhase[]
  status: QuestionStatus
  /** Turn number when this question was consumed, if applicable */
  consumedAtTurn: number | null
  /** Team that received this question, if applicable */
  assignedToTeamId: TeamId | null
}

// ─── Timer ──────────────────────────────────────────────────────────────────

export enum TimerStatus {
  /** No timer is currently active */
  Inactive = 'inactive',
  /** Timer is counting down */
  Running = 'running',
  /** Timer has been paused */
  Paused = 'paused',
  /** Timer has reached zero */
  Expired = 'expired',
}

/**
 * Deadline-based timer state.
 *
 * Instead of storing a decrementing counter, we store the absolute
 * deadline (Date.now() + remaining ms) so we can accurately recover
 * remaining time after page refreshes or tab suspensions.
 */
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
  readonly source: CardType | 'manual'
  readonly description: string
  /** Positive = added time, negative = reduced time */
  readonly deltaMs: number
}

// ─── Turn & Question Lifecycle ──────────────────────────────────────────────

export enum TurnPhase {
  /** Waiting to start the turn — cards can be played BeforeQuestion */
  PreQuestion = 'pre_question',
  /** Question has been revealed, timer is running */
  QuestionActive = 'question_active',
  /** Team has submitted an answer, awaiting host adjudication */
  AwaitingJudgment = 'awaiting_judgment',
  /** Answer was correct */
  AnswerCorrect = 'answer_correct',
  /** Answer was wrong — cards can be played AfterWrongAnswer, elimination pending */
  AnswerWrong = 'answer_wrong',
  /** Timer expired — host must adjudicate */
  TimerExpired = 'timer_expired',
  /** Elimination in progress (wheel spin or card override) */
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
  /** Card played this turn by the active team (one per team per question) */
  cardPlayedThisTurn: CardInstanceId | null
  /** Whether a card has already been played by the active team this turn */
  cardUsedThisTurn: boolean
  /** Timer state for this turn */
  timer: TimerState
  /** Team's answer text, if submitted */
  submittedAnswer: string | null
  /** Host's judgment: true = correct, false = wrong, null = not yet judged */
  answerJudgment: boolean | null
  /** Whether this turn involves any special constraints (e.g., answer alone) */
  constraints: TurnConstraints
}

export interface TurnConstraints {
  /** Team must answer without discussion (e.g., Blackout, DoubleOrNothing) */
  answerAlone: boolean
  /** Specific member who must answer alone, if applicable */
  soloMemberId: MemberId | null
  /** Timer duration override for this turn, if any */
  timerOverrideMs: number | null
}

// ─── Game Event History ─────────────────────────────────────────────────────

/**
 * An immutable record of something that happened in the game.
 * This is the audit trail and can be used for undo/replay analysis.
 */
export interface GameEvent {
  readonly id: EventId
  readonly timestamp: Timestamp
  readonly turnNumber: number
  readonly type: GameEventType
  readonly payload: GameEventPayload
  /** Human-readable description for the organizer's action log */
  readonly description: string
}

export enum GameEventType {
  // Game lifecycle
  GameStarted = 'game_started',
  PhaseChanged = 'phase_changed',

  // Turn lifecycle
  TurnStarted = 'turn_started',
  TurnCompleted = 'turn_completed',

  // Question lifecycle
  QuestionAssigned = 'question_assigned',
  QuestionAnswered = 'question_answered',
  QuestionSkipped = 'question_skipped',
  QuestionCancelled = 'question_cancelled',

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

  // Cards
  CardPlayed = 'card_played',
  CardEffectResolved = 'card_effect_resolved',
  CardEffectCancelled = 'card_effect_cancelled',
  CardTraded = 'card_traded',

  // Wheel
  WheelSpun = 'wheel_spun',

  // Host actions
  HostOverride = 'host_override',
  HostCorrection = 'host_correction',

  // System
  StateBackupCreated = 'state_backup_created',
  StateRestored = 'state_restored',
}

/**
 * Payload union — each event type has a corresponding payload shape.
 * For brevity in this foundational phase, we use a flexible record type.
 * Individual payload interfaces will be defined as each event handler is implemented.
 */
export type GameEventPayload = Record<string, unknown>

// ─── Complete Game State ────────────────────────────────────────────────────

/**
 * The complete, serializable game state.
 * This is what gets persisted to IndexedDB and synchronized via BroadcastChannel.
 */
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

  /** All card instances in the game */
  cards: CardInstance[]
  /** Currently active/pending effects */
  activeEffects: ActiveEffect[]

  /** Complete event history (append-only) */
  eventHistory: GameEvent[]

  /** Default timer duration in milliseconds */
  defaultTimerDurationMs: number

  /** Number of teams that must qualify to end Round 1 */
  qualificationTarget: number

  /** Metadata about the question bank (not the questions themselves — those are in the question store) */
  questionBankStats: QuestionBankStats
}

export interface QuestionBankStats {
  totalQuestions: number
  availableByDomain: Record<QuestionDomain, number>
  availableByDifficulty: Record<QuestionDifficulty, number>
  consumedCount: number
  /** Warning threshold: alert organizer when pool drops below this */
  lowPoolThreshold: number
}

// ─── Actions ────────────────────────────────────────────────────────────────

/**
 * Actions represent requests to change the game state.
 * The game engine validates actions before applying them.
 * This enables undo tracking, replay, and deterministic state transitions.
 *
 * Actions are tagged unions discriminated by the `type` field.
 * Full action definitions will be added as each subsystem is implemented.
 */

export enum ActionType {
  // Setup
  InitializeGame = 'initialize_game',
  StartGame = 'start_game',
  ImportQuestions = 'import_questions',

  // Turn flow
  StartTurn = 'start_turn',
  AssignQuestion = 'assign_question',
  StartTimer = 'start_timer',
  PauseTimer = 'pause_timer',
  ResumeTimer = 'resume_timer',
  ExpireTimer = 'expire_timer',
  SubmitAnswer = 'submit_answer',
  JudgeAnswer = 'judge_answer',
  CompleteTurn = 'complete_turn',

  // Elimination
  SpinWheel = 'spin_wheel',
  EliminateMember = 'eliminate_member',
  ReviveMember = 'revive_member',
  ProtectMember = 'protect_member',
  CheckQualification = 'check_qualification',
  ConfirmQualification = 'confirm_qualification',

  // Cards
  PlayCard = 'play_card',
  RejectCardPlay = 'reject_card_play',
  ResolveCardEffect = 'resolve_card_effect',

  // Host
  HostOverride = 'host_override',

  // Recovery
  CreateBackup = 'create_backup',
  RestoreBackup = 'restore_backup',
}

/**
 * Base action interface — all actions extend this.
 */
export interface BaseAction {
  readonly type: ActionType
  readonly timestamp: Timestamp
}

/**
 * Result of validating an action against the current state.
 */
export interface ActionValidationResult {
  readonly valid: boolean
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
}

/**
 * Result of applying an action — the new state plus generated events.
 */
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
  /** Full state sync (used on initial connect or recovery) */
  FullSync = 'full_sync',
  /** Incremental state update with new events */
  StateUpdate = 'state_update',
  /** Timer tick for audience display synchronization */
  TimerSync = 'timer_sync',
  /** Request the organizer window to send a full sync */
  RequestSync = 'request_sync',
  /** Heartbeat to detect stale connections */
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
