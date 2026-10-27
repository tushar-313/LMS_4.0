/// <reference types="vitest/globals" />
import '@testing-library/jest-dom'
import 'fake-indexeddb/auto'

if (typeof window !== 'undefined') {
  let store: Record<string, string> = {}
  const storageMock = {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = String(value)
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      store = {}
    },
    get length() {
      return Object.keys(store).length
    },
    key: (index: number) => Object.keys(store)[index] ?? null,
  }
  Object.defineProperty(window, 'localStorage', {
    value: storageMock,
    writable: true,
  })
}

