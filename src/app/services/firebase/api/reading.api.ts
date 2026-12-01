import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db, dbCollections } from '@/config/firebaseConfig'
import { requireAuth } from '@/services/firebase/authService'
import { IReadingAttempt, IReadingTest } from '@/services/gemini/geminiReading.service'

function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T
  }
  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, any> = {}
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        result[k] = stripUndefined(v)
      }
    }
    return result as T
  }
  return obj
}

const isLocalTempId = (id?: string) => !id || id.startsWith('reading_') || id.startsWith('ra_')

export const readingApi = {
  async getAllTestsForSync(targetUid?: string): Promise<IReadingTest[]> {
    const { user } = requireAuth()
    const uid = targetUid || user?.uid
    if (!uid) return []

    const q = query(collection(db, dbCollections.readingTests), where('uid', '==', uid))
    const snapshot = await getDocs(q)
    return snapshot.docs.map((docSnap) => ({
      ...(docSnap.data() as IReadingTest),
      id: docSnap.id,
    }))
  },

  async getModifiedTestsSince(targetUid: string, sinceMs: number): Promise<IReadingTest[]> {
    if (!targetUid) return []
    try {
      const q = query(
        collection(db, dbCollections.readingTests),
        where('uid', '==', targetUid),
        where('updatedAt', '>', sinceMs),
      )
      const snapshot = await getDocs(q)
      return snapshot.docs.map((docSnap) => ({
        ...(docSnap.data() as IReadingTest),
        id: docSnap.id,
      }))
    } catch {
      const all = await this.getAllTestsForSync(targetUid)
      return all.filter((t) => (t.updatedAt || t.createdAt || 0) > sinceMs)
    }
  },

  async getTestById(testId: string): Promise<IReadingTest | null> {
    if (!testId || isLocalTempId(testId)) return null
    const snap = await getDoc(doc(db, dbCollections.readingTests, testId))
    if (!snap.exists()) return null
    const data = snap.data() as IReadingTest
    if (data.is_deleted) return null
    return { ...data, id: snap.id }
  },

  async saveTest(test: IReadingTest): Promise<IReadingTest> {
    const { user, error } = requireAuth()
    if (error || !user) {
      throw new Error('Bạn cần đăng nhập để đồng bộ bài đọc lên Firestore.')
    }

    const now = Date.now()
    const { id: existingId, ...rest } = test
    const payloadWithoutId = stripUndefined({
      ...rest,
      uid: test.uid || user.uid,
      createdAt: test.createdAt || now,
      updatedAt: now,
      is_deleted: false,
    })

    if (!isLocalTempId(existingId)) {
      const existingRef = doc(db, dbCollections.readingTests, existingId)
      await setDoc(existingRef, payloadWithoutId, { merge: true })
      return { ...payloadWithoutId, id: existingId }
    }

    const docRef = await addDoc(collection(db, dbCollections.readingTests), payloadWithoutId)
    return { ...payloadWithoutId, id: docRef.id }
  },

  async deleteTest(testId: string): Promise<void> {
    const { user, error } = requireAuth()
    if (error || !user) {
      throw new Error('Bạn cần đăng nhập để xóa bài đọc trên Firestore.')
    }

    if (isLocalTempId(testId)) return

    const ref = doc(db, dbCollections.readingTests, testId)
    const snap = await getDoc(ref)
    if (snap.exists() && snap.data()?.uid === user.uid) {
      const deletedRecordRef = doc(db, dbCollections.deleted_records, `${user.uid}_${testId}`)
      const batch = writeBatch(db)
      batch.set(ref, { is_deleted: true, updatedAt: Date.now() }, { merge: true })
      batch.set(deletedRecordRef, {
        uid: user.uid,
        recordId: testId,
        collectionName: dbCollections.readingTests,
        deleted_at: Timestamp.now(),
      })
      await batch.commit()
    }
  },

  async getUserAttempts(targetUid?: string): Promise<IReadingAttempt[]> {
    const { user } = requireAuth()
    const uid = targetUid || user?.uid
    if (!uid) return []

    const q = query(collection(db, dbCollections.readingAttempts), where('uid', '==', uid))
    const snapshot = await getDocs(q)
    const attempts: IReadingAttempt[] = snapshot.docs.map((docSnap) => ({
      ...(docSnap.data() as IReadingAttempt),
      id: docSnap.id,
    }))
    return attempts.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  },

  async getModifiedUserAttemptsSince(
    targetUid: string,
    sinceMs: number,
  ): Promise<IReadingAttempt[]> {
    if (!targetUid) return []
    try {
      const q = query(
        collection(db, dbCollections.readingAttempts),
        where('uid', '==', targetUid),
        where('last_update', '>', sinceMs),
      )
      const snapshot = await getDocs(q)
      return snapshot.docs.map((docSnap) => ({
        ...(docSnap.data() as IReadingAttempt),
        id: docSnap.id,
      }))
    } catch {
      const all = await this.getUserAttempts(targetUid)
      return all.filter((a: any) => (a.last_update || a.createdAt || 0) > sinceMs)
    }
  },

  async getAttemptById(attemptId: string): Promise<IReadingAttempt | null> {
    if (!attemptId || isLocalTempId(attemptId)) return null
    const snap = await getDoc(doc(db, dbCollections.readingAttempts, attemptId))
    if (!snap.exists()) return null
    return { ...(snap.data() as IReadingAttempt), id: snap.id }
  },

  async saveAttempt(attempt: IReadingAttempt): Promise<IReadingAttempt> {
    const { user, error } = requireAuth()
    if (error || !user) {
      throw new Error('Bạn cần đăng nhập để lưu lịch sử làm bài lên Firestore.')
    }

    const { id: existingId, ...rest } = attempt
    const payloadWithoutId = stripUndefined({
      ...rest,
      uid: user.uid,
      last_update: Date.now(),
    })

    if (!isLocalTempId(existingId)) {
      const existingRef = doc(db, dbCollections.readingAttempts, existingId)
      await setDoc(existingRef, payloadWithoutId, { merge: true })
      return { ...payloadWithoutId, id: existingId }
    }

    const docRef = await addDoc(collection(db, dbCollections.readingAttempts), payloadWithoutId)
    return { ...payloadWithoutId, id: docRef.id }
  },

  async deleteAttempt(attemptId: string): Promise<void> {
    const { user, error } = requireAuth()
    if (error || !user) {
      throw new Error('Bạn cần đăng nhập để xóa lịch sử.')
    }

    if (isLocalTempId(attemptId)) return

    const ref = doc(db, dbCollections.readingAttempts, attemptId)
    const snap = await getDoc(ref)
    if (snap.exists() && snap.data()?.uid === user.uid) {
      const deletedRecordRef = doc(db, dbCollections.deleted_records, `${user.uid}_${attemptId}`)
      const batch = writeBatch(db)
      batch.delete(ref)
      batch.set(deletedRecordRef, {
        uid: user.uid,
        recordId: attemptId,
        collectionName: dbCollections.readingAttempts,
        deleted_at: Timestamp.now(),
      })
      await batch.commit()
    }
  },
}
