import Dexie, { Table } from 'dexie'
import { IItem } from '@/models/item.model'
import { IBlogItem } from '@/models/blog.model'
import { IToeicAttempt, IToeicExam } from '@/models/toeic.model'
import { IReadingAttempt, IReadingTest } from '@/services/gemini/geminiReading.service'
import { ISpeakingSetDoc } from '@/models/speakingSet.model'
import { IFlashCard } from '@/models/flashCard.model'

export interface ISpeakingSetLocalDoc extends ISpeakingSetDoc {
  speakingSetId: string
}

export interface ISyncMeta {
  key: string
  value: any
}

export interface ICachedAudio {
  key: string // e.g. `${resolvedVoice}_${cleanText}`
  blob: Blob
  created_at: number
}

export interface IListeningHistoryItem {
  id?: number
  docId?: string
  uid?: string
  date: string // YYYY-MM-DD
  timestamp: number
  sentenceId: string
  sentenceOrigin: string
  userText?: string
  accuracy: number
  isPerfect: boolean
  sourceType: string
  voice?: string
  created_date?: number
  last_update?: number
}

export interface IErrorApiRequest {
  id: string
  url: string
  baseURL?: string
  method: string // GET, POST, PUT, DELETE, PATCH, etc.
  headers?: Record<string, any>
  params?: any
  body?: any
  status?: number
  statusText?: string
  errorMessage: string
  errorDetails?: any
  responseBody?: any
  timestamp: number
  retryCount: number
  lastRetryAt?: number
  lastStatus: 'failed' | 'success' | 'pending' | 'retrying'
  source?: 'axios' | 'fetch' | 'manual' | 'simulation'
}

export class EnmoryDatabase extends Dexie {
  items!: Table<IItem, string>
  blogs!: Table<IBlogItem, string>
  syncMeta!: Table<ISyncMeta, string>
  audioCache!: Table<ICachedAudio, string>
  listeningHistory!: Table<IListeningHistoryItem, number>
  errorApiRequests!: Table<IErrorApiRequest, string>
  toeicExams!: Table<IToeicExam, string>
  toeicAttempts!: Table<IToeicAttempt, string>
  readingTests!: Table<IReadingTest, string>
  readingAttempts!: Table<IReadingAttempt, string>
  speakingSets!: Table<ISpeakingSetLocalDoc, string>
  flashCards!: Table<IFlashCard, string>

  constructor() {
    super('EnmoryLocalDB')
    this.version(1).stores({
      items: 'id, uid, catId, level, created_date, last_update, *tags_lowercase',
      examples: 'id, uid, created_date, last_update',
      syncMeta: 'key',
    })
    this.version(2).stores({
      items: 'id, uid, catId, level, created_date, last_update, next_review_date, *tags_lowercase',
    })
    this.version(3).stores({
      audioCache: 'key, created_at',
      listeningHistory: '++id, date, timestamp, accuracy',
    })
    this.version(4).stores({
      tags: 'id, uid, value, value_lowercase, created_date, last_update',
    })
    this.version(5).stores({
      translationHistory: '++id, date, timestamp, accuracy, direction',
    })
    this.version(6).stores({
      tags: null,
      blogs: 'id, uid, created_date, last_update, *tags',
    })
    this.version(7).stores({
      examples: null,
    })
    this.version(8).stores({
      errorApiRequests: 'id, url, method, status, timestamp, lastStatus, source',
    })
    this.version(9).stores({
      translationHistory: null,
    })
    this.version(10).stores({
      listeningHistory: '++id, uid, docId, date, timestamp, accuracy',
    })
    this.version(11).stores({
      toeicExams: 'id, uid, createdAt, updatedAt, isSample',
      toeicAttempts: 'id, uid, examId, submittedAt',
    })
    this.version(12).stores({
      readingTests: 'id, uid, examType, createdAt, updatedAt',
      readingAttempts: 'id, uid, testId, createdAt',
    })
    this.version(13).stores({
      speakingSets:
        'speakingSetId, uid, targetType, targetId, isCompleted, added_date, last_update',
    })
    this.version(14).stores({
      flashCards: 'id, uid, docId, sourceItemId, isMastered, createdAt, updatedAt',
    })
  }
}

export const localDb = new EnmoryDatabase()
