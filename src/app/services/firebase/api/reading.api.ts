import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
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
      await setDoc(ref, { is_deleted: true, updatedAt: Date.now() }, { merge: true })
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
      await deleteDoc(ref)
    }
  },
}
