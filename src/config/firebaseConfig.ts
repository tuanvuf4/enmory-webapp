import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'
import { appConfig } from './appConfig'

// Initialize Firebase
export const app = initializeApp({ ...appConfig.firebase })

export const dbCollections = {
  users: 'users',
  items: 'items',
  tags: 'tags',
  iotd: 'iotd',
  articles: 'articles',
  blogs: 'articles',
  tracks: 'tracks',
  checklists: 'checklists',
  speakingSets: 'speaking_sets',
  flashCards: 'flash_cards',
  deleted_records: 'deleted_records',
  dictations: 'dictations',
  toeicExams: 'toeic_exams',
  toeicAttempts: 'toeic_attempts',
  readingTests: 'reading_tests',
  readingAttempts: 'reading_attempts',
}

// Get Firebase services
export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
