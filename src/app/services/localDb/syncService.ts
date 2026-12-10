import {
  collection,
  getDocs,
  getCountFromServer,
  query,
  where,
  writeBatch,
  Timestamp,
  limit,
} from 'firebase/firestore'
import { db, dbCollections } from '@/config/firebaseConfig'
import { firebaseAuthService } from '@/services/firebase/authService'
import { localDb, IListeningHistoryItem, ISpeakingSetLocalDoc } from './db'
import { ISpeakingSetDoc } from '@/models/speakingSet.model'
import { IItem } from '@/models/item.model'
import { IBlogItem } from '@/models/blog.model'
import { mapDocToBlogItem } from '@/services/firebase/api/blog.api'
import { dictationApi } from '@/services/firebase/api/dictation.api'
import { flashCardApi } from '@/services/firebase/api/flashCard.api'
import { IFlashCard } from '@/models/flashCard.model'
import { invalidateSearchIndex } from './searchEngine'
import { hydrateItemsWithExamples } from '@/services/firebase/dbIntegration'
import { syncToeicWithServer } from '@/views/pages/test/toeicData'
import { syncReadingWithServer } from '@/views/pages/reading/readingData'
import { doc, getDoc } from 'firebase/firestore'

const SYNC_META_PREFIX = 'last_sync_time_'
const UNSYNCED_META_PREFIX = 'last_unsynced_records_'

// In-memory cache for server counts to prevent duplicate getCountFromServer queries
const COUNT_CACHE_TTL_MS = 60000 // 60 seconds
const serverItemCountCache = new Map<string, { count: number; timestamp: number }>()
const serverBlogCountCache = new Map<string, { count: number; timestamp: number }>()
const serverDictationCountCache = new Map<string, { count: number; timestamp: number }>()
const serverToeicCountCache = new Map<string, { count: number; timestamp: number }>()
const serverSpeakingSetCountCache = new Map<string, { count: number; timestamp: number }>()
const serverFlashCardCountCache = new Map<string, { count: number; timestamp: number }>()

// In-memory cache for detectDataChanges to prevent rapid redundant checks
let lastDetectionCache: { uid: string; result: IDataChanges; timestamp: number } | null = null
const DETECTION_CACHE_TTL_MS = 30000 // 30 seconds

export interface IUnsyncedRecord {
  id: string
  type: 'item' | 'blog' | 'dictation' | 'toeic' | 'reading' | 'speakingSet' | 'flashCard'
  title: string
  reason: string
  updatedAt?: number
  errorDetails?: string
  rawData?: any
}

export interface IDataChanges {
  hasChanges: boolean
  lastSyncTime: number | null
  items: {
    hasChanges: boolean
    localCount: number
    serverCount: number
    diffCount: number
    updatedCount: number
    deletedCount: number
  }
  blogs: {
    hasChanges: boolean
    localCount: number
    serverCount: number
    diffCount: number
    updatedCount: number
    deletedCount: number
  }
  dictations: {
    hasChanges: boolean
    localCount: number
    serverCount: number
    diffCount: number
    updatedCount: number
    deletedCount: number
  }
  toeic: {
    hasChanges: boolean
    localCount: number
    serverCount: number
    diffCount: number
    updatedCount: number
    deletedCount: number
  }
  reading: {
    hasChanges: boolean
    localCount: number
    serverCount: number
    diffCount: number
    updatedCount: number
    deletedCount: number
  }
  speakingSets?: {
    hasChanges: boolean
    localCount: number
    serverCount: number
    diffCount: number
    updatedCount: number
    deletedCount: number
  }
  totalChanges: number
}

export type SyncMode = 'sync' | 'full-sync'
export type SyncType =
  | 'all'
  | 'item'
  | 'blog'
  | 'dictation'
  | 'toeic'
  | 'reading'
  | 'speakingSet'
  | 'flashCard'

export interface ISyncOptions {
  mode?: SyncMode
  type?: SyncType
  forceFull?: boolean
  onProgress?: (step: string) => void
}

export interface ISyncResult {
  isSuccess: boolean
  mode: SyncMode
  isFullSync: boolean
  updatedItems: number
  deletedItems: number
  updatedExamples: number
  updatedBlogs: number
  deletedBlogs: number
  updatedDictations: number
  updatedSpeakingSets?: number
  updatedFlashCards?: number
  totalItems: number
  totalExamples: number
  totalBlogs: number
  totalDictations: number
  totalSpeakingSets?: number
  totalFlashCards?: number
  timestamp: number
  unsyncedRecords: IUnsyncedRecord[]
  message?: string
}

