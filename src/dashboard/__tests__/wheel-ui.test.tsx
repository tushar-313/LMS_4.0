import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { WheelSection } from '../WheelSection'
import { createInitialState } from '../../engine/state-factory'
import type { GameState, Team } from '../../engine/types'

describe('WheelSection Graphical Spinning Wheel UI', () => {
  let sampleState: GameState
  let activeTeam: Team

  beforeEach(() => {
    vi.useFakeTimers()
    sampleState = createInitialState({
      teamCount: 2,
      membersPerTeam: 4,
    })
    activeTeam = sampleState.teams[0]!
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders all survived members names on the wheel slices', () => {
    const onConfirmElimination = vi.fn()
    const onNoElimination = vi.fn()
    const onCompleteTurn = vi.fn()

    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={onConfirmElimination}
        onNoElimination={onNoElimination}
        onCompleteTurn={onCompleteTurn}
      />,
    )

    // Verify all 4 members appear
    activeTeam.members.forEach((m) => {
      const el = screen.getAllByText(m.name)
      expect(el.length).toBeGreaterThan(0)
    })

    // "Spin the Wheel" button is visible
    expect(screen.getByRole('button', { name: /spin the wheel/i })).toBeDefined()
  })

  it('rotates for 5 seconds and displays the eliminated member', () => {
    const onConfirmElimination = vi.fn()
    const onNoElimination = vi.fn()
    const onCompleteTurn = vi.fn()

    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={onConfirmElimination}
        onNoElimination={onNoElimination}
        onCompleteTurn={onCompleteTurn}
      />,
    )

    const spinBtn = screen.getByRole('button', { name: /spin the wheel/i })
    fireEvent.click(spinBtn)

    // While spinning (at 1 second)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText(/spinning the wheel\.\.\. \(5s\)/i)).toBeDefined()

    // At 5 seconds (5000ms), finish timeout fires
    act(() => {
      vi.advanceTimersByTime(4000)
    })

    // The eliminated member is revealed in the result banner
    expect(screen.getByText(/wheel landed on — eliminated member:/i)).toBeDefined()
    expect(screen.getByRole('button', { name: /confirm elimination/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /spin again/i })).toBeDefined()

    // Confirm elimination triggers callback
    fireEvent.click(screen.getByRole('button', { name: /confirm elimination/i }))
    expect(onConfirmElimination).toHaveBeenCalledTimes(1)
  })

  it('allows spinning again if not satisfied with the result', () => {
    const onConfirmElimination = vi.fn()
    const onNoElimination = vi.fn()
    const onCompleteTurn = vi.fn()

    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={onConfirmElimination}
        onNoElimination={onNoElimination}
        onCompleteTurn={onCompleteTurn}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /spin the wheel/i }))
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    const spinAgainBtn = screen.getByRole('button', { name: /spin again/i })
    fireEvent.click(spinAgainBtn)

    // Should be spinning again
    expect(screen.getByText(/spinning the wheel\.\.\. \(5s\)/i)).toBeDefined()

    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText(/wheel landed on — eliminated member:/i)).toBeDefined()
  })

  it('automatically triggers onStartNextTurn when confirming elimination', async () => {
    const onConfirmElimination = vi.fn().mockResolvedValue(true)
    const onStartNextTurn = vi.fn()

    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={onConfirmElimination}
        onStartNextTurn={onStartNextTurn}
        onCompleteTurn={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /spin the wheel/i }))
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    const confirmBtn = screen.getByRole('button', { name: /confirm elimination/i })
    await act(async () => {
      fireEvent.click(confirmBtn)
    })

    expect(onConfirmElimination).toHaveBeenCalledTimes(1)
    expect(onStartNextTurn).toHaveBeenCalledTimes(1)
  })

  it('triggers boundary suspense tease where it arrives at boundary then drops to member in last milliseconds', () => {
    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={vi.fn()}
        onNoElimination={vi.fn()}
        onCompleteTurn={vi.fn()}
        defaultSuspenseMode="always"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /spin the wheel/i }))

    // At 4600ms, wheel is decelerating right on the boundary (still spinning, not yet landed)
    act(() => {
      vi.advanceTimersByTime(4600)
    })
    expect(screen.queryByText(/wheel landed on — eliminated member:/i)).toBeNull()

    // At 5000ms (in the very last milliseconds), it clicks over into the member's slice
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(screen.getByText(/wheel landed on — eliminated member:/i)).toBeDefined()
  })

  it('clicking No Elimination button invokes onNoElimination without dropping to dashboard', async () => {
    const onNoElimination = vi.fn().mockResolvedValue(true)
    const onStartNextTurn = vi.fn()
    const onToggleFullScreen = vi.fn()

    render(
      <WheelSection
        state={sampleState}
        activeTeam={activeTeam}
        isFullScreen={true}
        onConfirmElimination={vi.fn()}
        onNoElimination={onNoElimination}
        onStartNextTurn={onStartNextTurn}
        onCompleteTurn={vi.fn()}
        onToggleFullScreen={onToggleFullScreen}
        defaultControlsExpanded={true}
      />,
    )

    const noElimBtn = screen.getByRole('button', { name: /no elimination/i })
    await act(async () => {
      fireEvent.click(noElimBtn)
    })

    expect(onNoElimination).toHaveBeenCalledTimes(1)
    // Fullscreen should NOT be disabled to drop to dashboard
    expect(onToggleFullScreen).not.toHaveBeenCalledWith(false)
  })
})

