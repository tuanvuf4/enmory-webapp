import { db, dbCollections } from '@/config/firebaseConfig'
import { IFlashCard } from '@/models/flashCard.model'
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  getCountFromServer,
  writeBatch,
  doc,
  deleteDoc,
  updateDoc,
} from 'firebase/firestore'

const FIRESTORE_BATCH_LIMIT = 400

const stripUndefined = <T extends Record<string, any>>(obj: T): Partial<T> => {
  const cleaned: Record<string, any> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      cleaned[k] = v
    }
  }
  return cleaned as Partial<T>
}

export const flashCardApi = {
  /**
   * Save a single flash card to Firestore
   */
  async addFlashCard(card: Omit<IFlashCard, 'docId'>): Promise<string | null> {
    try {
      if (!card.uid) return null
      const colRef = collection(db, dbCollections.flashCards)
      const now = Date.now()
      const payload = stripUndefined({
        ...card,
        createdAt: card.createdAt || now,
        updatedAt: card.updatedAt || now,
      })
      const docRef = await addDoc(colRef, payload)
      return docRef.id
    } catch (err) {
      console.warn('Failed to save flash card to Firestore:', err)
      return null
    }
  },

  /**
   * Fetch user flash cards from Firestore (supports delta via `since` timestamp)
   */
  async getFlashCards(uid: string, since?: number): Promise<IFlashCard[]> {
    try {
      if (!uid) return []
      let snapshot: any
      if (since && since > 0) {
        try {
          const q = query(
            collection(db, dbCollections.flashCards),
            where('uid', '==', uid),
            where('updatedAt', '>', since),
          )
          snapshot = await getDocs(q)
        } catch (idxErr) {
          console.warn(
            'Delta flashCard query failed (composite index may be missing), falling back to uid query:',
            idxErr,
          )
          const fallbackQ = query(collection(db, dbCollections.flashCards), where('uid', '==', uid))
          snapshot = await getDocs(fallbackQ)
        }
      } else {
        const q = query(collection(db, dbCollections.flashCards), where('uid', '==', uid))
        snapshot = await getDocs(q)
      }

      const list: IFlashCard[] = []
      snapshot.forEach((d: any) => {
        const data = d.data()
        list.push({
          id: data.id || d.id,
          docId: d.id,
          uid: data.uid || uid,
          front: data.front || '',
          back: data.back || '',
          note: data.note,
          sourceItemId: data.sourceItemId,
          catId: data.catId,
          isMastered: Boolean(data.isMastered),
          createdAt: data.createdAt || Date.now(),
          updatedAt: data.updatedAt || data.createdAt || Date.now(),
          lastReviewedAt: data.lastReviewedAt,
        })
      })
      return list
    } catch (err) {
      console.warn('Failed to fetch flash cards from Firestore:', err)
      return []
    }
  },

  /**
   * Count user's total flash cards on Firestore
   */
  async getServerFlashCardCount(uid: string): Promise<number> {
    try {
      if (!uid) return 0
      const q = query(collection(db, dbCollections.flashCards), where('uid', '==', uid))
      const snapshot = await getCountFromServer(q)
      return snapshot.data().count
    } catch (err) {
      console.warn('Failed to get server flash card count:', err)
      return 0
    }
  },

  /**
   * Upload multiple local flash cards that do not have a Firestore docId yet.
   * Returns a map of local `id -> docId`.
   */
  async batchUploadFlashCards(cards: IFlashCard[]): Promise<Map<string, string>> {
    const uploadedMap = new Map<string, string>()
    if (!cards || cards.length === 0) return uploadedMap

    const chunks: IFlashCard[][] = []
    for (let i = 0; i < cards.length; i += FIRESTORE_BATCH_LIMIT) {
      chunks.push(cards.slice(i, i + FIRESTORE_BATCH_LIMIT))
    }

    const now = Date.now()
    for (const chunk of chunks) {
      const batch = writeBatch(db)
      const localIdDocRefPairs: Array<{ localId: string; docRef: any }> = []

      for (const card of chunk) {
        const colRef = collection(db, dbCollections.flashCards)
        const docRef = doc(colRef)
        const { docId: _d, ...cleanCard } = card
        batch.set(
          docRef,
          stripUndefined({
            ...cleanCard,
            createdAt: cleanCard.createdAt || now,
            updatedAt: cleanCard.updatedAt || now,
          }),
        )
        localIdDocRefPairs.push({ localId: card.id, docRef })
      }

      await batch.commit()

      for (const pair of localIdDocRefPairs) {
        uploadedMap.set(pair.localId, pair.docRef.id)
      }
    }

    return uploadedMap
  },

  /**
   * Delete a single flash card from Firestore by docId
   */
  async deleteFlashCard(docId: string): Promise<boolean> {
    try {
      if (!docId) return false
      const docRef = doc(db, dbCollections.flashCards, docId)
      await deleteDoc(docRef)
      return true
    } catch (err) {
      console.warn('Failed to delete flash card from Firestore:', err)
      return false
    }
  },

  /**
   * Batch delete flash cards from Firestore by an array of docIds
   */
  async batchDeleteFlashCards(docIds: string[]): Promise<number> {
    try {
      const validDocIds = (docIds || []).filter(Boolean)
      if (validDocIds.length === 0) return 0

      const chunks: string[][] = []
      for (let i = 0; i < validDocIds.length; i += FIRESTORE_BATCH_LIMIT) {
        chunks.push(validDocIds.slice(i, i + FIRESTORE_BATCH_LIMIT))
      }

      let deletedCount = 0
      for (const chunk of chunks) {
        const batch = writeBatch(db)
        for (const docId of chunk) {
          const docRef = doc(db, dbCollections.flashCards, docId)
          batch.delete(docRef)
        }
        await batch.commit()
        deletedCount += chunk.length
      }

      return deletedCount
    } catch (err) {
      console.warn('Failed to batch delete flash cards from Firestore:', err)
      return 0
    }
  },

  /**
   * Update an existing flash card on Firestore by docId
   */
  async updateFlashCard(
    docId: string,
    data: Partial<Omit<IFlashCard, 'docId' | 'id'>>,
  ): Promise<boolean> {
    try {
      if (!docId) return false
      const docRef = doc(db, dbCollections.flashCards, docId)
      await updateDoc(
        docRef,
        stripUndefined({
          ...data,
          updatedAt: data.updatedAt || Date.now(),
        }),
      )
      return true
    } catch (err) {
      console.warn('Failed to update flash card on Firestore:', err)
      return false
    }
  },
}
