import { useCallback, useEffect, useRef, useState } from 'react'
import { useSelector } from '@/core/hooks'
import { hasValidMeaning } from '@/helpers/item'
import {
  ICreateFlashCardPayload,
  IFlashCard,
  IUpdateFlashCardPayload,
} from '@/models/flashCard.model'
import { ECategory, IItem } from '@/models/item.model'
import { flashCardApi } from '@/services/firebase/api/flashCard.api'
import { firebaseAuthService } from '@/services/firebase/authService'
import { localDb, syncService } from '@/services/localDb'

export interface IGenerateRandomSetOptions {
  count?: number
  catId?: ECategory
  mode?: 'replace' | 'append'
}

export interface IGenerateRandomSetResult {
  generatedCount: number
  totalAvailable: number
}

const DEFAULT_RANDOM_COUNT = 10

const getLegacyStorageKey = (uid?: string) => `enmory_local_flashcards_${uid || 'default'}`

const stripHtml = (html?: string): string => {
  if (!html) return ''
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/(&#39;|&apos;|&#039;)/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim()
}

const mapItemToFlashCard = (item: IItem, index: number, uid?: string): IFlashCard => {
  const now = Date.now()
  const meanings = (item.meanings || []).filter(
    (m) => stripHtml(m.translation).length > 0 || stripHtml(m.definition).length > 0,
  )

  const primary = meanings.find((m) => m.common) || meanings[0]
  const backTranslations = meanings.map((m) => stripHtml(m.translation)).filter(Boolean)
  const backDefinitions = meanings.map((m) => stripHtml(m.definition)).filter(Boolean)

  const back =
    backTranslations.length > 0
      ? Array.from(new Set(backTranslations)).join('; ')
      : backDefinitions[0] || ''

  const noteParts: string[] = []
  const ipa =
    primary?.pronunciation?.us || primary?.pronunciation?.uk || primary?.pronunciation?.common
  if (ipa?.trim()) {
    noteParts.push(ipa.trim())
  }
  if (backTranslations.length > 0 && backDefinitions[0]) {
    noteParts.push(backDefinitions[0])
  }
  const firstExample = stripHtml(primary?.examples?.[0]?.origin)
  if (firstExample) {
    noteParts.push(`Ex: ${firstExample}`)
  }

  return {
    id: `fc_${now}_${index}_${Math.random().toString(36).slice(2, 7)}`,
    uid,
    front: stripHtml(item.origin),
    back,
    note: noteParts.length > 0 ? noteParts.join('\n') : undefined,
    sourceItemId: item.id,
    catId: item.catId,
    isMastered: false,
    createdAt: now,
    updatedAt: now,
  }
}

const getCardsForUser = async (uid?: string): Promise<IFlashCard[]> => {
  const all = await localDb.flashCards.toArray()
  const filtered = uid ? all.filter((c) => !c.uid || c.uid === uid) : all
  return filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

const uploadCardsInBackground = (cardsToUpload: IFlashCard[], uid?: string) => {
  if (!uid || cardsToUpload.length === 0) return
  const payload = cardsToUpload.map((c) => ({ ...c, uid: c.uid || uid }))
  flashCardApi
    .batchUploadFlashCards(payload)
    .then(async (uploadedMap) => {
      for (const [localId, docId] of uploadedMap.entries()) {
        await localDb.flashCards.update(localId, { docId, uid }).catch(() => {})
      }
    })
    .catch((err) => {
      console.warn('Background flash card upload error:', err)
    })
}

export const useFlashCards = () => {
  const { user } = useSelector((state) => state.auth)
  const effectiveUid = user?.uid || firebaseAuthService.getCurrentUser()?.uid

  const [cards, setCards] = useState<IFlashCard[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const cardsRef = useRef<IFlashCard[]>(cards)
  cardsRef.current = cards

  const refreshFromDb = useCallback(async () => {
    try {
      const loaded = await getCardsForUser(effectiveUid)
      cardsRef.current = loaded
      setCards(loaded)
    } catch (err) {
      console.warn('Failed to load flash cards from localDb:', err)
    } finally {
      setIsLoading(false)
    }
  }, [effectiveUid])

  // Initial load + migrate legacy localStorage cards + listen for sync updates
  useEffect(() => {
    let cancelled = false

    const init = async () => {
      setIsLoading(true)
      try {
        // 1. Migrate legacy localStorage cards if any
        if (typeof window !== 'undefined') {
          const legacyKey = getLegacyStorageKey(effectiveUid)
          const rawLegacy = window.localStorage.getItem(legacyKey)
          if (rawLegacy) {
            try {
              const parsed = JSON.parse(rawLegacy)
              if (Array.isArray(parsed) && parsed.length > 0) {
                const toMigrate: IFlashCard[] = parsed
                  .filter(
                    (item): item is IFlashCard =>
                      Boolean(item) &&
                      typeof item.id === 'string' &&
                      typeof item.front === 'string' &&
                      typeof item.back === 'string',
                  )
                  .map((item) => ({
                    ...item,
                    uid: item.uid || effectiveUid,
                  }))
                if (toMigrate.length > 0) {
                  await localDb.flashCards.bulkPut(toMigrate)
                  uploadCardsInBackground(
                    toMigrate.filter((c) => !c.docId),
                    effectiveUid,
                  )
                }
              }
              window.localStorage.removeItem(legacyKey)
            } catch {
              // Ignore malformed legacy data
            }
          }
        }

        const loaded = await getCardsForUser(effectiveUid)
        if (!cancelled) {
          cardsRef.current = loaded
          setCards(loaded)
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    init()

    const handleUpdated = () => {
      refreshFromDb()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('enmory:flashcard-updated', handleUpdated)
    }
    return () => {
      cancelled = true
      if (typeof window !== 'undefined') {
        window.removeEventListener('enmory:flashcard-updated', handleUpdated)
      }
    }
  }, [effectiveUid, refreshFromDb])

  const generateRandomSet = useCallback(
    async (options: IGenerateRandomSetOptions = {}): Promise<IGenerateRandomSetResult> => {
      const { count = DEFAULT_RANDOM_COUNT, catId = ECategory.ALL, mode = 'append' } = options

      setIsGenerating(true)
      try {
        const allItems = await localDb.items.toArray()
        const existingSourceIds =
          mode === 'append'
            ? new Set(cardsRef.current.map((c) => c.sourceItemId).filter(Boolean))
            : new Set<string>()

        const candidates = allItems.filter((item) => {
          if (effectiveUid && item.uid && item.uid !== effectiveUid) return false
          if (item.archive || item.deleted_date) return false
          if (!stripHtml(item.origin)) return false
          if (!hasValidMeaning(item)) return false
          if (catId !== ECategory.ALL && Number(item.catId) !== Number(catId)) return false
          if (mode === 'append' && item.id && existingSourceIds.has(item.id)) return false
          return true
        })

        // Fisher-Yates shuffle
        const shuffled = [...candidates]
        for (let i = shuffled.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
        }

        const picked = shuffled.slice(0, Math.max(1, count))
        const generatedCards = picked.map((item, idx) =>
          mapItemToFlashCard(item, idx, effectiveUid),
        )

        if (generatedCards.length > 0) {
          if (mode === 'replace') {
            const oldDocIds = cardsRef.current
              .map((c) => c.docId)
              .filter((d): d is string => Boolean(d))
            if (effectiveUid) {
              await localDb.flashCards.where('uid').equals(effectiveUid).delete()
            } else {
              await localDb.flashCards.clear()
            }
            if (oldDocIds.length > 0) {
              flashCardApi.batchDeleteFlashCards(oldDocIds).catch(() => {})
            }
          }

          await localDb.flashCards.bulkPut(generatedCards)
          await refreshFromDb()
          uploadCardsInBackground(generatedCards, effectiveUid)
        }

        return {
          generatedCount: generatedCards.length,
          totalAvailable: candidates.length,
        }
      } finally {
        setIsGenerating(false)
      }
    },
    [effectiveUid, refreshFromDb],
  )

  const addCard = useCallback(
    async (payload: ICreateFlashCardPayload) => {
      const now = Date.now()
      const newCard: IFlashCard = {
        id: `fc_${now}_${Math.random().toString(36).slice(2, 7)}`,
        uid: effectiveUid,
        front: payload.front.trim(),
        back: payload.back.trim(),
        note: payload.note?.trim() || undefined,
        sourceItemId: payload.sourceItemId,
        catId: payload.catId,
        isMastered: false,
        createdAt: now,
        updatedAt: now,
      }
      await localDb.flashCards.put(newCard)
      await refreshFromDb()
      uploadCardsInBackground([newCard], effectiveUid)
      return newCard
    },
    [effectiveUid, refreshFromDb],
  )

  const updateCard = useCallback(
    async (id: string, payload: IUpdateFlashCardPayload) => {
      const now = Date.now()
      const existing = await localDb.flashCards.get(id)
      if (!existing) return

      const updated: IFlashCard = {
        ...existing,
        ...payload,
        front: payload.front !== undefined ? payload.front.trim() : existing.front,
        back: payload.back !== undefined ? payload.back.trim() : existing.back,
        note: payload.note !== undefined ? payload.note.trim() || undefined : existing.note,
        updatedAt: now,
      }
      await localDb.flashCards.put(updated)
      await refreshFromDb()

      if (effectiveUid && updated.docId) {
        flashCardApi
          .updateFlashCard(updated.docId, {
            front: updated.front,
            back: updated.back,
            note: updated.note,
            isMastered: updated.isMastered,
            lastReviewedAt: updated.lastReviewedAt,
            updatedAt: now,
          })
          .catch(() => {})
      }
    },
    [effectiveUid, refreshFromDb],
  )

  const toggleMastered = useCallback(
    async (id: string, isMastered?: boolean) => {
      const now = Date.now()
      const existing = await localDb.flashCards.get(id)
      if (!existing) return

      const nextMastered = isMastered !== undefined ? isMastered : !existing.isMastered
      await localDb.flashCards.update(id, {
        isMastered: nextMastered,
        lastReviewedAt: now,
        updatedAt: now,
      })
      await refreshFromDb()

      if (effectiveUid) {
        if (existing.docId) {
          flashCardApi
            .updateFlashCard(existing.docId, {
              isMastered: nextMastered,
              lastReviewedAt: now,
              updatedAt: now,
            })
            .catch(() => {})
        } else {
          uploadCardsInBackground(
            [{ ...existing, isMastered: nextMastered, lastReviewedAt: now, updatedAt: now }],
            effectiveUid,
          )
        }
      }
    },
    [effectiveUid, refreshFromDb],
  )

  const removeCard = useCallback(
    async (id: string) => {
      const existing = await localDb.flashCards.get(id)
      await localDb.flashCards.delete(id)
      await refreshFromDb()

      if (effectiveUid && existing?.docId) {
        flashCardApi.deleteFlashCard(existing.docId).catch(() => {})
      }
    },
    [effectiveUid, refreshFromDb],
  )

  const setAllMastered = useCallback(
    async (isMastered: boolean) => {
      const now = Date.now()
      const current = cardsRef.current
      await Promise.all(
        current.map((card) => localDb.flashCards.update(card.id, { isMastered, updatedAt: now })),
      )
      await refreshFromDb()

      if (effectiveUid) {
        for (const card of current) {
          if (card.docId) {
            flashCardApi.updateFlashCard(card.docId, { isMastered, updatedAt: now }).catch(() => {})
          }
        }
      }
    },
    [effectiveUid, refreshFromDb],
  )

  const clearMastered = useCallback(async () => {
    const masteredCards = cardsRef.current.filter((c) => c.isMastered)
    if (masteredCards.length === 0) return

    const idsToDelete = masteredCards.map((c) => c.id)
    const docIdsToDelete = masteredCards.map((c) => c.docId).filter((d): d is string => Boolean(d))

    await localDb.flashCards.bulkDelete(idsToDelete)
    await refreshFromDb()

    if (effectiveUid && docIdsToDelete.length > 0) {
      flashCardApi.batchDeleteFlashCards(docIdsToDelete).catch(() => {})
    }
  }, [effectiveUid, refreshFromDb])

  const clearAll = useCallback(async () => {
    const docIdsToDelete = cardsRef.current
      .map((c) => c.docId)
      .filter((d): d is string => Boolean(d))

    if (effectiveUid) {
      await localDb.flashCards.where('uid').equals(effectiveUid).delete()
    } else {
      await localDb.flashCards.clear()
    }
    await refreshFromDb()

    if (effectiveUid && docIdsToDelete.length > 0) {
      flashCardApi.batchDeleteFlashCards(docIdsToDelete).catch(() => {})
    }
  }, [effectiveUid, refreshFromDb])

  const syncWithServer = useCallback(async () => {
    setIsSyncing(true)
    try {
      const res = await syncService.sync({ mode: 'sync', type: 'flashCard' })
      await refreshFromDb()
      return res
    } finally {
      setIsSyncing(false)
    }
  }, [refreshFromDb])

  const isItemInFlashCard = useCallback(
    (itemId?: string) => {
      if (!itemId) return false
      return cards.some((c) => c.sourceItemId === itemId)
    },
    [cards],
  )

  const toggleItemInFlashCard = useCallback(
    async (item: IItem): Promise<{ isSuccess: boolean; message: string }> => {
      if (!item?.id) {
        return { isSuccess: false, message: 'Invalid item.' }
      }
      const existing = cardsRef.current.find((c) => c.sourceItemId === item.id)
      if (existing) {
        await removeCard(existing.id)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('enmory:flashcard-updated'))
        }
        return { isSuccess: true, message: `Removed "${stripHtml(item.origin)}" from Flash Card!` }
      }

      const newCard = mapItemToFlashCard(item, 0, effectiveUid)
      await localDb.flashCards.put(newCard)
      await refreshFromDb()
      uploadCardsInBackground([newCard], effectiveUid)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('enmory:flashcard-updated'))
      }
      return { isSuccess: true, message: `Added "${stripHtml(item.origin)}" to Flash Card!` }
    },
    [effectiveUid, refreshFromDb, removeCard],
  )

  return {
    cards,
    isLoading,
    isGenerating,
    isSyncing,
    isItemInFlashCard,
    toggleItemInFlashCard,
    generateRandomSet,
    addCard,
    updateCard,
    toggleMastered,
    removeCard,
    setAllMastered,
    clearMastered,
    clearAll,
    syncWithServer,
  }
}
