import { IReadingAttempt, IReadingTest } from '@/services/gemini/geminiReading.service'

const TESTS_STORAGE_KEY = 'enmory_reading_tests_v1'
const ATTEMPTS_STORAGE_KEY = 'enmory_reading_attempts_v1'

export const loadReadingTests = (): IReadingTest[] => {
  try {
    const raw = localStorage.getItem(TESTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export const saveReadingTests = (tests: IReadingTest[]): void => {
  try {
    localStorage.setItem(TESTS_STORAGE_KEY, JSON.stringify(tests))
  } catch {
    // Ignore storage quota errors
  }
}

export const loadReadingAttempts = (): IReadingAttempt[] => {
  try {
    const raw = localStorage.getItem(ATTEMPTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export const saveReadingAttempts = (attempts: IReadingAttempt[]): void => {
  try {
    localStorage.setItem(ATTEMPTS_STORAGE_KEY, JSON.stringify(attempts))
  } catch {
    // Ignore storage quota errors
  }
}
