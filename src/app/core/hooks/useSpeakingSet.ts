import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { speakingSetApi, getExampleTargetId } from '@/services/firebase/api/speakingSet.api'
import { firebaseAuthService } from '@/services/firebase/authService'
import { IExample, IItem } from '@/models/item.model'
import { ISpeakingSetItem } from '@/models/speakingSet.model'
import { useMemo, useCallback } from 'react'
import { useSelector } from './redux'

export const speakingSetKeys = {
  all: ['speakingSet'] as const,
  list: (uid?: string) =>
    uid
      ? ([...speakingSetKeys.all, 'list', uid] as const)
      : ([...speakingSetKeys.all, 'list'] as const),
}

export const useSpeakingSet = () => {
  const queryClient = useQueryClient()
  const { user } = useSelector((state) => state.auth)
  const currentUid = user?.uid || firebaseAuthService.getCurrentUser()?.uid

  const queryKey = useMemo(() => speakingSetKeys.list(currentUid), [currentUid])

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      return await speakingSetApi.getSpeakingSet()
    },
    enabled: !!currentUid,
    refetchOnWindowFocus: true,
  })

  const toggleMutation = useMutation({
    mutationFn: async ({
      speakingSetId,
      isCompleted,
    }: {
      speakingSetId: string
      isCompleted: boolean
    }) => {
      return await speakingSetApi.toggleComplete(speakingSetId, isCompleted)
    },
    onMutate: async ({ speakingSetId, isCompleted }) => {
      await queryClient.cancelQueries({ queryKey: speakingSetKeys.all })
      const previous = queryClient.getQueryData<ISpeakingSetItem[]>(queryKey)

      if (previous) {
        queryClient.setQueryData<ISpeakingSetItem[]>(
          queryKey,
          previous.map((item) =>
            item.speakingSetId === speakingSetId ? { ...item, isCompleted } : item,
          ),
        )
      }

      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
    },
  })

  const removeMutation = useMutation({
    mutationFn: async (speakingSetId: string) => {
      return await speakingSetApi.remove(speakingSetId)
    },
    onMutate: async (speakingSetId: string) => {
      await queryClient.cancelQueries({ queryKey: speakingSetKeys.all })
      const previous = queryClient.getQueryData<ISpeakingSetItem[]>(queryKey)

      if (previous) {
        queryClient.setQueryData<ISpeakingSetItem[]>(
          queryKey,
          previous.filter((item) => item.speakingSetId !== speakingSetId),
        )
      }

      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
    },
  })

  const removeByTargetMutation = useMutation({
    mutationFn: async ({
      targetType,
      targetId,
    }: {
      targetType: 'item' | 'example'
      targetId: string
    }) => {
      return await speakingSetApi.removeByTarget(targetType, targetId)
    },
    onMutate: async ({ targetType, targetId }) => {
      await queryClient.cancelQueries({ queryKey: speakingSetKeys.all })
      const previous = queryClient.getQueryData<ISpeakingSetItem[]>(queryKey)

      if (previous) {
        queryClient.setQueryData<ISpeakingSetItem[]>(
          queryKey,
          previous.filter(
            (item) => !(item.targetType === targetType && item.targetId === targetId),
          ),
        )
      }

      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
    },
  })

  const addItemMutation = useMutation({
    mutationFn: async (item: IItem) => {
      return await speakingSetApi.addItem(item)
    },
    onSuccess: (result) => {
      if (result.isSuccess) {
        queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
      }
    },
  })

  const addExampleMutation = useMutation({
    mutationFn: async (example: IExample) => {
      return await speakingSetApi.addExample(example)
    },
    onSuccess: (result) => {
      if (result.isSuccess) {
        queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
      }
    },
  })

  const addCustomMutation = useMutation({
    mutationFn: async (input: { origin: string; translation?: string; note?: string }) => {
      return await speakingSetApi.addCustom(input)
    },
    onSuccess: (result) => {
      if (result.isSuccess) {
        queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
      }
    },
  })

  const clearCompletedMutation = useMutation({
    mutationFn: async () => {
      return await speakingSetApi.clearCompleted()
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: speakingSetKeys.all })
      const previous = queryClient.getQueryData<ISpeakingSetItem[]>(queryKey)
      if (previous) {
        queryClient.setQueryData<ISpeakingSetItem[]>(
          queryKey,
          previous.filter((item) => !item.isCompleted),
        )
      }
      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
    },
  })

  const clearAllMutation = useMutation({
    mutationFn: async () => {
      return await speakingSetApi.clearAll()
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: speakingSetKeys.all })
      const previous = queryClient.getQueryData<ISpeakingSetItem[]>(queryKey)
      queryClient.setQueryData<ISpeakingSetItem[]>(queryKey, [])
      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
    },
  })

  const setAllCompletionMutation = useMutation({
    mutationFn: async (isCompleted: boolean) => {
      return await speakingSetApi.setAllCompletion(isCompleted)
    },
    onMutate: async (isCompleted: boolean) => {
      await queryClient.cancelQueries({ queryKey: speakingSetKeys.all })
      const previous = queryClient.getQueryData<ISpeakingSetItem[]>(queryKey)
      if (previous) {
        queryClient.setQueryData<ISpeakingSetItem[]>(
          queryKey,
          previous.map((item) => ({ ...item, isCompleted })),
        )
      }
      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: speakingSetKeys.all })
    },
  })

  const speakingSet = query.data || []
  const isLoading =
    (!!currentUid && query.isLoading) || (!!currentUid && query.isPending && !query.data)

  const itemMap = useMemo(() => {
    const map = new Map<string, ISpeakingSetItem>()
    speakingSet.forEach((entry) => {
      if (entry.targetType === 'item' && entry.targetId) {
        map.set(entry.targetId, entry)
      }
    })
    return map
  }, [speakingSet])

  const exampleMap = useMemo(() => {
    const map = new Map<string, ISpeakingSetItem>()
    speakingSet.forEach((entry) => {
      if (entry.targetType === 'example' && entry.targetId) {
        map.set(entry.targetId, entry)
      }
    })
    return map
  }, [speakingSet])

  const isItemInSpeakingSet = useCallback(
    (itemId?: string) => {
      if (!itemId) return false
      return itemMap.has(itemId)
    },
    [itemMap],
  )

  const isExampleInSpeakingSet = useCallback(
    (example?: Partial<IExample>) => {
      if (!example) return false
      const targetId = getExampleTargetId(example)
      return exampleMap.has(targetId)
    },
    [exampleMap],
  )

  const toggleItemInSpeakingSet = useCallback(
    async (item: IItem) => {
      if (!item.id) {
        return { isSuccess: false, message: 'Invalid item ID' }
      }
      if (isItemInSpeakingSet(item.id)) {
        const existing = itemMap.get(item.id)
        if (existing?.speakingSetId) {
          await removeMutation.mutateAsync(existing.speakingSetId)
        } else {
          await removeByTargetMutation.mutateAsync({ targetType: 'item', targetId: item.id })
        }
        return { isSuccess: true, message: `Removed "${item.origin}" from Speaking Set` }
      }
      return await addItemMutation.mutateAsync(item)
    },
    [isItemInSpeakingSet, itemMap, removeMutation, removeByTargetMutation, addItemMutation],
  )

  const toggleExampleInSpeakingSet = useCallback(
    async (example: IExample) => {
      const targetId = getExampleTargetId(example)
      if (!targetId) {
        return { isSuccess: false, message: 'Invalid example' }
      }
      if (exampleMap.has(targetId)) {
        const existing = exampleMap.get(targetId)
        if (existing?.speakingSetId) {
          await removeMutation.mutateAsync(existing.speakingSetId)
        } else {
          await removeByTargetMutation.mutateAsync({ targetType: 'example', targetId })
        }
        return { isSuccess: true, message: 'Removed example from Speaking Set' }
      }
      return await addExampleMutation.mutateAsync(example)
    },
    [exampleMap, removeMutation, removeByTargetMutation, addExampleMutation],
  )

  return {
    speakingSet,
    isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    toggleItem: (speakingSetId: string, isCompleted: boolean) =>
      toggleMutation.mutate({ speakingSetId, isCompleted }),
    removeItem: (speakingSetId: string) => removeMutation.mutateAsync(speakingSetId),
    addItem: (item: IItem) => addItemMutation.mutateAsync(item),
    addExample: (example: IExample) => addExampleMutation.mutateAsync(example),
    addCustom: (input: { origin: string; translation?: string; note?: string }) =>
      addCustomMutation.mutateAsync(input),
    clearCompleted: () => clearCompletedMutation.mutateAsync(),
    isClearingCompleted: clearCompletedMutation.isPending,
    clearAll: () => clearAllMutation.mutateAsync(),
    isClearingAll: clearAllMutation.isPending,
    setAllCompletion: (isCompleted: boolean) => setAllCompletionMutation.mutateAsync(isCompleted),
    isSettingAllCompletion: setAllCompletionMutation.isPending,
    isItemInSpeakingSet,
    isExampleInSpeakingSet,
    toggleItemInSpeakingSet,
    toggleExampleInSpeakingSet,
  }
}
