import { db, dbCollections } from '@/config/firebaseConfig'
import { requireAuth } from '@/services/firebase/authService'
import {
  ISpeakingSetDoc,
  ISpeakingSetItem,
  TSpeakingSetTargetType,
} from '@/models/speakingSet.model'
import { ECategory, IExample, IItem } from '@/models/item.model'
import { hydrateItemsWithExamples } from '@/services/firebase/dbIntegration'
import { localDb, ISpeakingSetLocalDoc } from '@/services/localDb'
import {
  collection,
  query,
  where,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  documentId,
} from 'firebase/firestore'

const FIRESTORE_IN_QUERY_LIMIT = 30

export const getExampleTargetId = (example: Partial<IExample>): string => {
  if (example.id && String(example.id).trim()) {
    return String(example.id).trim()
  }
  const cleanOrig = (example.origin || '').replace(/<[^>]*>?/gm, '').trim()
  return `${example.itemId || 'ex'}_${cleanOrig}`
}

export const speakingSetApi = {
  /**
   * Get all speaking set items for the current user.
   * Resolves items & examples from localDb first, falling back to Firestore or stored metadata.
   */
  async getSpeakingSet(): Promise<ISpeakingSetItem[]> {
    try {
      const { user, error } = requireAuth()
      if (error || !user) return []

      // 1. Try localDb first (offline-first, synced via syncService)
      let docs: ISpeakingSetLocalDoc[] = []
      try {
        docs = await localDb.speakingSets.where('uid').equals(user.uid).toArray()
      } catch (localErr) {
        console.warn('Failed to read speakingSets from localDb:', localErr)
      }

      // 2. If localDb has no records yet, fetch from Firestore and cache into localDb
      if (docs.length === 0) {
        const q = query(collection(db, dbCollections.speakingSets), where('uid', '==', user.uid))
        const snapshot = await getDocs(q)

        docs = snapshot.docs.map((docSnap) => ({
          speakingSetId: docSnap.id,
          ...(docSnap.data() as ISpeakingSetDoc),
        }))

        if (docs.length > 0) {
          localDb.speakingSets.bulkPut(docs).catch(() => {})
        }
      }

      if (docs.length === 0) return []

      docs.sort((a, b) => (b.added_date || 0) - (a.added_date || 0))

      // Collect item IDs needed for both 'item' entries and 'example' entries with itemId
      const itemIds = Array.from(
        new Set(
          docs
            .map((d) => (d.targetType === 'item' ? d.targetId : d.itemId))
            .filter((id): id is string => Boolean(id) && typeof id === 'string'),
        ),
      )

      const itemsMap = new Map<string, IItem>()

      if (itemIds.length > 0) {
        try {
          const localItems = await localDb.items.bulkGet(itemIds)
          localItems.forEach((localItem) => {
            if (localItem && localItem.id) {
              itemsMap.set(localItem.id, localItem)
            }
          })
        } catch (localErr) {
          console.warn('Failed to load items from localDb for speakingSet:', localErr)
        }

        const missingItemIds = itemIds.filter((id) => !itemsMap.has(id))
        if (missingItemIds.length > 0) {
          for (let i = 0; i < missingItemIds.length; i += FIRESTORE_IN_QUERY_LIMIT) {
            const chunk = missingItemIds.slice(i, i + FIRESTORE_IN_QUERY_LIMIT)
            try {
              const itemsQuery = query(
                collection(db, dbCollections.items),
                where(documentId(), 'in', chunk),
              )
              const itemsSnapshot = await getDocs(itemsQuery)
              itemsSnapshot.forEach((docSnap) => {
                const data = docSnap.data()
                if (!data.is_deleted) {
                  const itemObj = { id: docSnap.id, ...data } as IItem
                  itemsMap.set(docSnap.id, itemObj)
                  localDb.items.put(itemObj).catch(() => {})
                }
              })
            } catch (err) {
              console.error('Error batch fetching missing speakingSet items from Firestore:', err)
              try {
                const docSnaps = await Promise.all(
                  chunk.map((id) => getDoc(doc(db, dbCollections.items, id)).catch(() => null)),
                )
                docSnaps.forEach((docSnap) => {
                  if (docSnap && docSnap.exists()) {
                    const data = docSnap.data()
                    if (!data.is_deleted) {
                      const itemObj = { id: docSnap.id, ...data } as IItem
                      itemsMap.set(docSnap.id, itemObj)
                      localDb.items.put(itemObj).catch(() => {})
                    }
                  }
                })
              } catch (individualErr) {
                console.warn('Individual fallback also failed:', individualErr)
              }
            }
          }
        }

        if (itemsMap.size > 0) {
          const allItems = Array.from(itemsMap.values())
          const hydrated = await hydrateItemsWithExamples(allItems)
          hydrated.forEach((item) => {
            if (item.id) itemsMap.set(item.id, item)
          })
        }
      }

      const result: ISpeakingSetItem[] = []

      for (const entry of docs) {
        if (entry.targetType === 'item') {
          const item = itemsMap.get(entry.targetId)
          if (item) {
            const primaryMeaning = item.meanings?.find((m) => m.common) || item.meanings?.[0]
            result.push({
              speakingSetId: entry.speakingSetId,
              uid: entry.uid,
              targetType: 'item',
              targetId: entry.targetId,
              itemId: item.id,
              origin: item.origin || entry.origin || '',
              translation:
                primaryMeaning?.translation ||
                primaryMeaning?.definition ||
                entry.translation ||
                '',
              catId: item.catId ?? entry.catId,
              meanings: item.meanings,
              level: item.level,
              isCompleted: Boolean(entry.isCompleted),
              added_date: entry.added_date || Date.now(),
              last_update: entry.last_update,
              rawItem: item,
            })
          } else {
            // Fallback if item was deleted or not found
            result.push({
              speakingSetId: entry.speakingSetId,
              uid: entry.uid,
              targetType: 'item',
              targetId: entry.targetId,
              itemId: entry.itemId || entry.targetId,
              origin: entry.origin || '',
              translation: entry.translation || '',
              catId: entry.catId,
              isCompleted: Boolean(entry.isCompleted),
              added_date: entry.added_date || Date.now(),
              last_update: entry.last_update,
            })
          }
          continue
        }

        if (entry.targetType === 'example') {
          let matchedExample: IExample | undefined
          if (entry.itemId && itemsMap.has(entry.itemId)) {
            const parentItem = itemsMap.get(entry.itemId)!
            for (const m of parentItem.meanings || []) {
              for (const ex of (m.examples || []) as any[]) {
                if (ex && typeof ex === 'object') {
                  const exId = getExampleTargetId({ ...ex, itemId: parentItem.id })
                  if (exId === entry.targetId || ex.id === entry.targetId) {
                    matchedExample = {
                      ...ex,
                      id: exId,
                      itemId: parentItem.id,
                      itemOrigin: parentItem.origin,
                      catId: parentItem.catId,
                    }
                    break
                  }
                }
              }
              if (matchedExample) break
            }
          }

          result.push({
            speakingSetId: entry.speakingSetId,
            uid: entry.uid,
            targetType: 'example',
            targetId: entry.targetId,
            itemId: matchedExample?.itemId || entry.itemId,
            itemOrigin: matchedExample?.itemOrigin || entry.itemOrigin,
            origin: matchedExample?.origin || entry.origin || '',
            translation: matchedExample?.translation ?? entry.translation ?? '',
            note: matchedExample?.note || entry.note,
            catId: matchedExample?.catId ?? entry.catId,
            isCompleted: Boolean(entry.isCompleted),
            added_date: entry.added_date || Date.now(),
            last_update: entry.last_update,
            rawExample: matchedExample || {
              id: entry.targetId,
              origin: entry.origin || '',
              translation: entry.translation || '',
              note: entry.note,
              itemId: entry.itemId,
              itemOrigin: entry.itemOrigin,
              catId: entry.catId,
            },
          })
          continue
        }

        // Custom sentence
        result.push({
          speakingSetId: entry.speakingSetId,
          uid: entry.uid,
          targetType: 'custom',
          targetId: entry.targetId,
          origin: entry.origin || '',
          translation: entry.translation ?? '',
          note: entry.note,
          catId: entry.catId ?? ECategory.SENTENCE,
          isCompleted: Boolean(entry.isCompleted),
          added_date: entry.added_date || Date.now(),
          last_update: entry.last_update,
        })
      }

      return result
    } catch (error) {
      console.error('Error fetching speakingSet:', error)
      return []
    }
  },

  async addItem(item: IItem): Promise<{ isSuccess: boolean; message: string }> {
    const { user, error } = requireAuth()
    if (error || !user || !item?.id) {
      return { isSuccess: false, message: 'User not authenticated or invalid item' }
    }

    const checkQuery = query(
      collection(db, dbCollections.speakingSets),
      where('uid', '==', user.uid),
      where('targetType', '==', 'item'),
      where('targetId', '==', item.id),
    )
    const existing = await getDocs(checkQuery)
    if (!existing.empty) {
      return { isSuccess: false, message: `"${item.origin}" already exists in Speaking Set` }
    }

    const primaryMeaning = item.meanings?.find((m) => m.common) || item.meanings?.[0]
    const payload: ISpeakingSetDoc = {
      uid: user.uid,
      targetType: 'item',
      targetId: item.id,
      itemId: item.id,
      origin: item.origin || '',
      translation: primaryMeaning?.translation || primaryMeaning?.definition || '',
      ...(item.catId !== undefined ? { catId: item.catId } : {}),
      isCompleted: false,
      added_date: Date.now(),
      last_update: Date.now(),
    }

    const docRef = await addDoc(collection(db, dbCollections.speakingSets), payload)
    await localDb.speakingSets.put({ ...payload, speakingSetId: docRef.id }).catch(() => {})
    return { isSuccess: true, message: `Added "${item.origin}" to Speaking Set` }
  },

  async addExample(example: IExample): Promise<{ isSuccess: boolean; message: string }> {
    const { user, error } = requireAuth()
    if (error || !user || !example?.origin) {
      return { isSuccess: false, message: 'User not authenticated or invalid example' }
    }

    const targetId = getExampleTargetId(example)
    const checkQuery = query(
      collection(db, dbCollections.speakingSets),
      where('uid', '==', user.uid),
      where('targetType', '==', 'example'),
      where('targetId', '==', targetId),
    )
    const existing = await getDocs(checkQuery)
    if (!existing.empty) {
      return { isSuccess: false, message: 'This example already exists in Speaking Set' }
    }

    const payload: ISpeakingSetDoc = {
      uid: user.uid,
      targetType: 'example',
      targetId,
      ...(example.itemId ? { itemId: example.itemId } : {}),
      ...(example.itemOrigin ? { itemOrigin: example.itemOrigin } : {}),
      origin: example.origin,
      translation: example.translation || '',
      ...(example.note ? { note: example.note } : {}),
      ...(example.catId !== undefined ? { catId: example.catId } : {}),
      isCompleted: false,
      added_date: Date.now(),
      last_update: Date.now(),
    }

    const docRef = await addDoc(collection(db, dbCollections.speakingSets), payload)
    await localDb.speakingSets.put({ ...payload, speakingSetId: docRef.id }).catch(() => {})
    return { isSuccess: true, message: 'Added example to Speaking Set' }
  },

  async addCustom(input: {
    origin: string
    translation?: string
    note?: string
  }): Promise<{ isSuccess: boolean; message: string }> {
    const { user, error } = requireAuth()
    if (error || !user || !input.origin?.trim()) {
      return { isSuccess: false, message: 'Please enter a sentence or phrase to practice' }
    }

    const targetId = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const payload: ISpeakingSetDoc = {
      uid: user.uid,
      targetType: 'custom',
      targetId,
      origin: input.origin.trim(),
      translation: input.translation?.trim() || '',
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      catId: ECategory.SENTENCE,
      isCompleted: false,
      added_date: Date.now(),
      last_update: Date.now(),
    }

    const docRef = await addDoc(collection(db, dbCollections.speakingSets), payload)
    await localDb.speakingSets.put({ ...payload, speakingSetId: docRef.id }).catch(() => {})
    return { isSuccess: true, message: `Added "${payload.origin}" to Speaking Set` }
  },

  async toggleComplete(speakingSetId: string, isCompleted: boolean): Promise<void> {
    const now = Date.now()
    const docRef = doc(db, dbCollections.speakingSets, speakingSetId)
    await updateDoc(docRef, {
      isCompleted,
      last_update: now,
    })
    await localDb.speakingSets
      .update(speakingSetId, { isCompleted, last_update: now })
      .catch(() => {})
  },

  async remove(speakingSetId: string): Promise<void> {
    const docRef = doc(db, dbCollections.speakingSets, speakingSetId)
    await deleteDoc(docRef)
    await localDb.speakingSets.delete(speakingSetId).catch(() => {})
  },

  async removeByTarget(targetType: TSpeakingSetTargetType, targetId: string): Promise<void> {
    const { user, error } = requireAuth()
    if (error || !user || !targetId) return

    const q = query(
      collection(db, dbCollections.speakingSets),
      where('uid', '==', user.uid),
      where('targetType', '==', targetType),
      where('targetId', '==', targetId),
    )
    const snapshot = await getDocs(q)
    await Promise.all(snapshot.docs.map((docSnap) => deleteDoc(docSnap.ref)))
    await localDb.speakingSets
      .where('uid')
      .equals(user.uid)
      .filter((d) => d.targetType === targetType && d.targetId === targetId)
      .delete()
      .catch(() => {})
  },

  async clearCompleted(): Promise<{ isSuccess: boolean; count: number; message: string }> {
    const { user, error } = requireAuth()
    if (error || !user) {
      return { isSuccess: false, count: 0, message: 'User not authenticated' }
    }

    const q = query(
      collection(db, dbCollections.speakingSets),
      where('uid', '==', user.uid),
      where('isCompleted', '==', true),
    )
    const snapshot = await getDocs(q)
    if (snapshot.empty) {
      await localDb.speakingSets
        .where('uid')
        .equals(user.uid)
        .filter((d) => Boolean(d.isCompleted))
        .delete()
        .catch(() => {})
      return { isSuccess: true, count: 0, message: 'No practiced items to clear' }
    }

    await Promise.all(snapshot.docs.map((docSnap) => deleteDoc(docSnap.ref)))
    await localDb.speakingSets
      .where('uid')
      .equals(user.uid)
      .filter((d) => Boolean(d.isCompleted))
      .delete()
      .catch(() => {})
    return {
      isSuccess: true,
      count: snapshot.docs.length,
      message: `Cleared ${snapshot.docs.length} practiced item(s)`,
    }
  },

  async clearAll(): Promise<{ isSuccess: boolean; count: number; message: string }> {
    const { user, error } = requireAuth()
    if (error || !user) {
      return { isSuccess: false, count: 0, message: 'User not authenticated' }
    }

    const q = query(collection(db, dbCollections.speakingSets), where('uid', '==', user.uid))
    const snapshot = await getDocs(q)
    if (snapshot.empty) {
      await localDb.speakingSets
        .where('uid')
        .equals(user.uid)
        .delete()
        .catch(() => {})
      return { isSuccess: true, count: 0, message: 'Speaking Set is already empty' }
    }

    await Promise.all(snapshot.docs.map((docSnap) => deleteDoc(docSnap.ref)))
    await localDb.speakingSets
      .where('uid')
      .equals(user.uid)
      .delete()
      .catch(() => {})
    return {
      isSuccess: true,
      count: snapshot.docs.length,
      message: `Cleared all ${snapshot.docs.length} item(s) from Speaking Set`,
    }
  },

  async setAllCompletion(isCompleted: boolean): Promise<{ isSuccess: boolean; count: number }> {
    const { user, error } = requireAuth()
    if (error || !user) {
      return { isSuccess: false, count: 0 }
    }

    const now = Date.now()
    const q = query(collection(db, dbCollections.speakingSets), where('uid', '==', user.uid))
    const snapshot = await getDocs(q)
    await Promise.all(
      snapshot.docs.map((docSnap) =>
        updateDoc(docSnap.ref, {
          isCompleted,
          last_update: now,
        }),
      ),
    )
    await localDb.speakingSets
      .where('uid')
      .equals(user.uid)
      .modify({ isCompleted, last_update: now })
      .catch(() => {})
    return { isSuccess: true, count: snapshot.docs.length }
  },
}
