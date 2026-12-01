import { IReadingAttempt, IReadingTest } from '@/services/gemini/geminiReading.service'
import { localDb } from '@/services/localDb/db'
import { readingApi } from '@/services/firebase/api/reading.api'
import { dbCollections } from '@/config/firebaseConfig'
import { getDeletedRecordIdsSince, ISyncOptionsSimple } from '../test/toeicData'

const LEGACY_TESTS_KEY = 'enmory_reading_tests_v1'
const LEGACY_ATTEMPTS_KEY = 'enmory_reading_attempts_v1'

export const loadReadingTestsLocal = async (uid?: string): Promise<IReadingTest[]> => {
  try {
    const legacyRaw = localStorage.getItem(LEGACY_TESTS_KEY)
    if (legacyRaw) {
      try {
        const legacy = JSON.parse(legacyRaw) as IReadingTest[]
        if (Array.isArray(legacy) && legacy.length > 0) {
          const withUid = legacy.map((t) => ({ ...t, uid: t.uid || uid || '' }))
          await localDb.readingTests.bulkPut(withUid)
          localStorage.removeItem(LEGACY_TESTS_KEY)
        }
      } catch {
        // ignore malformed legacy data
      }
    }

    const all = await localDb.readingTests.toArray()
    const filtered = uid ? all.filter((t) => !t.uid || t.uid === uid) : all
    return filtered
      .filter((t) => !t.is_deleted)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  } catch {
    return []
  }
}

export const loadReadingAttemptsLocal = async (uid?: string): Promise<IReadingAttempt[]> => {
  try {
    const legacyRaw = localStorage.getItem(LEGACY_ATTEMPTS_KEY)
    if (legacyRaw) {
      try {
        const legacy = JSON.parse(legacyRaw) as IReadingAttempt[]
        if (Array.isArray(legacy) && legacy.length > 0) {
          const withUid = legacy.map((a) => ({ ...a, uid: a.uid || uid || '' }))
          await localDb.readingAttempts.bulkPut(withUid)
          localStorage.removeItem(LEGACY_ATTEMPTS_KEY)
        }
      } catch {
        // ignore malformed legacy data
      }
    }

    const all = await localDb.readingAttempts.toArray()
    const filtered = uid ? all.filter((a) => !a.uid || a.uid === uid) : all
    return filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  } catch {
    return []
  }
}

export const getReadingTestById = async (testId: string): Promise<IReadingTest | null> => {
  const local = await localDb.readingTests.get(testId)
  if (local && !local.is_deleted) return local
  try {
    const remote = await readingApi.getTestById(testId)
    if (remote) {
      await localDb.readingTests.put(remote)
      return remote
    }
  } catch {
    // ignore remote fetch error
  }
  return null
}

export const getReadingAttemptById = async (attemptId: string): Promise<IReadingAttempt | null> => {
  const local = await localDb.readingAttempts.get(attemptId)
  if (local) return local
  try {
    const remote = await readingApi.getAttemptById(attemptId)
    if (remote) {
      await localDb.readingAttempts.put(remote)
      return remote
    }
  } catch {
    // ignore remote fetch error
  }
  return null
}

export const saveReadingTestLocalAndSync = async (
  test: IReadingTest,
  uid?: string,
): Promise<{ saved: IReadingTest; synced: boolean; error?: string }> => {
  const withUid: IReadingTest = {
    ...test,
    uid: test.uid || uid || '',
    updatedAt: Date.now(),
    is_deleted: false,
  }

  await localDb.readingTests.put(withUid)

  if (!uid) {
    return { saved: withUid, synced: false }
  }

  try {
    const uploaded = await readingApi.saveTest(withUid)
    await localDb.transaction('rw', localDb.readingTests, async () => {
      if (uploaded.id !== withUid.id) {
        await localDb.readingTests.delete(withUid.id)
      }
      await localDb.readingTests.put(uploaded)
    })
    return { saved: uploaded, synced: true }
  } catch (err: any) {
    return {
      saved: withUid,
      synced: false,
      error: err?.message || 'Chưa thể đồng bộ lên Firestore',
    }
  }
}

