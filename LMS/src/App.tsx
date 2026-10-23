/**
 * Last Man Standing 4.0 — Main Application Router
 *
 * TantraFiesta '26 — Elevate, IIIT Nagpur
 *
 * Routes:
 * - / : Round 1 (Survivor & Wheel Elimination Dashboard)
 * - /round2 : Round 2 (Bidding Arena with 5 Qualified Teams & 1,000 Points Baseline)
 */

import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { OrganizerDashboard } from './dashboard'
import { Round2Dashboard } from './round2'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<OrganizerDashboard />} />
      <Route path="/round2" element={<Round2Dashboard />} />
      <Route path="*" element={<OrganizerDashboard />} />
    </Routes>
  )
}

export function App() {
  // Check hash or path on mount and popstate for robust routing
  const [isHashRound2, setIsHashRound2] = useState(() => {
    if (typeof window === 'undefined') return false
    return (
      window.location.hash.includes('round2') ||
      window.location.pathname === '/round2' ||
      window.location.pathname.startsWith('/round2/')
    )
  })

  useEffect(() => {
    const handleLocationChange = () => {
      setIsHashRound2(
        window.location.hash.includes('round2') ||
        window.location.pathname === '/round2' ||
        window.location.pathname.startsWith('/round2/'),
      )
    }
    window.addEventListener('hashchange', handleLocationChange)
    window.addEventListener('popstate', handleLocationChange)
    return () => {
      window.removeEventListener('hashchange', handleLocationChange)
      window.removeEventListener('popstate', handleLocationChange)
    }
  }, [])

  if (isHashRound2) {
    return <Round2Dashboard />
  }

  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}

export default App
