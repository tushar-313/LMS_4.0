import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { Round2Dashboard } from '../Round2Dashboard'
import { createInitialTeams, pickNextQuestion } from '../useRound2State'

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

  it('2. Question text is displayed with reading timer, then opens to enter bids, then reveals options with solving timer', () => {
    const q = pickNextQuestion([])
    expect(q).not.toBeNull()
    expect(q?.options).toHaveLength(4)
    expect(['A', 'B', 'C', 'D']).toContain(q?.correctOption)

    render(<Round2Dashboard />)

    // Check header
    expect(screen.getByText(/Round 2: Bidding Arena/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Question #1/i).length).toBeGreaterThan(0)

    // Question is initially hidden before host action
    const displayBtn = screen.getByRole('button', { name: /display question/i })
    expect(displayBtn).toBeInTheDocument()

    // Host clicks Display Question & Start Timer
    fireEvent.click(displayBtn)

    // Step 1: Question Reading Timer is running
    expect(screen.getByText(/Reading & Discussion Timer/i)).toBeInTheDocument()
    expect(screen.getByText(/seconds remaining/i)).toBeInTheDocument()
    // Options are NOT displayed yet during reading
    expect(screen.queryByText(/\[A\]/i)).not.toBeInTheDocument()

    // Step 2: Proceed to Enter Bids
    const enterBidsBtn = screen.getByRole('button', { name: /enter bids now/i })
    fireEvent.click(enterBidsBtn)
    expect(screen.getByText(/Enter Points Bid by Each Team/i)).toBeInTheDocument()

    // Step 3: Host starts Solving Timer -> Now options are revealed!
    const startSolvingBtn = screen.getByRole('button', { name: /start solving timer/i })
    fireEvent.click(startSolvingBtn)

    expect(screen.getByText(/seconds remaining/i)).toBeInTheDocument()
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.getByText('D')).toBeInTheDocument()
  })

  it('3. Full Game Loop: Display Question with Timer -> Screen Opens to Enter Bids -> Solving Timer (Options Revealed) -> Enter Options -> Submit & Update Scores -> Leaderboard -> Continue', () => {
    render(<Round2Dashboard />)

    // Step 1: Display Question with reading timer
    const displayBtn = screen.getByRole('button', { name: /display question/i })
    fireEvent.click(displayBtn)

    // Move to Enter Bids screen
    const enterBidsBtn = screen.getByRole('button', { name: /enter bids now/i })
    fireEvent.click(enterBidsBtn)

    // Step 2: Enter bids for teams using preset buttons
    const plus100Btns = screen.getAllByRole('button', { name: /\+100/i })
    expect(plus100Btns.length).toBe(5)

    // Team 1 bids 200 (two +100 clicks)
    fireEvent.click(plus100Btns[0]!)
    fireEvent.click(plus100Btns[0]!)

    // Team 2 bids 100
    fireEvent.click(plus100Btns[1]!)

    // Step 3: Start Solving Timer (Options Revealed)
    const startSolvingBtn = screen.getByRole('button', { name: /start solving timer/i })
    fireEvent.click(startSolvingBtn)

    // Phase is now SOLVING_TIMER
    expect(screen.getByText(/seconds remaining/i)).toBeInTheDocument()

    // Advance timer or skip to answer entry
    const skipBtn = screen.getByRole('button', { name: /time up \/ enter answers now/i })
    fireEvent.click(skipBtn)

    // Step 4: Phase is now ANSWER_ENTRY
    expect(screen.getByText(/Step 2: Enter Option Chosen by Each Team/i)).toBeInTheDocument()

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
    // It shows neutral recorded confirmation instead
    expect(screen.getAllByText(/Recorded:/i)).toHaveLength(5)

    // Step 5: Submit & Reveal Answers right on this screen
    const submitBtn = screen.getByRole('button', { name: /submit & reveal answers/i })
    fireEvent.click(submitBtn)

    // Verify answers & score changes are revealed inline on this screen!
    expect(screen.getAllByText(/\+200 pts/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/-100 pts/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/CORRECT ANSWER/i).length).toBeGreaterThan(0)

    // Host then clicks View Leaderboard
    const leaderboardBtn = screen.getByRole('button', { name: /view leaderboard/i })
    fireEvent.click(leaderboardBtn)

    // Phase is now LEADERBOARD
    expect(screen.getByText(/Round 2 Live Leaderboard/i)).toBeInTheDocument()

    // Team 1 score should be 1200 (1000 + 200)
    expect(screen.getByText('1,200')).toBeInTheDocument()
    // Team 2 score should be 900 (1000 - 100)
    expect(screen.getByText('900')).toBeInTheDocument()

    // Step 6: Continue to Next Question
    const nextQBtn = screen.getByRole('button', { name: /next question \(question #2\)/i })
    fireEvent.click(nextQBtn)

    // Verify it moved to Question #2 with updated scores carried over!
    expect(screen.getAllByText(/Question #2/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/1,200/i)).toBeInTheDocument()
    expect(screen.getByText(/900/i)).toBeInTheDocument()
  })

  it('4. Reset Round 2 resets all 5 teams back to 1,000 points and round #1', () => {
    render(<Round2Dashboard />)

    // Click Display Question then enter bids
    const displayBtn = screen.getByRole('button', { name: /display question/i })
    fireEvent.click(displayBtn)

    const enterBidsBtn = screen.getByRole('button', { name: /enter bids now/i })
    fireEvent.click(enterBidsBtn)

    // Bid 500 for Team 1
    const plus500Btns = screen.getAllByRole('button', { name: /\+500/i })
    fireEvent.click(plus500Btns[0]!)

    // Click Reset with window.confirm mocked
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const resetBtn = screen.getByRole('button', { name: /reset/i })
    fireEvent.click(resetBtn)

    // Scores are reset to initial 1,000
    expect(screen.getAllByText(/Question #1/i).length).toBeGreaterThan(0)
    const balances = screen.getAllByText(/1,000/i)
    expect(balances.length).toBeGreaterThanOrEqual(5)
  })

  it('5. Leaderboard button in navbar opens the live leaderboard modal at any time and closes cleanly', () => {
    render(<Round2Dashboard />)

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
    render(<Round2Dashboard />)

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
})