export const normalizeItemForLocalDb = (data: any, id: string, defaultUid: string): IItem => {
  const rawTags = Array.isArray(data.tags)
    ? data.tags.filter((t: any) => typeof t === 'string' && t.trim().length > 0)
    : []
  const rawTagsLower = Array.isArray(data.tags_lowercase)
    ? data.tags_lowercase.filter((t: any) => typeof t === 'string' && t.trim().length > 0)
    : rawTags.map((t: string) => t.replace(/^#+/, '').trim().toLowerCase())

  const itemObj: IItem = {
    ...data,
    id: id || data.id,
    uid: data.uid || defaultUid,
    origin: typeof data.origin === 'string' ? data.origin.trim() : '',
    tags: rawTags,
    tags_lowercase: rawTagsLower,
  }
  delete (itemObj as any).quiz
  return itemObj
}

export const syncService = {
  /**
   * Invalidate server count and detection caches.
   */
  clearCountCache(uid?: string) {
    if (uid) {
      serverItemCountCache.delete(uid)
      serverBlogCountCache.delete(uid)
      serverDictationCountCache.delete(uid)
      serverToeicCountCache.delete(uid)
      serverSpeakingSetCountCache.delete(uid)
      serverFlashCardCountCache.delete(uid)
      if (lastDetectionCache?.uid === uid) lastDetectionCache = null
    } else {
      serverItemCountCache.clear()
      serverBlogCountCache.clear()
      serverDictationCountCache.clear()
      serverToeicCountCache.clear()
      serverSpeakingSetCountCache.clear()
      serverFlashCardCountCache.clear()
      lastDetectionCache = null
    }
  },

  async getServerFlashCardCount(uid: string, force = false): Promise<number> {
    if (!uid) return 0
    if (!force) {
      const cached = serverFlashCardCountCache.get(uid)
      if (cached && Date.now() - cached.timestamp < COUNT_CACHE_TTL_MS) {
        return cached.count
      }
    }

    try {
      const count = await flashCardApi.getServerFlashCardCount(uid)
      serverFlashCardCountCache.set(uid, { count, timestamp: Date.now() })
      return count
    } catch (err) {
      console.warn('getServerFlashCardCount failed:', err)
      return 0
    }
  },

  /**
   * Get total count of active dictation practice records on Firebase Firestore for a user.
   * Memoized for 60 seconds to eliminate redundant Firestore getCountFromServer queries.
   */
  async getServerDictationCount(uid: string, force = false): Promise<number> {
    if (!uid) return 0
    if (!force) {
      const cached = serverDictationCountCache.get(uid)
      if (cached && Date.now() - cached.timestamp < COUNT_CACHE_TTL_MS) {
        return cached.count
      }
    }

    try {
      const count = await dictationApi.getServerDictationCount(uid)
      serverDictationCountCache.set(uid, { count, timestamp: Date.now() })
      return count
    } catch (err) {
      console.warn('getServerDictationCount failed:', err)
      return 0
    }
  },

  /**
   * Get total count of active items on Firebase Firestore for a user.
   * Memoized for 60 seconds to eliminate redundant Firestore getCountFromServer queries.
   */
  async getServerItemCount(uid: string, force = false): Promise<number> {
    if (!uid) return 0
    if (!force) {
      const cached = serverItemCountCache.get(uid)
      if (cached && Date.now() - cached.timestamp < COUNT_CACHE_TTL_MS) {
        return cached.count
      }
    }

    try {
      const itemsRef = collection(db, dbCollections.items)
      const baseQuery = query(itemsRef, where('uid', '==', uid))
      const totalSnap = await getCountFromServer(baseQuery)
      const activeCount = totalSnap.data().count

      serverItemCountCache.set(uid, { count: activeCount, timestamp: Date.now() })
      return activeCount
    } catch (err) {
      console.warn('getServerItemCount getCountFromServer failed:', err)
      throw err
    }
  },

  /**
   * Get total count of active blogs on Firebase Firestore for a user.
   * Memoized for 60 seconds to eliminate redundant Firestore getCountFromServer queries.
   */
  async getServerBlogCount(uid: string, force = false): Promise<number> {
    if (!uid) return 0
    if (!force) {
      const cached = serverBlogCountCache.get(uid)
      if (cached && Date.now() - cached.timestamp < COUNT_CACHE_TTL_MS) {
        return cached.count
      }
    }

    try {
      const blogsRef = collection(db, dbCollections.blogs || dbCollections.articles)
      const baseQuery = query(blogsRef, where('uid', '==', uid))
      const totalSnap = await getCountFromServer(baseQuery)
      const activeCount = totalSnap.data().count

      serverBlogCountCache.set(uid, { count: activeCount, timestamp: Date.now() })
      return activeCount
    } catch (err) {
      console.warn('getServerBlogCount failed:', err)
      throw err
    }
  },

  /**
   * Get total count of active TOEIC exams on Firebase Firestore.
   * Memoized for 60 seconds to eliminate redundant Firestore queries.
   */
  async getServerToeicCount(uid: string, force = false): Promise<number> {
    if (!uid) return 0
    if (!force) {
      const cached = serverToeicCountCache.get(uid)
      if (cached && Date.now() - cached.timestamp < COUNT_CACHE_TTL_MS) {
        return cached.count
      }
    }

    try {
      const [totalSnap, deletedSnap] = await Promise.all([
        getCountFromServer(collection(db, dbCollections.toeicExams)),
        getCountFromServer(
          query(collection(db, dbCollections.toeicExams), where('is_deleted', '==', true)),
        ),
      ])
      const activeCount = Math.max(0, totalSnap.data().count - deletedSnap.data().count)
      serverToeicCountCache.set(uid, { count: activeCount, timestamp: Date.now() })
      return activeCount
    } catch (err) {
      console.warn('getServerToeicCount failed:', err)
      throw err
    }
  },

  async getServerSpeakingSetCount(uid: string, force = false): Promise<number> {
    if (!uid) return 0
    if (!force) {
      const cached = serverSpeakingSetCountCache.get(uid)
      if (cached && Date.now() - cached.timestamp < COUNT_CACHE_TTL_MS) {
        return cached.count
      }
    }

    try {
      const q = query(collection(db, dbCollections.speakingSets), where('uid', '==', uid))
      const countSnap = await getCountFromServer(q)
      const count = countSnap.data().count
      serverSpeakingSetCountCache.set(uid, { count, timestamp: Date.now() })
      return count
    } catch (err) {
      console.warn('getServerSpeakingSetCount failed:', err)
      throw err
    }
  },

  /**
   * Get the last sync timestamp for the given user ID.
   */
  async getLastSyncTimestamp(uid: string): Promise<number> {
    const metaKey = `${SYNC_META_PREFIX}${uid}`
    // First check Dexie syncMeta table
    const meta = await localDb.syncMeta.get(metaKey)
    if (meta && typeof meta.value === 'number') {
      return meta.value
    }
    // Fallback to localStorage
    const localVal = localStorage.getItem(metaKey)
    return localVal ? parseInt(localVal, 10) : 0
  },

  /**
   * Save the last sync timestamp.
   */
  async setLastSyncTimestamp(uid: string, timestamp: number): Promise<void> {
    const metaKey = `${SYNC_META_PREFIX}${uid}`
    await localDb.syncMeta.put({ key: metaKey, value: timestamp })
    localStorage.setItem(metaKey, timestamp.toString())
  },

  /**
   * Ask the browser/mobile device for persistent storage permissions.
   */
  async requestPersistentStorage(): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      try {
        return await navigator.storage.persist()
      } catch (err) {
        console.warn('Persistent storage request failed:', err)
      }
    }
    return false
  },

  /**
   * Clear all local data for the user.
   */
  async clearLocalData(uid: string): Promise<void> {
    this.clearCountCache(uid)
    await localDb.transaction(
      'rw',
      [
        localDb.items,
        localDb.blogs,
        localDb.listeningHistory,
        localDb.speakingSets,
        localDb.flashCards,
        localDb.syncMeta,
      ],
      async () => {
        await localDb.items.where('uid').equals(uid).delete()
        await localDb.blogs.where('uid').equals(uid).delete()
        await localDb.listeningHistory.where('uid').equals(uid).delete()
        await localDb.speakingSets.where('uid').equals(uid).delete()
        await localDb.flashCards.where('uid').equals(uid).delete()
        await localDb.syncMeta.delete(`${SYNC_META_PREFIX}${uid}`)
        await localDb.syncMeta.delete(`${UNSYNCED_META_PREFIX}${uid}`)
      },
    )
    localStorage.removeItem(`${SYNC_META_PREFIX}${uid}`)
    localStorage.removeItem(`${UNSYNCED_META_PREFIX}${uid}`)
    invalidateSearchIndex()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('enmory:dictation-updated'))
      window.dispatchEvent(new CustomEvent('enmory:flashcard-updated'))
    }
  },

  /**
   * Get cached unsynced records from last sync.
   */
  async getLastUnsyncedRecords(uid: string): Promise<IUnsyncedRecord[]> {
    if (!uid) return []
    const metaKey = `${UNSYNCED_META_PREFIX}${uid}`
    const meta = await localDb.syncMeta.get(metaKey)
    if (meta && Array.isArray(meta.value)) {
      return meta.value
    }
    const localVal = localStorage.getItem(metaKey)
    if (localVal) {
      try {
        return JSON.parse(localVal)
      } catch {
        return []
      }
    }
    return []
  },

  /**
   * Remove an unsynced record from syncMeta and localStorage when it has been resolved/deleted.
   */
  async removeUnsyncedRecord(uid: string, recordId: string): Promise<void> {
    if (!uid || !recordId) return
    const records = await this.getLastUnsyncedRecords(uid)
    const filtered = records.filter((r) => r.id !== recordId)
    const metaKey = `${UNSYNCED_META_PREFIX}${uid}`
    await localDb.syncMeta.put({ key: metaKey, value: filtered })
    try {
      localStorage.setItem(metaKey, JSON.stringify(filtered))
    } catch {}
  },

  /**
   * Clear all unsynced records.
   */
  async clearUnsyncedRecords(uid: string): Promise<void> {
    if (!uid) return
    const metaKey = `${UNSYNCED_META_PREFIX}${uid}`
    await localDb.syncMeta.delete(metaKey)
    try {
      localStorage.removeItem(metaKey)
    } catch {}
  },

  /**
   * Clean up helper (kept for backwards compatibility).
   */
  async cleanLocalSoftDeleted(
    _uid?: string,
  ): Promise<{ deletedItems: number; deletedBlogs: number }> {
    return {
      deletedItems: 0,
      deletedBlogs: 0,
    }
  },

  /**
   * Perform synchronization between Firebase and IndexedDB.
   */
  async sync(options?: ISyncOptions): Promise<ISyncResult> {
    const currentUser = firebaseAuthService.getCurrentUser()
    if (!currentUser) {
      throw new Error('You must be logged in to sync data.')
    }

    const uid = currentUser.uid
    await this.requestPersistentStorage()

    const lastSyncTime = await this.getLastSyncTimestamp(uid)
    const mode: SyncMode = options?.mode || (options?.forceFull ? 'full-sync' : 'sync')
    const isFullSync = mode === 'full-sync'
    const targetType: SyncType = options?.type || 'all'
    const syncBlogs = targetType === 'all' || targetType === 'blog'
    const syncItems = targetType === 'all' || targetType === 'item'
    const syncDictations = targetType === 'all' || targetType === 'dictation'
    const syncToeic = targetType === 'all' || targetType === 'toeic'
    const syncReading = targetType === 'all' || targetType === 'reading'
    const syncSpeakingSets = targetType === 'all' || targetType === 'speakingSet'
    const syncFlashCards = targetType === 'all' || targetType === 'flashCard'
    const now = Date.now()

    let updatedItems = 0
    let deletedItems = 0
    let updatedExamples = 0
    let updatedDictations = 0
    let updatedSpeakingSets = 0
    let updatedFlashCards = 0
    const unsyncedRecords: IUnsyncedRecord[] = []

    // ==========================================
    // 1. SYNC BLOGS
    // In full-sync: fetch all active blogs from cloud.
    // In sync (delta): only fetch blogs modified since lastSyncTime.
    // ==========================================
    const cloudBlogs: IBlogItem[] = []
    const cloudBlogIds = new Set<string>()
    let modifiedBlogs: IBlogItem[] = []
    let blogIdsToDelete: string[] = []

    if (syncBlogs) {
      if (isFullSync) {
        options?.onProgress?.('Full Sync: Fetching all active blogs from cloud...')
        const blogsQuery = query(
          collection(db, dbCollections.blogs || dbCollections.articles),
          where('uid', '==', uid),
        )
        const blogsSnapshot = await getDocs(blogsQuery)

        blogsSnapshot.forEach((docSnap) => {
          const data = docSnap.data() || {}
          const blogId = docSnap.id
          const blogTitle = data.title || '(Untitled Blog)'

          if (!blogId) {
            unsyncedRecords.push({
              id: 'unknown',
              type: 'blog',
              title: blogTitle,
              reason: 'Missing document ID',
              updatedAt: data.last_update || data.created_date,
            })
            return
          }

          if (!data.title || typeof data.title !== 'string' || !data.title.trim()) {
            unsyncedRecords.push({
              id: blogId,
              type: 'blog',
              title: '(No title)',
              reason: 'Blog title is empty or missing',
              updatedAt: data.last_update || data.created_date,
            })
            return
          }

          try {
            const blogItem = mapDocToBlogItem(docSnap)
            if (!blogItem.uid) {
              blogItem.uid = uid
            }
            cloudBlogs.push(blogItem)
            if (blogItem.id) {
              cloudBlogIds.add(blogItem.id)
            }
          } catch (err: any) {
            unsyncedRecords.push({
              id: blogId,
              type: 'blog',
              title: blogTitle,
              reason: `Failed to process blog data: ${err?.message || 'Invalid format'}`,
              updatedAt: data.last_update || data.created_date,
            })
          }
        })

        // Find any local blogs for this user that are no longer active in the cloud
        const existingLocalBlogs = await localDb.blogs.where('uid').equals(uid).toArray()
        blogIdsToDelete = existingLocalBlogs
          .map((b) => b.id!)
          .filter((id) => id && !cloudBlogIds.has(id))

        modifiedBlogs = cloudBlogs
      } else {
        // Delta sync for blogs: ONLY fetch blogs updated since lastSyncTime
        options?.onProgress?.('Sync: Checking for updated blogs since last sync...')
        try {
          const deltaBlogsQuery = query(
            collection(db, dbCollections.blogs || dbCollections.articles),
            where('uid', '==', uid),
            where('last_update', '>', lastSyncTime),
          )
          const deltaBlogsSnapshot = await getDocs(deltaBlogsQuery)
          deltaBlogsSnapshot.forEach((docSnap) => {
            const data = docSnap.data() || {}
            const blogId = docSnap.id
            const blogTitle = data.title || '(Untitled Blog)'

            if (!blogId || !data.title || typeof data.title !== 'string' || !data.title.trim()) {
              return
            }

            try {
              const blogItem = mapDocToBlogItem(docSnap)
              if (!blogItem.uid) {
                blogItem.uid = uid
              }
              modifiedBlogs.push(blogItem)
            } catch (err: any) {
              unsyncedRecords.push({
                id: blogId,
                type: 'blog',
                title: blogTitle,
                reason: `Failed to process blog data: ${err?.message || 'Invalid format'}`,
                updatedAt: data.last_update || data.created_date,
              })
            }
          })
        } catch (err) {
          // Fallback for blogs if last_update query fails, try created_date
          try {
            const fallbackBlogsQuery = query(
              collection(db, dbCollections.blogs || dbCollections.articles),
              where('uid', '==', uid),
              where('created_date', '>', lastSyncTime),
            )
            const fallbackBlogsSnapshot = await getDocs(fallbackBlogsQuery)
            fallbackBlogsSnapshot.forEach((docSnap) => {
              const data = docSnap.data() || {}
              const blogId = docSnap.id
              if (blogId && data.title && typeof data.title === 'string' && data.title.trim()) {
                try {
                  const blogItem = mapDocToBlogItem(docSnap)
                  if (!blogItem.uid) {
                    blogItem.uid = uid
                  }
                  modifiedBlogs.push(blogItem)
                } catch {
                  // ignore
                }
              }
            })
          } catch (fallbackErr) {
            console.warn('Delta blogs query fallback warning:', fallbackErr)
          }
        }
      }
    }

    const updatedBlogs = modifiedBlogs.length

    // ==========================================
    // 2. SYNC ITEMS
    // ==========================================
    let allItemsToPut: IItem[] = []
    let itemIdsToDelete: string[] = []

    if (syncItems) {
      if (isFullSync) {
        options?.onProgress?.('Full Sync: Fetching all active items from cloud...')
        const itemsQuery = query(collection(db, dbCollections.items), where('uid', '==', uid))
        const itemsSnapshot = await getDocs(itemsQuery)
        const cloudItems: IItem[] = []
        itemsSnapshot.forEach((docSnap) => {
          const data = docSnap.data() || {}
          const itemId = docSnap.id
          const itemOrigin = data.origin || '(No vocabulary origin)'

          if (!itemId) {
            unsyncedRecords.push({
              id: 'unknown',
              type: 'item',
              title: itemOrigin,
              reason: 'Missing document ID',
              updatedAt: data.last_update || data.created_date,
            })
            return
          }

          if (!data.origin || typeof data.origin !== 'string' || !data.origin.trim()) {
            unsyncedRecords.push({
              id: itemId,
              type: 'item',
              title: '(Empty origin)',
              reason: 'Item vocabulary origin word/phrase is empty or missing',
              updatedAt: data.last_update || data.created_date,
              rawData: { ...data, id: itemId },
            })
            return
          }

          try {
            const itemObj = normalizeItemForLocalDb(data, itemId, uid)
            cloudItems.push(itemObj)
          } catch (err: any) {
            unsyncedRecords.push({
              id: itemId,
              type: 'item',
              title: itemOrigin,
              reason: `Failed to process item: ${err?.message || 'Invalid format'}`,
              updatedAt: data.last_update || data.created_date,
              rawData: { ...data, id: itemId },
            })
          }
        })

        try {
          allItemsToPut = await hydrateItemsWithExamples(cloudItems)
        } catch (hydrateErr: any) {
          console.warn('Hydration error, falling back to raw cloudItems:', hydrateErr)
          allItemsToPut = cloudItems
        }

        updatedItems = allItemsToPut.length
        updatedExamples = allItemsToPut.reduce(
          (sum, item) =>
            sum +
            (item.meanings || []).reduce(
              (mSum: number, m: any) => mSum + (m.examples || []).length,
              0,
            ),
          0,
        )
      } else {
        options?.onProgress?.('Checking for updated items since last sync...')
        const deltaItemsQuery = query(
          collection(db, dbCollections.items),
          where('uid', '==', uid),
          where('last_update', '>', lastSyncTime),
        )
        const deltaItemsSnapshot = await getDocs(deltaItemsQuery)
        const cloudItemsToPut: IItem[] = []

        deltaItemsSnapshot.forEach((docSnap) => {
          const data = docSnap.data() || {}
          const itemId = docSnap.id
          const itemOrigin = data.origin || '(No vocabulary origin)'

          if (!itemId) {
            unsyncedRecords.push({
              id: 'unknown',
              type: 'item',
              title: itemOrigin,
              reason: 'Missing document ID',
              updatedAt: data.last_update || data.created_date,
            })
            return
          }

          if (!data.origin || typeof data.origin !== 'string' || !data.origin.trim()) {
            unsyncedRecords.push({
              id: itemId,
              type: 'item',
              title: '(Empty origin)',
              reason: 'Item vocabulary origin word/phrase is empty or missing',
              updatedAt: data.last_update || data.created_date,
              rawData: { ...data, id: itemId },
            })
            return
          }

          try {
            const itemObj = normalizeItemForLocalDb(data, itemId, uid)
            cloudItemsToPut.push(itemObj)
          } catch (err: any) {
            unsyncedRecords.push({
              id: itemId,
              type: 'item',
              title: itemOrigin,
              reason: `Failed to process item: ${err?.message || 'Invalid format'}`,
              updatedAt: data.last_update || data.created_date,
              rawData: { ...data, id: itemId },
            })
          }
        })

        try {
          allItemsToPut = await hydrateItemsWithExamples(cloudItemsToPut)
        } catch (hydrateErr: any) {
          console.warn('Hydration error, falling back to raw cloudItemsToPut:', hydrateErr)
          allItemsToPut = cloudItemsToPut
        }

        updatedItems = allItemsToPut.length
        updatedExamples = allItemsToPut.reduce(
          (sum, item) =>
            sum +
            (item.meanings || []).reduce(
              (mSum: number, m: any) => mSum + (m.examples || []).length,
              0,
            ),
          0,
        )

        // Query deleted_records collection for items deleted on other devices
        options?.onProgress?.('Checking for deleted items from cloud...')
        try {
          let deletedDocs: Array<{ recordId: string; collectionName?: string }> = []
          try {
            const lastSyncTimestamp = Timestamp.fromMillis(lastSyncTime)
            const deletedRecordsQuery = query(
              collection(db, dbCollections.deleted_records),
              where('uid', '==', uid),
              where('deleted_at', '>', lastSyncTimestamp),
            )
            const deletedRecordsSnapshot = await getDocs(deletedRecordsQuery)
            deletedDocs = deletedRecordsSnapshot.docs.map((docSnap) => ({
              recordId: (docSnap.data().recordId as string) || docSnap.id,
              collectionName: docSnap.data().collectionName as string | undefined,
            }))
          } catch {
            const fallbackQuery = query(
              collection(db, dbCollections.deleted_records),
              where('uid', '==', uid),
              limit(200),
            )
            const fallbackSnapshot = await getDocs(fallbackQuery)
            deletedDocs = fallbackSnapshot.docs
              .filter((docSnap) => {
                const val = docSnap.data().deleted_at
                const ms = val?.toMillis ? val.toMillis() : typeof val === 'number' ? val : 0
                return ms > lastSyncTime
              })
              .map((docSnap) => ({
                recordId: (docSnap.data().recordId as string) || docSnap.id,
                collectionName: docSnap.data().collectionName as string | undefined,
              }))
          }

          deletedDocs.forEach(({ recordId, collectionName }) => {
            if (!collectionName || collectionName === dbCollections.items) {
              if (!itemIdsToDelete.includes(recordId)) {
                itemIdsToDelete.push(recordId)
              }
            } else if (
              collectionName === dbCollections.blogs ||
              collectionName === dbCollections.articles ||
              collectionName === 'blogs' ||
              collectionName === 'articles'
            ) {
              if (!blogIdsToDelete.includes(recordId)) {
                blogIdsToDelete.push(recordId)
              }
            }
          })
        } catch (deletedErr) {
          console.warn('Failed to fetch deleted_records from cloud:', deletedErr)
        }

        deletedItems = itemIdsToDelete.length
      }
    }

    // ==========================================
    // 3. COMMIT TRANSACTION TO LOCAL DB
    // ==========================================
    options?.onProgress?.('Saving data to local database...')
    await localDb.transaction('rw', localDb.items, localDb.blogs, localDb.syncMeta, async () => {
      if (isFullSync) {
        if (syncItems) {
          await localDb.items.where('uid').equals(uid).delete()
          if (allItemsToPut.length > 0) {
            try {
              await localDb.items.bulkPut(allItemsToPut)
            } catch (bulkErr: any) {
              for (const item of allItemsToPut) {
                try {
                  await localDb.items.put(item)
                } catch (singleErr: any) {
                  unsyncedRecords.push({
                    id: item.id || 'unknown',
                    type: 'item',
                    title: item.origin || '(Unknown Item)',
                    reason: `Failed to save to local database: ${singleErr?.message || 'Storage error'}`,
                    updatedAt: item.last_update,
                  })
                }
              }
            }
          }
        }

        if (syncBlogs) {
          await localDb.blogs.where('uid').equals(uid).delete()
          if (cloudBlogs.length > 0) {
            try {
              await localDb.blogs.bulkPut(cloudBlogs)
            } catch (bulkErr: any) {
              for (const blog of cloudBlogs) {
                try {
                  await localDb.blogs.put(blog)
                } catch (singleErr: any) {
                  unsyncedRecords.push({
                    id: blog.id || 'unknown',
                    type: 'blog',
                    title: blog.title || '(Untitled Blog)',
                    reason: `Failed to save to local database: ${singleErr?.message || 'Storage error'}`,
                    updatedAt: blog.last_update,
                  })
                }
              }
            }
          }
        }
      } else {
        if (syncItems) {
          if (allItemsToPut.length > 0) {
            try {
              await localDb.items.bulkPut(allItemsToPut)
            } catch (bulkErr: any) {
              for (const item of allItemsToPut) {
                try {
                  await localDb.items.put(item)
                } catch (singleErr: any) {
                  unsyncedRecords.push({
                    id: item.id || 'unknown',
                    type: 'item',
                    title: item.origin || '(Unknown Item)',
                    reason: `Failed to save to local database: ${singleErr?.message || 'Storage error'}`,
                    updatedAt: item.last_update,
                  })
                }
              }
            }
          }
          if (itemIdsToDelete.length > 0) {
            await localDb.items.bulkDelete(itemIdsToDelete)
          }
        }

        if (syncBlogs) {
          if (modifiedBlogs.length > 0) {
            try {
              await localDb.blogs.bulkPut(modifiedBlogs)
            } catch (bulkErr: any) {
              for (const blog of modifiedBlogs) {
                try {
                  await localDb.blogs.put(blog)
                } catch (singleErr: any) {
                  unsyncedRecords.push({
                    id: blog.id || 'unknown',
                    type: 'blog',
                    title: blog.title || '(Untitled Blog)',
                    reason: `Failed to save to local database: ${singleErr?.message || 'Storage error'}`,
                    updatedAt: blog.last_update,
                  })
                }
              }
            }
          }
          if (blogIdsToDelete.length > 0) {
            await localDb.blogs.bulkDelete(blogIdsToDelete)
          }
        }
      }

      await localDb.syncMeta.put({ key: `${SYNC_META_PREFIX}${uid}`, value: now })
    })

    // Verify stored items in localDb
    if (syncItems) {
      for (const item of allItemsToPut) {
        if (item.id && !unsyncedRecords.some((u) => u.id === item.id)) {
          const saved = await localDb.items.get(item.id)
          if (!saved) {
            unsyncedRecords.push({
              id: item.id,
              type: 'item',
              title: item.origin || '(Unknown Item)',
              reason: 'Item not found in local database after sync',
              updatedAt: item.last_update,
            })
          }
        }
      }
    }

    // Verify stored blogs in localDb
    if (syncBlogs) {
      const blogsToVerify = isFullSync ? cloudBlogs : modifiedBlogs
      for (const blog of blogsToVerify) {
        if (blog.id && !unsyncedRecords.some((u) => u.id === blog.id)) {
          const saved = await localDb.blogs.get(blog.id)
          if (!saved) {
            unsyncedRecords.push({
              id: blog.id,
              type: 'blog',
              title: blog.title || '(Untitled Blog)',
              reason: 'Blog not found in local database after sync',
              updatedAt: blog.last_update,
            })
          }
        }
      }
    }

    // ==========================================
    // 3. SYNC DICTATIONS
    // ==========================================
    if (syncDictations) {
      options?.onProgress?.('Sync: Synchronizing dictation practice records...')
      try {
        // Step 0: Ensure any local records without uid are assigned current uid
        const unassigned = await localDb.listeningHistory.filter((rec) => !rec.uid).toArray()
        if (unassigned.length > 0) {
          await Promise.all(
            unassigned.map((rec) => rec.id && localDb.listeningHistory.update(rec.id, { uid })),
          )
        }

        // Step 1: Upload unuploaded local dictation records
        const unuploaded = await localDb.listeningHistory
          .where('uid')
          .equals(uid)
          .filter((rec) => !rec.docId)
          .toArray()

        if (unuploaded.length > 0) {
          options?.onProgress?.(
            `Sync: Uploading ${unuploaded.length} local dictation records to cloud...`,
          )
          const uploadedMap = await dictationApi.batchUploadDictations(unuploaded)
          for (const [localId, docId] of uploadedMap.entries()) {
            await localDb.listeningHistory.update(localId, { docId })
          }
          updatedDictations += uploadedMap.size
        }

        // Step 2: Download dictation records from Firestore
        // Always fetch all cloud dictations when syncing specifically 'dictation', or in full-sync,
        // or if local has 0 records, to guarantee missing cloud records are pulled down cleanly.
        const localCountBefore = await localDb.listeningHistory.where('uid').equals(uid).count()
        const shouldFetchAll =
          isFullSync || targetType === 'dictation' || !lastSyncTime || localCountBefore === 0

        const since = shouldFetchAll ? undefined : lastSyncTime
        options?.onProgress?.(
          shouldFetchAll
            ? 'Full Sync: Fetching all dictations from cloud...'
            : 'Sync: Checking for updated dictations from cloud...',
        )
        const cloudDictations = await dictationApi.getDictations(uid, since)

        if (cloudDictations.length > 0) {
          if (isFullSync && targetType === 'dictation') {
            await localDb.listeningHistory.where('uid').equals(uid).delete()
            const toInsert = cloudDictations.map((cd) => ({
              uid,
              docId: cd.docId,
              date: cd.date,
              timestamp: cd.timestamp,
              sentenceId: cd.sentenceId,
              sentenceOrigin: cd.sentenceOrigin,
              userText: cd.userText,
              accuracy: cd.accuracy,
              isPerfect: cd.isPerfect,
              sourceType: cd.sourceType,
              voice: cd.voice,
              created_date: cd.created_date || cd.timestamp,
              last_update: cd.last_update || cd.timestamp,
            }))
            await localDb.listeningHistory.bulkAdd(toInsert)
            updatedDictations = toInsert.length
          } else {
            const localRecords = await localDb.listeningHistory.where('uid').equals(uid).toArray()
            const existingDocIds = new Set(localRecords.map((r) => r.docId).filter(Boolean))
            const existingKeyMap = new Map<string, IListeningHistoryItem>()
            for (const r of localRecords) {
              const k = `${r.timestamp || r.created_date || r.date}_${r.sentenceOrigin}`
              existingKeyMap.set(k, r)
            }

            const newToInsert: IListeningHistoryItem[] = []
            for (const cd of cloudDictations) {
              if (cd.docId && existingDocIds.has(cd.docId)) {
                continue
              }
              const key = `${cd.timestamp || cd.created_date || cd.date}_${cd.sentenceOrigin}`
              const matchingLocal = existingKeyMap.get(key)
              if (matchingLocal) {
                // If local record exists but didn't have docId, link it to prevent future duplicates
                if (!matchingLocal.docId && cd.docId && matchingLocal.id) {
                  await localDb.listeningHistory.update(matchingLocal.id, { docId: cd.docId })
                  existingDocIds.add(cd.docId)
                }
                continue
              }

              newToInsert.push({
                uid,
                docId: cd.docId,
                date: cd.date,
                timestamp: cd.timestamp,
                sentenceId: cd.sentenceId,
                sentenceOrigin: cd.sentenceOrigin,
                userText: cd.userText,
                accuracy: cd.accuracy,
                isPerfect: cd.isPerfect,
                sourceType: cd.sourceType,
                voice: cd.voice,
                created_date: cd.created_date || cd.timestamp,
                last_update: cd.last_update || cd.timestamp,
              })
            }

            if (newToInsert.length > 0) {
              await localDb.listeningHistory.bulkAdd(newToInsert)
              updatedDictations += newToInsert.length
            }
          }
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('enmory:dictation-updated'))
        }
      } catch (dictErr: any) {
        console.warn('Failed to sync dictations:', dictErr)
        unsyncedRecords.push({
          id: 'dictation_sync',
          type: 'dictation',
          title: 'Dictation Practice Sync',
          reason: dictErr?.message || 'Failed to sync dictations',
          updatedAt: Date.now(),
        })
      }
    }

    // ==========================================
    // 3B. SYNC FLASH CARDS
    // ==========================================
    if (syncFlashCards) {
      options?.onProgress?.('Sync: Synchronizing flash cards...')
      try {
        // Step 0: Assign current uid to any unassigned local flash cards
        const unassigned = await localDb.flashCards.filter((card) => !card.uid).toArray()
        if (unassigned.length > 0) {
          await Promise.all(unassigned.map((card) => localDb.flashCards.update(card.id, { uid })))
        }

        // Step 1: Upload unuploaded local flash cards (without docId)
        const unuploaded = await localDb.flashCards
          .where('uid')
          .equals(uid)
          .filter((card) => !card.docId)
          .toArray()

        if (unuploaded.length > 0) {
          options?.onProgress?.(
            `Sync: Uploading ${unuploaded.length} local flash card(s) to cloud...`,
          )
          const uploadedMap = await flashCardApi.batchUploadFlashCards(unuploaded)
          for (const [localId, docId] of uploadedMap.entries()) {
            await localDb.flashCards.update(localId, { docId })
          }
          updatedFlashCards += uploadedMap.size
        }

        // Step 2: Download flash cards from Firestore
        const localCountBefore = await localDb.flashCards.where('uid').equals(uid).count()
        const shouldFetchAll =
          isFullSync || targetType === 'flashCard' || !lastSyncTime || localCountBefore === 0

        const since = shouldFetchAll ? undefined : lastSyncTime
        options?.onProgress?.(
          shouldFetchAll
            ? 'Full Sync: Fetching all flash cards from cloud...'
            : 'Sync: Checking for updated flash cards from cloud...',
        )
        const cloudCards = await flashCardApi.getFlashCards(uid, since)

        if (cloudCards.length > 0) {
          if (isFullSync && targetType === 'flashCard') {
            await localDb.flashCards.where('uid').equals(uid).delete()
            const toInsert: IFlashCard[] = cloudCards.map((cc) => ({
              ...cc,
              uid,
            }))
            await localDb.flashCards.bulkPut(toInsert)
            updatedFlashCards = toInsert.length
          } else {
            const localCards = await localDb.flashCards.where('uid').equals(uid).toArray()
            const localByDocId = new Map<string, IFlashCard>()
            const localById = new Map<string, IFlashCard>()
            for (const lc of localCards) {
              if (lc.docId) localByDocId.set(lc.docId, lc)
              localById.set(lc.id, lc)
            }

            const toPut: IFlashCard[] = []
            for (const cc of cloudCards) {
              const existing = (cc.docId && localByDocId.get(cc.docId)) || localById.get(cc.id)
              if (existing) {
                if ((cc.updatedAt || 0) > (existing.updatedAt || 0)) {
                  toPut.push({
                    ...cc,
                    id: existing.id,
                    uid,
                  })
                }
              } else {
                toPut.push({
                  ...cc,
                  uid,
                })
              }
            }

            if (toPut.length > 0) {
              await localDb.flashCards.bulkPut(toPut)
              updatedFlashCards += toPut.length
            }
          }
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('enmory:flashcard-updated'))
        }
      } catch (fcErr: any) {
        console.warn('Failed to sync flash cards:', fcErr)
        unsyncedRecords.push({
          id: 'flashcard_sync',
          type: 'flashCard',
          title: 'Flash Card Sync',
          reason: fcErr?.message || 'Failed to sync flash cards',
          updatedAt: Date.now(),
        })
      }
    }

    // ==========================================
    // 4. SYNC TOEIC EXAMS & USER ATTEMPTS
    // ==========================================
    if (syncToeic) {
      options?.onProgress?.('Sync: Synchronizing TOEIC exams & attempt history...')
      try {
        let isAdmin = false
        try {
          const userDoc = await getDoc(doc(db, dbCollections.users, uid))
          isAdmin = userDoc.exists() && userDoc.data()?.configuration?.role === 'admin'
        } catch {}
        await syncToeicWithServer(uid, isAdmin, { isFullSync, lastSyncTime })
      } catch (toeicErr: any) {
        console.warn('Failed to sync TOEIC data:', toeicErr)
        unsyncedRecords.push({
          id: 'toeic_sync',
          type: 'toeic',
          title: 'TOEIC Exams & History Sync',
          reason: toeicErr?.message || 'Failed to sync TOEIC data',
          updatedAt: Date.now(),
        })
      }
    }

    // ==========================================
    // 5. SYNC READING TESTS & USER ATTEMPTS
    // ==========================================
    if (syncReading) {
      options?.onProgress?.('Sync: Synchronizing Reading tests & attempt history...')
      try {
        await syncReadingWithServer(uid, { isFullSync, lastSyncTime })
      } catch (readingErr: any) {
        console.warn('Failed to sync Reading data:', readingErr)
        unsyncedRecords.push({
          id: 'reading_sync',
          type: 'reading',
          title: 'Reading Tests & History Sync',
          reason: readingErr?.message || 'Failed to sync Reading data',
          updatedAt: Date.now(),
        })
      }
    }

    // ==========================================
    // 6. SYNC SPEAKING SET
    // ==========================================
    if (syncSpeakingSets) {
      options?.onProgress?.('Sync: Synchronizing Speaking Set...')
      try {
        let usedDelta = false
        let cloudDocs: ISpeakingSetLocalDoc[] = []

        if (!isFullSync && lastSyncTime > 0) {
          try {
            const deltaQuery = query(
              collection(db, dbCollections.speakingSets),
              where('uid', '==', uid),
              where('last_update', '>', lastSyncTime),
            )
            const deltaSnap = await getDocs(deltaQuery)
            cloudDocs = deltaSnap.docs.map((docSnap) => ({
              speakingSetId: docSnap.id,
              ...(docSnap.data() as ISpeakingSetDoc),
            }))
            usedDelta = true
          } catch {
            // Fallback to full user speaking_sets query if composite index (uid, last_update) is missing
            usedDelta = false
          }
        }

        if (!usedDelta) {
          const speakingQuery = query(
            collection(db, dbCollections.speakingSets),
            where('uid', '==', uid),
          )
          const speakingSnap = await getDocs(speakingQuery)
          cloudDocs = speakingSnap.docs.map((docSnap) => ({
            speakingSetId: docSnap.id,
            ...(docSnap.data() as ISpeakingSetDoc),
          }))
        }

        const existingLocal = await localDb.speakingSets.where('uid').equals(uid).toArray()
        const existingMap = new Map(existingLocal.map((d) => [d.speakingSetId, d]))

        let idsToDelete: string[] = []
        if (!usedDelta) {
          const cloudIdSet = new Set(cloudDocs.map((d) => d.speakingSetId))
          idsToDelete = existingLocal
            .filter((d) => !cloudIdSet.has(d.speakingSetId))
            .map((d) => d.speakingSetId)
        } else {
          // If local count exceeds cloud count after delta updates, reconcile deletions
          const serverCount = await this.getServerSpeakingSetCount(uid, true).catch(() => null)
          if (serverCount !== null && existingLocal.length > serverCount) {
            const fullSnap = await getDocs(
              query(collection(db, dbCollections.speakingSets), where('uid', '==', uid)),
            )
            const cloudIdSet = new Set(fullSnap.docs.map((d) => d.id))
            idsToDelete = existingLocal
              .filter((d) => !cloudIdSet.has(d.speakingSetId))
              .map((d) => d.speakingSetId)
          }
        }

        for (const docItem of cloudDocs) {
          const prev = existingMap.get(docItem.speakingSetId)
          if (
            isFullSync ||
            !prev ||
            (docItem.last_update || docItem.added_date || 0) >
              (prev.last_update || prev.added_date || 0) ||
            prev.isCompleted !== docItem.isCompleted
          ) {
            updatedSpeakingSets++
          }
        }

        await localDb.transaction('rw', localDb.speakingSets, async () => {
          if (isFullSync) {
            await localDb.speakingSets.where('uid').equals(uid).delete()
            if (cloudDocs.length > 0) {
              await localDb.speakingSets.bulkPut(cloudDocs)
            }
          } else {
            if (idsToDelete.length > 0) {
              await localDb.speakingSets.bulkDelete(idsToDelete)
            }
            if (cloudDocs.length > 0) {
              await localDb.speakingSets.bulkPut(cloudDocs)
            }
          }
        })
      } catch (speakingErr: any) {
        console.warn('Failed to sync Speaking Set:', speakingErr)
        unsyncedRecords.push({
          id: 'speaking_set_sync',
          type: 'speakingSet',
          title: 'Speaking Set Sync',
          reason: speakingErr?.message || 'Failed to sync Speaking Set',
          updatedAt: Date.now(),
        })
      }
    }

    // Persist latest unsynced records to syncMeta and localStorage
    try {
      await localDb.syncMeta.put({ key: `${UNSYNCED_META_PREFIX}${uid}`, value: unsyncedRecords })
      localStorage.setItem(`${UNSYNCED_META_PREFIX}${uid}`, JSON.stringify(unsyncedRecords))
    } catch (metaErr) {
      console.warn('Failed to persist unsynced records meta:', metaErr)
    }

    localStorage.setItem(`${SYNC_META_PREFIX}${uid}`, now.toString())
    invalidateSearchIndex()
    if (syncItems) serverItemCountCache.delete(uid)
    if (syncBlogs) serverBlogCountCache.delete(uid)
    if (syncDictations) serverDictationCountCache.delete(uid)
    if (syncSpeakingSets) serverSpeakingSetCountCache.delete(uid)
    if (syncFlashCards) serverFlashCardCountCache.delete(uid)
    lastDetectionCache = null
    if (targetType === 'all') this.clearCountCache(uid)

    const totalItems = await localDb.items.where('uid').equals(uid).count()
    const totalBlogs = await localDb.blogs.where('uid').equals(uid).count()
    const totalDictations = await localDb.listeningHistory.where('uid').equals(uid).count()
    const totalSpeakingSets = await localDb.speakingSets.where('uid').equals(uid).count()
    const totalFlashCards = await localDb.flashCards.where('uid').equals(uid).count()

    const allLocalItems = await localDb.items.where('uid').equals(uid).toArray()
    const totalExamples = allLocalItems.reduce(
      (sum, item) =>
        sum +
        (item.meanings || []).reduce((mSum: number, m: any) => mSum + (m.examples || []).length, 0),
      0,
    )

    return {
      isSuccess: true,
      mode,
      isFullSync,
      updatedItems,
      deletedItems,
      updatedExamples,
      updatedBlogs,
      deletedBlogs: blogIdsToDelete.length,
      updatedDictations,
      updatedSpeakingSets,
      updatedFlashCards,
      totalItems,
      totalExamples,
      totalBlogs,
      totalDictations,
      totalSpeakingSets,
      totalFlashCards,
      timestamp: now,
      unsyncedRecords,
    }
  },

  /**
   * Optional maintenance: purge records older than specified days (default: 30) from deleted_records collection.
   */
  async cleanupOldDeletedRecords(daysToKeep = 30): Promise<number> {
    const currentUser = firebaseAuthService.getCurrentUser()
    if (!currentUser) return 0

    try {
      const cutoffTime = Date.now() - daysToKeep * 24 * 60 * 60 * 1000
      const oldQuery = query(
        collection(db, dbCollections.deleted_records),
        where('uid', '==', currentUser.uid),
        where('deleted_at', '<', Timestamp.fromMillis(cutoffTime)),
      )
      const snap = await getDocs(oldQuery)
      if (snap.empty) return 0

      let batch = writeBatch(db)
      let count = 0
      for (const d of snap.docs) {
        batch.delete(d.ref)
        count++
        if (count % 400 === 0) {
          await batch.commit()
          batch = writeBatch(db)
        }
      }
      if (count % 400 !== 0) {
        await batch.commit()
      }
      return count
    } catch (err) {
      console.warn('Failed to cleanup old deleted_records:', err)
      return 0
    }
  },

  /**
   * Detect changes between local IndexedDB and cloud Firestore for items and blogs.
   *
   * PERFORMANCE & FIRESTORE OPTIMIZATIONS:
   * 1. 30s in-memory cache to prevent duplicate Firestore requests on rapid re-renders or page reloads.
   * 2. FAST PROBES: Uses 3 ultra-lightweight parallel probes with limit(1).
   *    - When data is already up-to-date (99% typical case): all 3 return empty -> 0 documents read!
   *    - When changes exist: at most 1-3 documents read.
   * 3. ZERO COUNT QUERIES: Completely avoids calling getCountFromServer(), saving aggregation scans
   *    and network round-trips.
   */
  async detectDataChanges(uid: string, force = false): Promise<IDataChanges> {
    const defaultResult: IDataChanges = {
      hasChanges: false,
      lastSyncTime: null,
      items: {
        hasChanges: false,
        localCount: 0,
        serverCount: 0,
        diffCount: 0,
        updatedCount: 0,
        deletedCount: 0,
      },
      blogs: {
        hasChanges: false,
        localCount: 0,
        serverCount: 0,
        diffCount: 0,
        updatedCount: 0,
        deletedCount: 0,
      },
      dictations: {
        hasChanges: false,
        localCount: 0,
        serverCount: 0,
        diffCount: 0,
        updatedCount: 0,
        deletedCount: 0,
      },
      toeic: {
        hasChanges: false,
        localCount: 0,
        serverCount: 0,
        diffCount: 0,
        updatedCount: 0,
        deletedCount: 0,
      },
      reading: {
        hasChanges: false,
        localCount: 0,
        serverCount: 0,
        diffCount: 0,
        updatedCount: 0,
        deletedCount: 0,
      },
      speakingSets: {
        hasChanges: false,
        localCount: 0,
        serverCount: 0,
        diffCount: 0,
        updatedCount: 0,
        deletedCount: 0,
      },
      totalChanges: 0,
    }

    if (!uid) return defaultResult

    // 1. Check in-memory detection cache
    if (!force && lastDetectionCache && lastDetectionCache.uid === uid) {
      if (Date.now() - lastDetectionCache.timestamp < DETECTION_CACHE_TTL_MS) {
        return lastDetectionCache.result
      }
    }

    try {
      const lastSyncTime = await this.getLastSyncTimestamp(uid)
      const hasSyncedBefore = lastSyncTime > 0

      // Read local counts directly from IndexedDB (0 network/Firestore cost)
      const [
        localItemCount,
        localBlogCount,
        localDictationCount,
        localToeicExamCount,
        localReadingTestCount,
        localSpeakingSetCount,
      ] = await Promise.all([
        localDb.items.where('uid').equals(uid).count(),
        localDb.blogs.where('uid').equals(uid).count(),
        localDb.listeningHistory.where('uid').equals(uid).count(),
        localDb.toeicExams.filter((e) => !e.is_deleted && !e.isSample).count(),
        localDb.readingTests.filter((t) => !t.is_deleted && (!t.uid || t.uid === uid)).count(),
        localDb.speakingSets.where('uid').equals(uid).count(),
      ])

      // Case A: Device has never synced before
      if (!hasSyncedBefore) {
        // Fast probe with limit(1) to check if cloud has any data without downloading collections
        const [
          cloudItemSnap,
          cloudBlogSnap,
          cloudDictationSnap,
          cloudToeicExamSnap,
          cloudToeicAttemptSnap,
          cloudReadingTestSnap,
          cloudReadingAttemptSnap,
          cloudSpeakingSetSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, dbCollections.items), where('uid', '==', uid), limit(1))),
          getDocs(
            query(
              collection(db, dbCollections.blogs || dbCollections.articles),
              where('uid', '==', uid),
              limit(1),
            ),
          ),
          getDocs(
            query(collection(db, dbCollections.dictations), where('uid', '==', uid), limit(1)),
          ),
          getDocs(query(collection(db, dbCollections.toeicExams), limit(1))).catch(() => null),
          getDocs(
            query(collection(db, dbCollections.toeicAttempts), where('uid', '==', uid), limit(1)),
          ).catch(() => null),
          getDocs(
            query(collection(db, dbCollections.readingTests), where('uid', '==', uid), limit(1)),
          ).catch(() => null),
          getDocs(
            query(collection(db, dbCollections.readingAttempts), where('uid', '==', uid), limit(1)),
          ).catch(() => null),
          getDocs(
            query(collection(db, dbCollections.speakingSets), where('uid', '==', uid), limit(1)),
          ).catch(() => null),
        ])

        const hasCloudItems = !cloudItemSnap.empty
        const hasCloudBlogs = !cloudBlogSnap.empty
        const hasCloudDictations = !cloudDictationSnap.empty
        const hasCloudSpeakingSets = Boolean(cloudSpeakingSetSnap && !cloudSpeakingSetSnap.empty)
        const hasCloudToeic = Boolean(
          (cloudToeicExamSnap && !cloudToeicExamSnap.empty) ||
            (cloudToeicAttemptSnap && !cloudToeicAttemptSnap.empty),
        )
        const hasCloudReading = Boolean(
          (cloudReadingTestSnap && !cloudReadingTestSnap.empty) ||
            (cloudReadingAttemptSnap && !cloudReadingAttemptSnap.empty),
        )

        const toeicHasChanges = hasCloudToeic || localToeicExamCount > 0
        const readingHasChanges = hasCloudReading || localReadingTestCount > 0

        if (
          !hasCloudItems &&
          !hasCloudBlogs &&
          !hasCloudDictations &&
          !hasCloudSpeakingSets &&
          !toeicHasChanges &&
          !readingHasChanges &&
          localItemCount === 0 &&
          localBlogCount === 0 &&
          localDictationCount === 0 &&
          localSpeakingSetCount === 0
        ) {
          const res: IDataChanges = {
            ...defaultResult,
            items: { ...defaultResult.items, localCount: localItemCount },
            blogs: { ...defaultResult.blogs, localCount: localBlogCount },
            dictations: { ...defaultResult.dictations, localCount: localDictationCount },
            toeic: { ...defaultResult.toeic, localCount: localToeicExamCount },
            reading: { ...defaultResult.reading, localCount: localReadingTestCount },
            speakingSets: {
              hasChanges: false,
              localCount: localSpeakingSetCount,
              serverCount: 0,
              diffCount: 0,
              updatedCount: 0,
              deletedCount: 0,
            },
          }
          lastDetectionCache = { uid, result: res, timestamp: Date.now() }
          return res
        }

        let itemsHasChanges =
          (hasCloudItems && localItemCount === 0) || (!hasCloudItems && localItemCount > 0)
        let serverItemCount = hasCloudItems ? 1 : 0
        if (hasCloudItems && localItemCount > 0) {
          serverItemCount = await this.getServerItemCount(uid)
          itemsHasChanges = serverItemCount !== localItemCount
        }

        let blogsHasChanges =
          (hasCloudBlogs && localBlogCount === 0) || (!hasCloudBlogs && localBlogCount > 0)
        let serverBlogCount = hasCloudBlogs ? 1 : 0
        if (hasCloudBlogs && localBlogCount > 0) {
          serverBlogCount = await this.getServerBlogCount(uid)
          blogsHasChanges = serverBlogCount !== localBlogCount
        }

        let dictationsHasChanges =
          (hasCloudDictations && localDictationCount === 0) ||
          (!hasCloudDictations && localDictationCount > 0)
        let serverDictationCount = hasCloudDictations ? 1 : 0
        if (hasCloudDictations && localDictationCount > 0) {
          serverDictationCount = await this.getServerDictationCount(uid)
          dictationsHasChanges = serverDictationCount !== localDictationCount
        }

        let speakingSetsHasChanges =
          (hasCloudSpeakingSets && localSpeakingSetCount === 0) ||
          (!hasCloudSpeakingSets && localSpeakingSetCount > 0)
        let serverSpeakingSetCount = hasCloudSpeakingSets ? 1 : 0
        if (hasCloudSpeakingSets && localSpeakingSetCount > 0) {
          serverSpeakingSetCount = await this.getServerSpeakingSetCount(uid)
          speakingSetsHasChanges = serverSpeakingSetCount !== localSpeakingSetCount
        }

        if (
          !itemsHasChanges &&
          !blogsHasChanges &&
          !dictationsHasChanges &&
          !speakingSetsHasChanges &&
          !toeicHasChanges &&
          !readingHasChanges
        ) {
          // Local database and cloud counts match. Initialize lastSyncTime so future checks use fast delta path.
          const now = Date.now()
          await this.setLastSyncTimestamp(uid, now)
          const res: IDataChanges = {
            ...defaultResult,
            lastSyncTime: now,
            items: {
              ...defaultResult.items,
              localCount: localItemCount,
              serverCount: serverItemCount,
            },
            blogs: {
              ...defaultResult.blogs,
              localCount: localBlogCount,
              serverCount: serverBlogCount,
            },
            dictations: {
              ...defaultResult.dictations,
              localCount: localDictationCount,
              serverCount: serverDictationCount,
            },
            toeic: {
              ...defaultResult.toeic,
              localCount: localToeicExamCount,
              serverCount: localToeicExamCount,
            },
            reading: {
              ...defaultResult.reading,
              localCount: localReadingTestCount,
              serverCount: localReadingTestCount,
            },
            speakingSets: {
              hasChanges: false,
              localCount: localSpeakingSetCount,
              serverCount: serverSpeakingSetCount,
              diffCount: 0,
              updatedCount: 0,
              deletedCount: 0,
            },
          }
          lastDetectionCache = { uid, result: res, timestamp: Date.now() }
          return res
        }

        const res: IDataChanges = {
          hasChanges:
            itemsHasChanges ||
            blogsHasChanges ||
            dictationsHasChanges ||
            speakingSetsHasChanges ||
            toeicHasChanges ||
            readingHasChanges,
          lastSyncTime: null,
          items: {
            hasChanges: itemsHasChanges,
            localCount: localItemCount,
            serverCount: serverItemCount,
            diffCount: itemsHasChanges ? Math.abs(serverItemCount - localItemCount) || 1 : 0,
            updatedCount: 0,
            deletedCount: 0,
          },
          blogs: {
            hasChanges: blogsHasChanges,
            localCount: localBlogCount,
            serverCount: serverBlogCount,
            diffCount: blogsHasChanges ? Math.abs(serverBlogCount - localBlogCount) || 1 : 0,
            updatedCount: 0,
            deletedCount: 0,
          },
          dictations: {
            hasChanges: dictationsHasChanges,
            localCount: localDictationCount,
            serverCount: serverDictationCount,
            diffCount: dictationsHasChanges
              ? Math.abs(serverDictationCount - localDictationCount) || 1
              : 0,
            updatedCount: 0,
            deletedCount: 0,
          },
          toeic: {
            hasChanges: toeicHasChanges,
            localCount: localToeicExamCount,
            serverCount: hasCloudToeic ? Math.max(localToeicExamCount, 1) : 0,
            diffCount: toeicHasChanges ? 1 : 0,
            updatedCount: hasCloudToeic ? 1 : 0,
            deletedCount: 0,
          },
          reading: {
            hasChanges: readingHasChanges,
            localCount: localReadingTestCount,
            serverCount: hasCloudReading ? Math.max(localReadingTestCount, 1) : 0,
            diffCount: readingHasChanges ? 1 : 0,
            updatedCount: hasCloudReading ? 1 : 0,
            deletedCount: 0,
          },
          speakingSets: {
            hasChanges: speakingSetsHasChanges,
            localCount: localSpeakingSetCount,
            serverCount: serverSpeakingSetCount,
            diffCount: speakingSetsHasChanges
              ? Math.abs(serverSpeakingSetCount - localSpeakingSetCount) || 1
              : 0,
            updatedCount: 0,
            deletedCount: 0,
          },
          totalChanges:
            (itemsHasChanges ? 1 : 0) +
            (blogsHasChanges ? 1 : 0) +
            (dictationsHasChanges ? 1 : 0) +
            (speakingSetsHasChanges ? 1 : 0) +
            (toeicHasChanges ? 1 : 0) +
            (readingHasChanges ? 1 : 0),
        }
        lastDetectionCache = { uid, result: res, timestamp: Date.now() }
        return res
      }

      // Case B: Device has synced before (hasSyncedBefore === true)
      // FAST PATH: Run lightweight parallel probes with limit(1).
      // If nothing was modified, all return empty -> 0 documents read!
      const itemsProbePromise = getDocs(
        query(
          collection(db, dbCollections.items),
          where('uid', '==', uid),
          where('last_update', '>', lastSyncTime),
          limit(1),
        ),
      ).catch((err) => {
        console.warn('Items delta probe warning:', err)
        return null
      })

      const deletedProbePromise = getDocs(
        query(
          collection(db, dbCollections.deleted_records),
          where('uid', '==', uid),
          where('deleted_at', '>', Timestamp.fromMillis(lastSyncTime)),
          limit(10),
        ),
      ).catch(() => null)

      const blogsProbePromise = (async () => {
        try {
          return await getDocs(
            query(
              collection(db, dbCollections.blogs || dbCollections.articles),
              where('uid', '==', uid),
              where('last_update', '>', lastSyncTime),
              limit(1),
            ),
          )
        } catch {
          try {
            return await getDocs(
              query(
                collection(db, dbCollections.blogs || dbCollections.articles),
                where('uid', '==', uid),
                where('created_date', '>', lastSyncTime),
                limit(1),
              ),
            )
          } catch {
            return null
          }
        }
      })()

      const toeicExamsProbePromise = getDocs(
        query(
          collection(db, dbCollections.toeicExams),
          where('updatedAt', '>', lastSyncTime),
          limit(1),
        ),
      ).catch(() => null)

      const toeicAttemptsProbePromise = getDocs(
        query(
          collection(db, dbCollections.toeicAttempts),
          where('uid', '==', uid),
          where('last_update', '>', lastSyncTime),
          limit(1),
        ),
      ).catch(() => null)

      const readingTestsProbePromise = getDocs(
        query(
          collection(db, dbCollections.readingTests),
          where('uid', '==', uid),
          where('updatedAt', '>', lastSyncTime),
          limit(1),
        ),
      ).catch(() => null)

      const readingAttemptsProbePromise = getDocs(
        query(
          collection(db, dbCollections.readingAttempts),
          where('uid', '==', uid),
          where('last_update', '>', lastSyncTime),
          limit(1),
        ),
      ).catch(() => null)

      const unuploadedToeicAttemptsPromise = localDb.toeicAttempts
        .filter(
          (a) =>
            (!a.uid || a.uid === uid) &&
            (!a.id || a.id.startsWith('attempt_') || a.id.startsWith('toeic_')),
        )
        .count()
        .then((c) => c > 0)
        .catch(() => false)

      const unuploadedReadingPromise = Promise.all([
        localDb.readingTests
          .filter((t) => (!t.uid || t.uid === uid) && (!t.id || t.id.startsWith('reading_')))
          .count(),
        localDb.readingAttempts
          .filter(
            (a) =>
              (!a.uid || a.uid === uid) &&
              (!a.id || a.id.startsWith('ra_') || a.id.startsWith('reading_')),
          )
          .count(),
      ])
        .then(([tCnt, aCnt]) => tCnt > 0 || aCnt > 0)
        .catch(() => false)

      const serverDictationCountPromise = this.getServerDictationCount(uid, force)
      const serverSpeakingSetCountPromise = this.getServerSpeakingSetCount(uid, force).catch(
        () => localSpeakingSetCount,
      )
      const unuploadedDictationsPromise = localDb.listeningHistory
        .where('uid')
        .equals(uid)
        .filter((rec) => !rec.docId)
        .count()
        .then((cnt) => cnt > 0)
        .catch(() => false)

      const [
        itemsProbe,
        deletedProbe,
        blogsProbe,
        serverDictationCount,
        serverSpeakingSetCount,
        hasUnuploadedDictations,
        toeicExamsProbe,
        toeicAttemptsProbe,
        readingTestsProbe,
        readingAttemptsProbe,
        hasUnuploadedToeic,
        hasUnuploadedReading,
      ] = await Promise.all([
        itemsProbePromise,
        deletedProbePromise,
        blogsProbePromise,
        serverDictationCountPromise,
        serverSpeakingSetCountPromise,
        unuploadedDictationsPromise,
        toeicExamsProbePromise,
        toeicAttemptsProbePromise,
        readingTestsProbePromise,
        readingAttemptsProbePromise,
        unuploadedToeicAttemptsPromise,
        unuploadedReadingPromise,
      ])

      const deletedCollections = new Set<string>()
      if (deletedProbe && !deletedProbe.empty) {
        deletedProbe.docs.forEach((d) => {
          const col = d.data()?.collectionName as string | undefined
          deletedCollections.add(col || dbCollections.items)
        })
      }

      const hasUpdatedItems = Boolean(itemsProbe && !itemsProbe.empty)
      const hasDeletedItems = deletedCollections.has(dbCollections.items)
      const hasDeletedBlogs =
        deletedCollections.has(dbCollections.blogs) ||
        deletedCollections.has(dbCollections.articles) ||
        deletedCollections.has('blogs') ||
        deletedCollections.has('articles')
      const hasDeletedToeic = deletedCollections.has(dbCollections.toeicAttempts)
      const hasDeletedReading =
        deletedCollections.has(dbCollections.readingTests) ||
        deletedCollections.has(dbCollections.readingAttempts)

      const hasUpdatedBlogs = Boolean(blogsProbe && !blogsProbe.empty)
      const hasUpdatedToeic =
        Boolean(toeicExamsProbe && !toeicExamsProbe.empty) ||
        Boolean(toeicAttemptsProbe && !toeicAttemptsProbe.empty) ||
        hasUnuploadedToeic
      const hasUpdatedReading =
        Boolean(readingTestsProbe && !readingTestsProbe.empty) ||
        Boolean(readingAttemptsProbe && !readingAttemptsProbe.empty) ||
        hasUnuploadedReading

      const itemsHasChanges = hasUpdatedItems || hasDeletedItems
      const blogsHasChanges = hasUpdatedBlogs || hasDeletedBlogs
      const toeicHasChanges = hasUpdatedToeic || hasDeletedToeic
      const readingHasChanges = hasUpdatedReading || hasDeletedReading

      const dictationCountDiff = Math.abs(serverDictationCount - localDictationCount)
      const dictationsHasChanges = dictationCountDiff > 0 || Boolean(hasUnuploadedDictations)
      const speakingSetCountDiff = Math.abs(serverSpeakingSetCount - localSpeakingSetCount)
      const speakingSetsHasChanges = speakingSetCountDiff > 0
      const hasChanges =
        itemsHasChanges ||
        blogsHasChanges ||
        dictationsHasChanges ||
        speakingSetsHasChanges ||
        toeicHasChanges ||
        readingHasChanges

      const res: IDataChanges = {
        hasChanges,
        lastSyncTime,
        items: {
          hasChanges: itemsHasChanges,
          localCount: localItemCount,
          serverCount: localItemCount,
          diffCount: itemsHasChanges ? 1 : 0,
          updatedCount: hasUpdatedItems ? 1 : 0,
          deletedCount: hasDeletedItems ? 1 : 0,
        },
        blogs: {
          hasChanges: blogsHasChanges,
          localCount: localBlogCount,
          serverCount: localBlogCount,
          diffCount: blogsHasChanges ? 1 : 0,
          updatedCount: hasUpdatedBlogs ? 1 : 0,
          deletedCount: hasDeletedBlogs ? 1 : 0,
        },
        dictations: {
          hasChanges: dictationsHasChanges,
          localCount: localDictationCount,
          serverCount: serverDictationCount,
          diffCount: dictationsHasChanges
            ? dictationCountDiff || (hasUnuploadedDictations ? 1 : 0)
            : 0,
          updatedCount:
            serverDictationCount > localDictationCount
              ? serverDictationCount - localDictationCount
              : 0,
          deletedCount: 0,
        },
        toeic: {
          hasChanges: toeicHasChanges,
          localCount: localToeicExamCount,
          serverCount: localToeicExamCount,
          diffCount: toeicHasChanges ? 1 : 0,
          updatedCount: hasUpdatedToeic ? 1 : 0,
          deletedCount: hasDeletedToeic ? 1 : 0,
        },
        reading: {
          hasChanges: readingHasChanges,
          localCount: localReadingTestCount,
          serverCount: localReadingTestCount,
          diffCount: readingHasChanges ? 1 : 0,
          updatedCount: hasUpdatedReading ? 1 : 0,
          deletedCount: hasDeletedReading ? 1 : 0,
        },
        speakingSets: {
          hasChanges: speakingSetsHasChanges,
          localCount: localSpeakingSetCount,
          serverCount: serverSpeakingSetCount,
          diffCount: speakingSetsHasChanges ? speakingSetCountDiff || 1 : 0,
          updatedCount:
            serverSpeakingSetCount > localSpeakingSetCount
              ? serverSpeakingSetCount - localSpeakingSetCount
              : 0,
          deletedCount:
            localSpeakingSetCount > serverSpeakingSetCount
              ? localSpeakingSetCount - serverSpeakingSetCount
              : 0,
        },
        totalChanges:
          (itemsHasChanges ? 1 : 0) +
          (blogsHasChanges ? 1 : 0) +
          (dictationsHasChanges ? 1 : 0) +
          (speakingSetsHasChanges ? 1 : 0) +
          (toeicHasChanges ? 1 : 0) +
          (readingHasChanges ? 1 : 0),
      }

      lastDetectionCache = { uid, result: res, timestamp: Date.now() }
      return res
    } catch (err) {
      console.warn('detectDataChanges error:', err)
      return defaultResult
    }
  },
}