export const saveReadingAttemptLocalAndSync = async (
  attempt: IReadingAttempt,
  uid?: string,
): Promise<{ saved: IReadingAttempt; synced: boolean; error?: string }> => {
  const withUid: IReadingAttempt = {
    ...attempt,
    uid: attempt.uid || uid || '',
  }

  await localDb.readingAttempts.put(withUid)

  if (!uid) {
    return { saved: withUid, synced: false }
  }

  try {
    const uploaded = await readingApi.saveAttempt(withUid)
    await localDb.transaction('rw', localDb.readingAttempts, async () => {
      if (uploaded.id !== withUid.id) {
        await localDb.readingAttempts.delete(withUid.id)
      }
      await localDb.readingAttempts.put(uploaded)
    })
    return { saved: uploaded, synced: true }
  } catch (err: any) {
    return {
      saved: withUid,
      synced: false,
      error: err?.message || 'Chưa thể đồng bộ lịch sử lên Firestore',
    }
  }
}

export const deleteReadingTestLocalAndSync = async (
  testId: string,
  uid?: string,
): Promise<void> => {
  await localDb.readingTests.delete(testId)
  if (uid) {
    await readingApi.deleteTest(testId)
  }
}

export const deleteReadingAttemptLocalAndSync = async (
  attemptId: string,
  uid?: string,
): Promise<void> => {
  await localDb.readingAttempts.delete(attemptId)
  if (uid) {
    await readingApi.deleteAttempt(attemptId)
  }
}

