import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { Round2Dashboard } from '../Round2Dashboard'
import { createInitialTeams, pickNextQuestion } from '../useRound2State'
import { timerAudio } from '../../dashboard/timer-audio'

describe('Round 2 Bidding & Points Arena', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  afterEach(() => {
    act(() => {
      vi.runOnlyPendingTimers()
    })
    vi.useRealTimers()
    cleanup()
    localStorage.clear()
  })

  it('1. Initializes with 5 teams, each starting with 1,000 points baseline', () => {
    const teams = createInitialTeams()
    expect(teams).toHaveLength(5)
    teams.forEach((team) => {
      expect(team.score).toBe(1000)
      expect(team.currentBid).toBe(0)
      expect(team.chosenOption).toBeNull()
    })
  })

  it('2. Bidding is done before displaying question, then host displays question with options as in round 1 with timer', () => {
    const q = pickNextQuestion([])
    expect(q).not.toBeNull()
    expect(q?.options).toHaveLength(4)
    expect(['A', 'B', 'C', 'D']).toContain(q?.correctOption)

    render(<Round2Dashboard initialRosterConfig={false} />)

    // Check header
    expect(screen.getByText(/Round 2: Bidding Arena/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Question #1/i).length).toBeGreaterThan(0)

    // Step 1: Bidding is active before displaying question (question text & options are hidden)
    expect(screen.getByText(/Bidding Phase \(Confidential \/ Hidden\)/i)).toBeInTheDocument()
    expect(screen.queryByText('30s')).not.toBeInTheDocument()

    // Step 2: Host clicks Display Question & Start Timer
    const displayBtn = screen.getByRole('button', { name: /display question & start timer/i })
    expect(displayBtn).toBeInTheDocument()
    fireEvent.click(displayBtn)

    // Step 3: Question is revealed WITH options A, B, C, D and Timer (Round 1 style, without SOLVING TIME or seconds remaining)
    expect(screen.getByText('30s')).toBeInTheDocument()
    expect(screen.queryByText(/SOLVING TIME/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/seconds remaining/i)).not.toBeInTheDocument()
    expect(screen.getAllByText('A').length).toBeGreaterThan(0)
    expect(screen.getAllByText('B').length).toBeGreaterThan(0)
    expect(screen.getAllByText('C').length).toBeGreaterThan(0)
    expect(screen.getAllByText('D').length).toBeGreaterThan(0)

    // Step 4: Advance to Answer Entry
    const skipBtn = screen.getByRole('button', { name: /time up \/ enter answers now/i })
    fireEvent.click(skipBtn)
    expect(screen.getByText(/Select Option Chosen by Each Team/i)).toBeInTheDocument()
  })

  it('3. Full Game Loop: Bid before question -> Display Question with Options & Timer -> Time Up -> Choose Options -> Lock Answers (Green for Correct, Red for Wrong, +/- Points) -> Leaderboard -> Continue', () => {
    render(<Round2Dashboard initialRosterConfig={false} />)

    // Step 1: Bidding phase before displaying question
    expect(screen.getByText(/Bidding Phase/i)).toBeInTheDocument()

    // Enter bids for teams using preset buttons
    const plus100Btns = screen.getAllByRole('button', { name: /\+100/i })
    expect(plus100Btns.length).toBe(5)

    // Team 1 bids 200 (two +100 clicks)
    fireEvent.click(plus100Btns[0]!)
    fireEvent.click(plus100Btns[0]!)

    // Team 2 bids 100
    fireEvent.click(plus100Btns[1]!)

    // Step 2: Host clicks Display Question & Start Timer (Options A, B, C, D displayed)
    const displayBtn = screen.getByRole('button', { name: /display question & start timer/i })
    fireEvent.click(displayBtn)

    expect(screen.getByText('30s')).toBeInTheDocument()
    expect(screen.queryByText(/SOLVING TIME/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/seconds remaining/i)).not.toBeInTheDocument()
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.getByText('D')).toBeInTheDocument()

    // Step 3: Advance to Answer Entry when time is up
    const skipBtn = screen.getByRole('button', { name: /time up \/ enter answers now/i })
    fireEvent.click(skipBtn)

    expect(screen.getByText(/Select Option Chosen by Each Team/i)).toBeInTheDocument()

    // Reveal correct key to know what to pick for testing
    const revealBtn = screen.getByRole('button', { name: /reveal correct key/i })
    fireEvent.click(revealBtn)

    const correctMatch = screen.getByText(/Correct Answer: [ABCD]/i)
    const correctLetter = correctMatch.textContent?.slice(-1) as 'A' | 'B' | 'C' | 'D'
    const wrongLetter = correctLetter === 'A' ? 'B' : 'A'

    // Get all option buttons for teams: Team 1 picks CORRECT, others pick WRONG
    const correctButtons = screen.getAllByRole('button', { name: new RegExp(`^${correctLetter}$`) })
    const wrongButtons = screen.getAllByRole('button', { name: new RegExp(`^${wrongLetter}$`) })

    // Team 1 picks correct
    fireEvent.click(correctButtons[0]!)
    // Team 2 picks wrong
    fireEvent.click(wrongButtons[1]!)
    // Team 3, 4, 5 pick wrong
    fireEvent.click(wrongButtons[2]!)
    fireEvent.click(wrongButtons[3]!)
    fireEvent.click(wrongButtons[4]!)

    // Verify that during selection, outcome (correct/wrong delta) is NOT revealed prematurely
    expect(screen.queryByText(/\+200 pts/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/-100 pts/i)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Recorded:/i)).toHaveLength(5)

    // Step 4: Lock Answers & Check Results
    const lockBtn = screen.getByRole('button', { name: /lock answers & check results/i })
    fireEvent.click(lockBtn)

    // Verify answers & score changes are revealed: correct highlights green (+200), wrong highlights red (-100)
    expect(screen.getAllByText(/\+200 pts/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/-100 pts/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/CORRECT ANSWER/i).length).toBeGreaterThan(0)

    // Step 5: Host clicks View Leaderboard
    const leaderboardBtn = screen.getByRole('button', { name: /view leaderboard/i })
    fireEvent.click(leaderboardBtn)

    // Phase is now LEADERBOARD
    expect(screen.getByText(/Round 2 Live Leaderboard/i)).toBeInTheDocument()

    // Team 1 score should be 1200 (1000 + 200)
    expect(screen.getByText('1,200')).toBeInTheDocument()
    // Team 2 score should be 900 (1000 - 100)
    expect(screen.getByText('900')).toBeInTheDocument()

    // Step 6: Continue to Next Question
    const nextQBtn = screen.getByRole('button', { name: /next question/i })
    fireEvent.click(nextQBtn)

    // Verify it moved to Question #2 with updated scores carried over and starts back at Bidding!
    expect(screen.getAllByText(/Question #2/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Bidding Phase/i)).toBeInTheDocument()
    expect(screen.getByText(/1,200/i)).toBeInTheDocument()
    expect(screen.getByText(/900/i)).toBeInTheDocument()
  })

  it('4. Reset Round 2 resets all 5 teams back to 1,000 points and round #1', () => {
    render(<Round2Dashboard initialRosterConfig={false} />)

    // Bid 500 for Team 1 on the initial bidding screen
    const plus500Btns = screen.getAllByRole('button', { name: /\+500/i })
    fireEvent.click(plus500Btns[0]!)

    // Click Reset with window.confirm mocked
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const resetBtn = screen.getByRole('button', { name: /reset/i })
    fireEvent.click(resetBtn)

    // After reset, it returns to the pre-round roster configuration screen
    expect(screen.getByText(/Configure 5 Team Names & Member Rosters/i)).toBeInTheDocument()
    expect(screen.getByText(/5 participating teams configured with 1,000 baseline points each/i)).toBeInTheDocument()

    // And starting Round 2 resumes at Question #1 with 1,000 points
    const startBtn = screen.getByRole('button', { name: /done • start round 2/i })
    fireEvent.click(startBtn)
    expect(screen.getAllByText(/Question #1/i).length).toBeGreaterThan(0)
    const balances = screen.getAllByText(/1,000/i)
    expect(balances.length).toBeGreaterThanOrEqual(5)
  })

  it('5. Leaderboard button in navbar opens the live leaderboard modal at any time and closes cleanly', () => {
    render(<Round2Dashboard initialRosterConfig={false} />)

    const lbBtn = screen.getByRole('button', { name: /leaderboard/i })
    expect(lbBtn).toBeInTheDocument()

    // Click Leaderboard button
    fireEvent.click(lbBtn)

    // Modal is opened
    expect(screen.getByText(/Current team standings \(Question #1\)/i)).toBeInTheDocument()

    // Close button
    const closeBtn = screen.getByRole('button', { name: /close/i })
    fireEvent.click(closeBtn)

    // Modal is closed
    expect(screen.queryByText(/Current team standings \(Question #1\)/i)).not.toBeInTheDocument()
  })

  it('6. Displaying the question enters full-screen presentation mode like Round 1', () => {
    render(<Round2Dashboard initialRosterConfig={false} />)

    // Before display, Full Screen toggle is available
    const fsBtn = screen.getByRole('button', { name: /full screen/i })
    expect(fsBtn).toBeInTheDocument()

    // Host clicks Display Question & Start Timer
    const displayBtn = screen.getByRole('button', { name: /display question/i })
    fireEvent.click(displayBtn)

    // Button now shows Exit Full Screen
    expect(screen.getByRole('button', { name: /exit full screen/i })).toBeInTheDocument()

    // Toggle back out of full screen
    const exitFsBtn = screen.getByRole('button', { name: /exit full screen/i })
    fireEvent.click(exitFsBtn)

    expect(screen.getByRole('button', { name: /full screen/i })).toBeInTheDocument()
  })

  it('7. Automatically collapses control strip when clicking outside', () => {
    render(<Round2Dashboard initialRosterConfig={false} />)

    // Expand controls
    const expandBtn = screen.getByRole('button', { name: /expand controls/i })
    fireEvent.click(expandBtn)

    // Control strip is expanded
    expect(screen.getByRole('button', { name: /collapse controls/i })).toBeInTheDocument()

    // Clicking anywhere outside the control strip
    act(() => {
      fireEvent.mouseDown(document.body)
    })

    // Control strip is automatically collapsed
    expect(screen.getByRole('button', { name: /expand controls/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /collapse controls/i })).not.toBeInTheDocument()
  })

  it('8. Allows entering team name and all 4 member names before starting Round 2, which are displayed and used during play', () => {
    render(<Round2Dashboard />)

    const editRosterBtn = screen.queryByRole('button', { name: /edit team names & member rosters/i })
    if (editRosterBtn) {
      fireEvent.click(editRosterBtn)
    }

    // Verify roster drawer opens
    expect(screen.getByText(/Configure 5 Team Names & Member Rosters/i)).toBeInTheDocument()

    // Edit Team 1 name and its 4 members
    const team1Input = screen.getByLabelText(/team 1 name/i)
    fireEvent.change(team1Input, { target: { value: 'CyberKnights' } })

    const m1Input = screen.getByLabelText(/team 1 member 1/i)
    fireEvent.change(m1Input, { target: { value: 'Alice' } })

    const m2Input = screen.getByLabelText(/team 1 member 2/i)
    fireEvent.change(m2Input, { target: { value: 'Bob' } })

    const m3Input = screen.getByLabelText(/team 1 member 3/i)
    fireEvent.change(m3Input, { target: { value: 'Charlie' } })

    const m4Input = screen.getByLabelText(/team 1 member 4/i)
    fireEvent.change(m4Input, { target: { value: 'Diana' } })

    // Close roster editor
    const doneBtn = screen.getByRole('button', { name: /done/i })
    fireEvent.click(doneBtn)

    // Verify CyberKnights appears on the bidding card (members removed from bidding card per requirements)
    expect(screen.getByText('CyberKnights')).toBeInTheDocument()

    // Host displays question & starts timer
    const displayBtn = screen.getByRole('button', { name: /display question/i })
    fireEvent.click(displayBtn)

    // Verify CyberKnights and its members appear in the locked bids strip during question solving
    expect(screen.getByText('CyberKnights')).toBeInTheDocument()
    expect(screen.getByText(/Alice, Bob, Charlie, Diana/i)).toBeInTheDocument()
  })

  it('9. Sound effects and 2-second Time is up popup trigger when timer expires in Round 2', () => {
    const tickSpy = vi.spyOn(timerAudio, 'tick')
    const buzzerSpy = vi.spyOn(timerAudio, 'playTimeUpBuzzer')

    render(<Round2Dashboard initialRosterConfig={false} />)

    // Host clicks Display Question & Start Timer
    const displayBtn = screen.getByRole('button', { name: /display question & start timer/i })
    fireEvent.click(displayBtn)

    // Advance timer by 26s (from 30s to 4s)
    act(() => {
      vi.advanceTimersByTime(26000)
    })

    // Verify audio countdown tick was triggered for final seconds
    expect(tickSpy).toHaveBeenCalled()

    // Advance timer to 0s
    act(() => {
      vi.advanceTimersByTime(4000)
    })

    // Buzzer should be sounded and popup displayed
    expect(buzzerSpy).toHaveBeenCalled()

    // Advance countdown: 2s -> 1s -> 0s -> transitions to Answer Entry
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    act(() => {
      vi.advanceTimersByTime(500)
    })

    // Popup closes and moves into Answer Entry
    expect(screen.queryByText(/Moving to Answer Entry in/i)).not.toBeInTheDocument()
    expect(screen.getByText(/Select Option Chosen by Each Team/i)).toBeInTheDocument()
  })

  it('10. Team is marked OUT in bidding if all members are eliminated; cannot bid, excluded from answers and placed at bottom of leaderboard', () => {
    // Setup qualified teams in localStorage with Team 1 having all 4 members eliminated
    localStorage.setItem(
      'lms4_round1_qualified_teams',
      JSON.stringify([
        {
          id: 'team-1',
          name: 'Eliminated Squad',
          members: ['Alpha', 'Beta', 'Gamma', 'Delta'],
          eliminatedMembers: ['Alpha', 'Beta', 'Gamma', 'Delta'],
        },
        {
          id: 'team-2',
          name: 'Active Squad',
          members: ['Member 1', 'Member 2', 'Member 3', 'Member 4'],
          eliminatedMembers: [],
        },
      ]),
    )

    render(<Round2Dashboard />)

    // Close initial roster drawer
    const doneBtn = screen.getByRole('button', { name: /done/i })
    fireEvent.click(doneBtn)

    // Verify Eliminated Squad is marked OUT with banner and revive button
    expect(screen.getByText(/Eliminated Squad/i)).toBeInTheDocument()
    expect(screen.getByText(/TEAM OUT/i)).toBeInTheDocument()
    expect(screen.getByText(/All members eliminated/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /revive team/i })).toBeInTheDocument()

    // Eliminated Squad has NO bid input; only 4 active teams have spinbuttons
    const allInputs = screen.getAllByRole('spinbutton') as HTMLInputElement[]
    expect(allInputs).toHaveLength(4)
    allInputs.forEach((inp) => {
      fireEvent.change(inp, { target: { value: '100' } })
    })

    // Host can proceed to display question because all ACTIVE teams entered bids
    const displayBtn = screen.getByRole('button', { name: /display question & start timer/i })
    expect(displayBtn).not.toBeDisabled()
    fireEvent.click(displayBtn)

    // Question solving screen: bottom strip displays OUT (No bid) for Eliminated Squad
    expect(screen.getByText(/OUT \(No bid\)/i)).toBeInTheDocument()

    // Move to Answer Entry
    const skipBtn = screen.getByRole('button', { name: /time up \/ enter answers now/i })
    fireEvent.click(skipBtn)

    // Answer entry screen: Eliminated Squad has NO option buttons (A, B, C, D)
    expect(screen.queryByLabelText(/option a for eliminated squad/i)).not.toBeInTheDocument()

    // Select option A for all active teams
    const activeOptionABtns = screen.getAllByRole('button', { name: /^A$/i })
    activeOptionABtns.forEach((btn) => fireEvent.click(btn))

    // Host locks answers without needing Eliminated Squad to enter an answer
    const lockBtn = screen.getByRole('button', { name: /lock answers & check results/i })
    expect(lockBtn).not.toBeDisabled()
    fireEvent.click(lockBtn)

    // Continue to leaderboard
    const continueBtn = screen.getByRole('button', { name: /view leaderboard/i })
    fireEvent.click(continueBtn)

    // Leaderboard shows OUT (Eliminated) tag for Eliminated Squad
    expect(screen.getByText(/OUT \(Eliminated\)/i)).toBeInTheDocument()
  })

  it('11. Teams with incorrect answers trigger Wheel Elimination in Round 2: spin wheel, select member, and confirm elimination', () => {
    render(<Round2Dashboard />)

    // Close initial roster drawer
    const doneBtn = screen.getByRole('button', { name: /done/i })
    fireEvent.click(doneBtn)

    // All 5 teams bid 100
    const plus100Btns = screen.getAllByRole('button', { name: /\+100/i })
    plus100Btns.forEach((btn) => fireEvent.click(btn))

    // Display question and advance to answer entry
    const displayBtn = screen.getByRole('button', { name: /display question & start timer/i })
    fireEvent.click(displayBtn)

    const skipBtn = screen.getByRole('button', { name: /time up \/ enter answers now/i })
    fireEvent.click(skipBtn)

    // Reveal correct key
    const revealBtn = screen.getByRole('button', { name: /reveal correct key/i })
    fireEvent.click(revealBtn)

    const correctMatch = screen.getByText(/Correct Answer: [ABCD]/i)
    const correctLetter = correctMatch.textContent?.slice(-1) as 'A' | 'B' | 'C' | 'D'
    const wrongLetter = correctLetter === 'A' ? 'B' : 'A'

    const correctButtons = screen.getAllByRole('button', { name: new RegExp(`^${correctLetter}$`) })
    const wrongButtons = screen.getAllByRole('button', { name: new RegExp(`^${wrongLetter}$`) })

    // Team 1 picks CORRECT, Team 2 picks WRONG, Teams 3, 4, 5 pick CORRECT
    fireEvent.click(correctButtons[0]!)
    fireEvent.click(wrongButtons[1]!)
    fireEvent.click(correctButtons[2]!)
    fireEvent.click(correctButtons[3]!)
    fireEvent.click(correctButtons[4]!)

    // Lock answers & check results
    const lockBtn = screen.getByRole('button', { name: /lock answers & check results/i })
    fireEvent.click(lockBtn)

    // Team 2 is incorrect -> "Spin Wheel" button is rendered
    const spinWheelButtons = screen.getAllByRole('button', { name: /spin wheel/i })
    expect(spinWheelButtons.length).toBeGreaterThan(0)

    // Click Spin Wheel to open the elimination wheel for Team 2
    act(() => {
      fireEvent.click(spinWheelButtons[0]!)
    })

    // WheelSection modal is now active in full screen
    expect(screen.getByText(/Round 2 Elimination Wheel • Team 2/i)).toBeInTheDocument()

    // Spin the wheel
    const startSpinBtn = screen.getByRole('button', { name: /spin the wheel/i })
    act(() => {
      fireEvent.click(startSpinBtn)
      vi.advanceTimersByTime(5000)
    })

    // Selected victim is displayed and confirm button is available
    const confirmBtn = screen.getByRole('button', { name: /confirm elimination/i })
    expect(confirmBtn).toBeInTheDocument()
    act(() => {
      fireEvent.click(confirmBtn)
    })

    // Member elimination is confirmed and recorded on Answer Sheet
    expect(screen.getAllByText(/Eliminated/i).length).toBeGreaterThan(0)

    // Proceed to leaderboard
    const leaderboardBtn = screen.getByRole('button', { name: /view leaderboard/i })
    fireEvent.click(leaderboardBtn)

    expect(screen.getByText(/Round 2 Live Leaderboard/i)).toBeInTheDocument()
  })

  it('12. Before start of Round 2, only the 5-team roster configuration is displayed in whole screen, with no dashboard header or bidding cards', () => {
    render(<Round2Dashboard />)

    // Verify only the roster configuration card is visible
    expect(screen.getByText(/Configure 5 Team Names & Member Rosters \(Round 2\)/i)).toBeInTheDocument()
    expect(screen.queryByText(/Round 2: Bidding Arena/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Bidding Phase \(Confidential \/ Hidden\)/i)).not.toBeInTheDocument()
    expect(screen.getByText(/5 participating teams configured with 1,000 baseline points each/i)).toBeInTheDocument()

    // 5 team cards with inputs exist
    expect(screen.getByLabelText(/Team 1 Name/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Team 5 Name/i)).toBeInTheDocument()

    // Clicking Done • Start Round 2 -> transitions into Round 2 full game mode
    const startBtn = screen.getByRole('button', { name: /done • start round 2/i })
    fireEvent.click(startBtn)

    expect(screen.getByText(/Bidding Phase \(Confidential \/ Hidden\)/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /display question & start timer/i })).toBeInTheDocument()
  })
})