export const syncReadingWithServer = async (
  uid: string,
  options?: ISyncOptionsSimple,
): Promise<{ syncedTests: number; syncedAttempts: number }> => {
  let syncedTests = 0
  let syncedAttempts = 0
  const pushErrors: string[] = []
  const lastSyncTime = options?.lastSyncTime || 0
  const isFullSync = options?.isFullSync ?? lastSyncTime <= 0

  // 1. Sync reading tests
  await loadReadingTestsLocal(uid)
  const localTests = (await localDb.readingTests.toArray()).filter((t) => !t.uid || t.uid === uid)
  const toDeleteLocalTestIds: string[] = []
  const toPutLocalTests: IReadingTest[] = []
  const testIdMigrationMap = new Map<string, string>()

  if (isFullSync) {
    const serverTestsAll = await readingApi.getAllTestsForSync(uid)
    const serverTestMap = new Map(serverTestsAll.map((t) => [t.id, t]))

    for (const st of serverTestsAll) {
      if (st.is_deleted) {
        toDeleteLocalTestIds.push(st.id)
      } else {
        toPutLocalTests.push(st)
        syncedTests++
      }
    }

    for (const lt of localTests) {
      if (lt.is_deleted) continue
      const serverTest = serverTestMap.get(lt.id)
      const isNewOrNewer =
        !serverTest || (!serverTest.is_deleted && (lt.updatedAt || 0) > (serverTest.updatedAt || 0))
      if (isNewOrNewer) {
        try {
          const uploaded = await readingApi.saveTest({ ...lt, uid })
          if (uploaded.id !== lt.id) {
            toDeleteLocalTestIds.push(lt.id)
            testIdMigrationMap.set(lt.id, uploaded.id)
          }
          const idx = toPutLocalTests.findIndex((t) => t.id === uploaded.id)
          if (idx >= 0) toPutLocalTests[idx] = uploaded
          else toPutLocalTests.push(uploaded)
          syncedTests++
        } catch (err: any) {
          pushErrors.push(err?.message || 'Lỗi đồng bộ bài đọc')
        }
      }
    }
  } else {
    const [modifiedTests, deletedTestIds] = await Promise.all([
      readingApi.getModifiedTestsSince(uid, lastSyncTime),
      getDeletedRecordIdsSince(uid, lastSyncTime, dbCollections.readingTests),
    ])
    toDeleteLocalTestIds.push(...deletedTestIds)

    for (const st of modifiedTests) {
      if (st.is_deleted) {
        toDeleteLocalTestIds.push(st.id)
      } else {
        toPutLocalTests.push(st)
        syncedTests++
      }
    }

    for (const lt of localTests) {
      if (lt.is_deleted) continue
      const isTempOrNewer =
        !lt.id || lt.id.startsWith('reading_') || (lt.updatedAt || 0) > lastSyncTime
      if (isTempOrNewer) {
        const onServer = modifiedTests.find((m) => m.id === lt.id)
        if (onServer && (onServer.updatedAt || 0) >= (lt.updatedAt || 0)) continue
        try {
          const uploaded = await readingApi.saveTest({ ...lt, uid })
          if (uploaded.id !== lt.id) {
            toDeleteLocalTestIds.push(lt.id)
            testIdMigrationMap.set(lt.id, uploaded.id)
          }
          const idx = toPutLocalTests.findIndex((t) => t.id === uploaded.id)
          if (idx >= 0) toPutLocalTests[idx] = uploaded
          else toPutLocalTests.push(uploaded)
          syncedTests++
        } catch (err: any) {
          pushErrors.push(err?.message || 'Lỗi đồng bộ bài đọc')
        }
      }
    }
  }

  await localDb.transaction('rw', localDb.readingTests, async () => {
    if (toDeleteLocalTestIds.length > 0) {
      await localDb.readingTests.bulkDelete(toDeleteLocalTestIds)
    }
    if (toPutLocalTests.length > 0) {
      await localDb.readingTests.bulkPut(toPutLocalTests)
    }
  })

  // 2. Sync reading attempts
  await loadReadingAttemptsLocal(uid)
  const localAttempts = (await localDb.readingAttempts.toArray()).filter(
    (a) => !a.uid || a.uid === uid,
  )
  const attemptIdsToDelete: string[] = []
  const attemptsToPut: IReadingAttempt[] = []
  const isTempAttemptId = (id?: string) => !id || id.startsWith('ra_') || id.startsWith('reading_')

  if (isFullSync) {
    const serverAttempts = await readingApi.getUserAttempts(uid)
    const serverAttemptIds = new Set(serverAttempts.map((a) => a.id))
    attemptsToPut.push(...serverAttempts)

    for (const la of localAttempts) {
      if (!serverAttemptIds.has(la.id)) {
        if (!isTempAttemptId(la.id)) {
          attemptIdsToDelete.push(la.id)
          continue
        }
        try {
          const migratedTestId = testIdMigrationMap.get(la.testId) || la.testId
          const uploaded = await readingApi.saveAttempt({ ...la, testId: migratedTestId, uid })
          if (uploaded.id !== la.id) {
            attemptIdsToDelete.push(la.id)
          }
          attemptsToPut.push(uploaded)
          syncedAttempts++
        } catch (err: any) {
          pushErrors.push(err?.message || 'Lỗi đồng bộ lịch sử làm bài')
        }
      }
    }
  } else {
    const [modifiedAttempts, deletedAttemptIds] = await Promise.all([
      readingApi.getModifiedUserAttemptsSince(uid, lastSyncTime),
      getDeletedRecordIdsSince(uid, lastSyncTime, dbCollections.readingAttempts),
    ])
    attemptsToPut.push(...modifiedAttempts)
    syncedAttempts += modifiedAttempts.length
    attemptIdsToDelete.push(...deletedAttemptIds)

    for (const la of localAttempts) {
      if (!isTempAttemptId(la.id)) continue
      try {
        const migratedTestId = testIdMigrationMap.get(la.testId) || la.testId
        const uploaded = await readingApi.saveAttempt({ ...la, testId: migratedTestId, uid })
        if (uploaded.id !== la.id) {
          attemptIdsToDelete.push(la.id)
        }
        attemptsToPut.push(uploaded)
        syncedAttempts++
      } catch (err: any) {
        pushErrors.push(err?.message || 'Lỗi đồng bộ lịch sử làm bài')
      }
    }
  }

  await localDb.transaction('rw', localDb.readingAttempts, async () => {
    if (attemptIdsToDelete.length > 0) {
      await localDb.readingAttempts.bulkDelete(attemptIdsToDelete)
    }
    if (attemptsToPut.length > 0) {
      await localDb.readingAttempts.bulkPut(attemptsToPut)
    }
  })

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('enmory:reading-updated'))
  }

  if (pushErrors.length > 0) {
    throw new Error(pushErrors[0])
  }

  return { syncedTests, syncedAttempts }
}
