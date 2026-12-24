import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Checkbox,
  Dropdown,
  Empty,
  Input,
  Modal,
  Pagination,
  Popover,
  Progress,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
  theme,
} from 'antd'
import {
  CheckCircleOutlined,
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  EyeOutlined,
  LeftOutlined,
  MoreOutlined,
  ReloadOutlined,
  RetweetOutlined,
  RightOutlined,
  SearchOutlined,
  SoundOutlined,
  SwapOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  UndoOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons'
import clsx from 'clsx'
import { getCategory } from '@/helpers/item'
import { useItemModal, usePrompt } from '@/helpers/hooks'
import { IFlashCard } from '@/models/flashCard.model'
import { ECategory, IItem } from '@/models/item.model'
import { useFlashCards } from './useFlashCards'
import styles from './flashCard.module.scss'

type ViewMode = 'study' | 'list'
type StudyScope = 'learning' | 'all'
type ListFilter = 'all' | 'learning' | 'mastered'

const PAGE_SIZE = 10
const SWIPE_THRESHOLD = 80
const SWIPE_DEADZONE = 8

const speakLocalText = (text: string) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-US'
  window.speechSynthesis.speak(utterance)
}

export const FlashCard: React.FC = () => {
  const { token } = theme.useToken()
  const { message, confirm } = usePrompt()
  const { openItemModal } = useItemModal()
  const {
    cards,
    isLoading,
    isGenerating,
    isSyncing,
    generateRandomSet,
    toggleMastered,
    removeCard,
    setAllMastered,
    clearMastered,
    clearAll,
    syncWithServer,
  } = useFlashCards()

  const [viewMode, setViewMode] = useState<ViewMode>('study')
  const [studyScope, setStudyScope] = useState<StudyScope>('learning')
  const [listFilter, setListFilter] = useState<ListFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)

  const [currentIndex, setCurrentIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)
  const [shuffleOrder, setShuffleOrder] = useState<string[]>([])

  const [dragX, setDragX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [swipeExitDirection, setSwipeExitDirection] = useState<'left' | 'right' | null>(null)

  const pointerStateRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    startTime: number
    isHorizontalSwipe: boolean
    hasMoved: boolean
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    isHorizontalSwipe: false,
    hasMoved: false,
  })
  const suppressClickRef = useRef(false)
  const swipeTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (swipeTimeoutRef.current !== null) {
        window.clearTimeout(swipeTimeoutRef.current)
      }
    }
  }, [])

  const [isRandomPopoverOpen, setIsRandomPopoverOpen] = useState(false)
  const [randomCount, setRandomCount] = useState<number>(10)
  const [randomCatId, setRandomCatId] = useState<ECategory>(ECategory.ALL)
  const [randomMode, setRandomMode] = useState<'replace' | 'append'>('append')

  const [viewingCard, setViewingCard] = useState<IFlashCard | null>(null)

  const total = cards.length
  const masteredCount = useMemo(() => cards.filter((c) => c.isMastered).length, [cards])
  const learningCount = total - masteredCount
  const percent = total > 0 ? Math.round((masteredCount / total) * 100) : 0

  const studyDeck = useMemo(() => {
    const base = studyScope === 'learning' ? cards.filter((c) => !c.isMastered) : [...cards]
    if (shuffleOrder.length === 0) return base

    const orderMap = new Map(shuffleOrder.map((id, idx) => [id, idx]))
    return [...base].sort((a, b) => {
      const idxA = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER
      const idxB = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER
      return idxA - idxB
    })
  }, [cards, studyScope, shuffleOrder])

  const safeStudyIndex = studyDeck.length > 0 ? Math.min(currentIndex, studyDeck.length - 1) : 0
  const activeCard = studyDeck[safeStudyIndex]

  const filteredList = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return cards.filter((card) => {
      if (listFilter === 'learning' && card.isMastered) return false
      if (listFilter === 'mastered' && !card.isMastered) return false
      if (!query) return true
      return (
        card.front.toLowerCase().includes(query) ||
        card.back.toLowerCase().includes(query) ||
        (card.note && card.note.toLowerCase().includes(query))
      )
    })
  }, [cards, listFilter, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE))
  const safeCurrentPage = Math.min(currentPage, totalPages)
  const paginatedList = useMemo(() => {
    const start = (safeCurrentPage - 1) * PAGE_SIZE
    return filteredList.slice(start, start + PAGE_SIZE)
  }, [filteredList, safeCurrentPage])

  const handleViewCard = (card: IFlashCard) => {
    if (card.sourceItemId) {
      openItemModal('view', { id: card.sourceItemId } as IItem)
    } else {
      setViewingCard(card)
    }
  }

  const handleCopyText = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(trimmed)
      } else {
        const textArea = document.createElement('textarea')
        textArea.value = trimmed
        textArea.style.position = 'fixed'
        textArea.style.opacity = '0'
        document.body.appendChild(textArea)
        textArea.select()
        document.execCommand('copy')
        document.body.removeChild(textArea)
      }
      message({ type: 'success', content: `Copied "${trimmed}"!` })
    } catch {
      message({ type: 'error', content: 'Failed to copy to clipboard.' })
    }
  }

  const handleDeleteCard = (card: IFlashCard) => {
    confirm({
      title: 'Delete flash card?',
      content: `Remove "${card.front}" from your local flash cards?`,
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: () => {
        removeCard(card.id)
        setIsFlipped(false)
        message({ type: 'success', content: 'Deleted flash card!' })
      },
    })
  }

  const handleShuffle = () => {
    if (studyDeck.length <= 1) return
    const ids = studyDeck.map((c) => c.id)
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    setShuffleOrder(ids)
    setCurrentIndex(0)
    setIsFlipped(false)
    message({ type: 'info', content: 'Shuffled cards!' })
  }

  const goToCard = (nextIdx: number) => {
    if (studyDeck.length === 0) return
    const wrapped = (nextIdx + studyDeck.length) % studyDeck.length
    setCurrentIndex(wrapped)
    setIsFlipped(false)
  }

  const handleReviewDecision = (mastered: boolean) => {
    if (!activeCard) return
    toggleMastered(activeCard.id, mastered)
    setIsFlipped(false)

    if (mastered && studyScope === 'learning') {
      // Current card leaves the 'learning' deck; keep index clamped
      if (safeStudyIndex >= studyDeck.length - 1) {
        setCurrentIndex(0)
      }
    } else {
      goToCard(safeStudyIndex + 1)
    }
  }

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeExitDirection !== null) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, a, input, textarea, select')) return

    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      isHorizontalSwipe: false,
      hasMoved: false,
    }
  }

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current
    if (state.pointerId !== e.pointerId) return

    const dx = e.clientX - state.startX
    const dy = e.clientY - state.startY

    if (!state.isHorizontalSwipe) {
      if (Math.abs(dx) < SWIPE_DEADZONE && Math.abs(dy) < SWIPE_DEADZONE) return
      if (Math.abs(dx) > Math.abs(dy)) {
        state.isHorizontalSwipe = true
        state.hasMoved = true
        setIsDragging(true)
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // Ignore pointer capture errors on unsupported targets
        }
      } else {
        // Let vertical scrolling proceed without interference
        state.pointerId = null
        return
      }
    }

    if (state.isHorizontalSwipe) {
      setDragX(dx)
    }
  }

  const handleCardPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current
    if (state.pointerId !== e.pointerId) return

    const { startX, startTime, isHorizontalSwipe, hasMoved } = state
    state.pointerId = null
    setIsDragging(false)

    if (hasMoved) {
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 50)
    }

    if (e.type === 'pointerup' && isHorizontalSwipe) {
      const dx = e.clientX - startX
      const elapsed = Math.max(1, Date.now() - startTime)
      const velocity = Math.abs(dx) / elapsed
      const shouldSwipe =
        Math.abs(dx) >= SWIPE_THRESHOLD || (Math.abs(dx) >= 40 && velocity >= 0.45)

      if (shouldSwipe) {
        const direction = dx > 0 ? 'right' : 'left'
        setSwipeExitDirection(direction)
        setDragX(direction === 'right' ? 360 : -360)

        if (swipeTimeoutRef.current !== null) {
          window.clearTimeout(swipeTimeoutRef.current)
        }
        swipeTimeoutRef.current = window.setTimeout(() => {
          handleReviewDecision(direction === 'left')
          setSwipeExitDirection(null)
          setDragX(0)
          swipeTimeoutRef.current = null
        }, 200)
        return
      }
    }

    setDragX(0)
  }

  const swipeRightOpacity = dragX > 16 ? Math.min(1, (dragX - 16) / 64) : 0
  const swipeLeftOpacity = dragX < -16 ? Math.min(1, (-dragX - 16) / 64) : 0

  const handleGenerateRandom = async (
    override?: Partial<{ count: number; catId: ECategory; mode: 'replace' | 'append' }>,
  ) => {
    const count = override?.count ?? randomCount
    const catId = override?.catId ?? randomCatId
    const mode = override?.mode ?? randomMode

    const { generatedCount } = await generateRandomSet({ count, catId, mode })
    setIsRandomPopoverOpen(false)

    if (generatedCount === 0) {
      message({
        type: 'warning',
        content: 'No matching items found in local library to create flash cards.',
      })
      return
    }

    setShuffleOrder([])
    setCurrentIndex(0)
    setIsFlipped(false)
    if (mode === 'replace') {
      setStudyScope('learning')
    }
    message({
      type: 'success',
      content: `Generated ${generatedCount} random flash card(s) from items!`,
    })
  }

  const randomPopoverContent = (
    <div style={{ width: 240, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>Random Set from Items</div>

      <div>
        <div style={{ fontSize: 12, color: token.colorTextSecondary, marginBottom: 4 }}>
          Number of cards
        </div>
        <Segmented
          block
          size='small'
          value={randomCount}
          onChange={(val) => setRandomCount(Number(val))}
          options={[
            { label: '5', value: 5 },
            { label: '10', value: 10 },
            { label: '15', value: 15 },
            { label: '20', value: 20 },
          ]}
        />
      </div>

      <div>
        <div style={{ fontSize: 12, color: token.colorTextSecondary, marginBottom: 4 }}>
          Category
        </div>
        <Select
          size='small'
          style={{ width: '100%' }}
          value={randomCatId}
          onChange={(val) => setRandomCatId(val)}
          options={[
            { label: 'All Categories', value: ECategory.ALL },
            { label: 'Word', value: ECategory.WORD },
            { label: 'Phrase', value: ECategory.PHRASE },
            { label: 'Idiom', value: ECategory.IDIOM },
            { label: 'Slang', value: ECategory.SLANG },
            { label: 'Collocation', value: ECategory.COLLOCATION },
            { label: 'Sentence', value: ECategory.SENTENCE },
          ]}
        />
      </div>

      <div>
        <div style={{ fontSize: 12, color: token.colorTextSecondary, marginBottom: 4 }}>Action</div>
        <Segmented
          block
          size='small'
          value={randomMode}
          onChange={(val) => setRandomMode(val as 'replace' | 'append')}
          options={[
            { label: 'Replace Set', value: 'replace' },
            { label: 'Add to Set', value: 'append' },
          ]}
        />
      </div>

      <Button
        type='primary'
        size='small'
        block
        icon={<ThunderboltOutlined />}
        loading={isGenerating}
        onClick={() => handleGenerateRandom()}
      >
        Generate
      </Button>
    </div>
  )

  const handleSync = async () => {
    try {
      const res = await syncWithServer()
      if (res.isSuccess) {
        message({
          type: 'success',
          content: `Synced flash cards (${res.totalFlashCards ?? cards.length} total)!`,
        })
      } else {
        message({
          type: 'warning',
          content: res.message || 'Could not sync flash cards.',
        })
      }
    } catch (err: any) {
      message({
        type: 'error',
        content: err?.message || 'Failed to sync flash cards.',
      })
    }
  }

  const headerMenuItems = [
    {
      key: 'sync',
      icon: <SyncOutlined spin={isSyncing} />,
      label: isSyncing ? 'Syncing...' : 'Sync with Cloud',
      disabled: isSyncing,
      onClick: handleSync,
    },
    {
      key: 'shuffle',
      icon: <SwapOutlined />,
      label: 'Shuffle Deck',
      disabled: studyDeck.length <= 1,
      onClick: handleShuffle,
    },
    {
      key: 'reset-progress',
      icon: <UndoOutlined />,
      label: 'Reset All',
      disabled: masteredCount === 0,
      onClick: () => {
        setAllMastered(false)
        setCurrentIndex(0)
        setIsFlipped(false)
        message({ type: 'success', content: 'All cards marked as learning.' })
      },
    },
    {
      key: 'clear-mastered',
      icon: <ClearOutlined />,
      label: 'Clear Mastered',
      disabled: masteredCount === 0,
      onClick: () => {
        clearMastered()
        setIsFlipped(false)
        message({ type: 'success', content: 'Cleared mastered cards.' })
      },
    },
    {
      type: 'divider' as const,
    },
    {
      key: 'clear-all',
      danger: true,
      icon: <DeleteOutlined />,
      label: 'Delete All Cards',
      disabled: total === 0,
      onClick: () => {
        confirm({
          title: 'Delete all local flash cards?',
          content: 'This will permanently delete all locally saved flash cards.',
          okText: 'Delete All',
          okButtonProps: { danger: true },
          onOk: () => {
            clearAll()
            setCurrentIndex(0)
            setIsFlipped(false)
            message({ type: 'success', content: 'Deleted all local flash cards.' })
          },
        })
      },
    },
  ]

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.topRow}>
          <div className={styles.progressContainer}>
            <div className={styles.progressHeader}>
              <span className={styles.progressText}>
                <strong>{masteredCount}</strong> / {total} mastered
              </span>
              <span className={styles.percentText}>{percent}%</span>
            </div>
            <Progress
              percent={percent}
              showInfo={false}
              size='small'
              strokeColor={token.colorSuccess}
              className={styles.progressBar}
            />
          </div>

          <div className={styles.topActions}>
            <Popover
              trigger='click'
              placement='bottomRight'
              open={isRandomPopoverOpen}
              onOpenChange={setIsRandomPopoverOpen}
              content={randomPopoverContent}
            >
              <Tooltip title='Generate random set from items'>
                <Button
                  type='primary'
                  size='small'
                  icon={<ThunderboltOutlined />}
                  loading={isGenerating}
                >
                  Random
                </Button>
              </Tooltip>
            </Popover>
            <Dropdown trigger={['click']} placement='bottomRight' menu={{ items: headerMenuItems }}>
              <Button size='small' icon={<MoreOutlined />} />
            </Dropdown>
          </div>
        </div>

        <div className={styles.toolbarRow}>
          <Segmented
            size='small'
            value={viewMode}
            onChange={(val) => {
              setViewMode(val as ViewMode)
              setIsFlipped(false)
            }}
            options={[
              {
                label: 'Study',
                value: 'study',
                icon: <RetweetOutlined />,
              },
              {
                label: `List (${total})`,
                value: 'list',
                icon: <UnorderedListOutlined />,
              },
            ]}
          />

          {viewMode === 'study' && total > 0 && (
            <Segmented
              size='small'
              value={studyScope}
              onChange={(val) => {
                setStudyScope(val as StudyScope)
                setCurrentIndex(0)
                setIsFlipped(false)
              }}
              options={[
                { label: `Learn (${learningCount})`, value: 'learning' },
                { label: `All (${total})`, value: 'all' },
              ]}
            />
          )}
        </div>
      </div>

      {isLoading ? (
        <div className={styles.emptyState}>
          <Spin size='small' />
        </div>
      ) : total === 0 ? (
        <div className={styles.emptyState}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description='No local flash cards yet. Generate randomly from your items!'
          />
          <Button
            type='primary'
            icon={<ThunderboltOutlined />}
            loading={isGenerating}
            onClick={() => handleGenerateRandom({ count: 10, mode: 'replace' })}
          >
            Random from Items
          </Button>
        </div>
      ) : viewMode === 'study' ? (
        studyDeck.length === 0 ? (
          <div className={styles.emptyState}>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description='All flash cards are mastered!'
            />
            <Space>
              <Button onClick={() => setStudyScope('all')}>Review All ({total})</Button>
              <Button
                icon={<ReloadOutlined />}
                onClick={() => {
                  setAllMastered(false)
                  setCurrentIndex(0)
                  setIsFlipped(false)
                }}
              >
                Reset Progress
              </Button>
            </Space>
          </div>
        ) : (
          activeCard && (
            <>
              <div
                className={styles.cardStage}
                style={{ cursor: isDragging ? 'grabbing' : 'pointer' }}
                onPointerDown={handleCardPointerDown}
                onPointerMove={handleCardPointerMove}
                onPointerUp={handleCardPointerEnd}
                onPointerCancel={handleCardPointerEnd}
                onClick={() => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false
                    return
                  }
                  if (swipeExitDirection !== null) return
                  setIsFlipped((prev) => !prev)
                }}
                role='button'
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    setIsFlipped((prev) => !prev)
                  }
                }}
              >
                <div
                  key={activeCard.id}
                  className={styles.cardSwipeWrapper}
                  style={{
                    transform:
                      dragX !== 0
                        ? `translate3d(${dragX}px, ${Math.min(20, Math.abs(dragX) * 0.04)}px, 0) rotate(${Math.max(-14, Math.min(14, dragX * 0.045))}deg)`
                        : undefined,
                    opacity: swipeExitDirection ? 0 : 1,
                    transition: isDragging
                      ? 'none'
                      : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease',
                  }}
                >
                  {swipeRightOpacity > 0 && (
                    <div
                      className={clsx(styles.swipeBadge, styles.swipeBadgeRight)}
                      style={{
                        opacity: swipeRightOpacity,
                        color: token.colorWarning,
                        backgroundColor: token.colorBgElevated,
                      }}
                    >
                      <ReloadOutlined /> Still Learning
                    </div>
                  )}
                  {swipeLeftOpacity > 0 && (
                    <div
                      className={clsx(styles.swipeBadge, styles.swipeBadgeLeft)}
                      style={{
                        opacity: swipeLeftOpacity,
                        color: token.colorSuccess,
                        backgroundColor: token.colorBgElevated,
                      }}
                    >
                      <CheckCircleOutlined /> Got It
                    </div>
                  )}
                  <div className={clsx(styles.cardInner, isFlipped && styles.flipped)}>
                    {/* Front Face */}
                    <div
                      className={styles.cardFace}
                      style={{
                        backgroundColor: token.colorBgContainer,
                        borderColor: token.colorBorder,
                      }}
                    >
                      <div className={styles.cardFaceHeader}>
                        <Space size={4}>
                          {activeCard.catId !== undefined && getCategory(activeCard.catId) && (
                            <Tag style={{ margin: 0 }}>{getCategory(activeCard.catId)}</Tag>
                          )}
                          {activeCard.isMastered && (
                            <Tag color='green' style={{ margin: 0 }}>
                              Mastered
                            </Tag>
                          )}
                        </Space>
                        <Space size={2} onClick={(e) => e.stopPropagation()}>
                          <Tooltip title='View'>
                            <Button
                              type='text'
                              size='small'
                              icon={<EyeOutlined />}
                              onClick={() => handleViewCard(activeCard)}
                            />
                          </Tooltip>
                          <Tooltip title='Copy'>
                            <Button
                              type='text'
                              size='small'
                              icon={<CopyOutlined />}
                              onClick={() => handleCopyText(activeCard.front)}
                            />
                          </Tooltip>
                          <Tooltip title='Listen'>
                            <Button
                              type='text'
                              size='small'
                              icon={<SoundOutlined />}
                              onClick={() => speakLocalText(activeCard.front)}
                            />
                          </Tooltip>
                        </Space>
                      </div>

                      <div className={styles.cardFaceBody}>
                        <div className={styles.cardMainText} style={{ color: token.colorText }}>
                          {activeCard.front}
                        </div>
                      </div>

                      <div
                        className={styles.cardFaceFooter}
                        style={{ color: token.colorTextTertiary }}
                      >
                        <span>Click to flip • Swipe left / right</span>
                        <span>
                          {safeStudyIndex + 1} / {studyDeck.length}
                        </span>
                      </div>
                    </div>

                    {/* Back Face */}
                    <div
                      className={clsx(styles.cardFace, styles.cardBack)}
                      style={{
                        backgroundColor: token.colorFillAlter,
                        borderColor: token.colorPrimaryBorder,
                      }}
                    >
                      <div className={styles.cardFaceHeader}>
                        {activeCard.catId !== undefined && getCategory(activeCard.catId) && (
                          <Tag style={{ margin: 0 }}>{getCategory(activeCard.catId)}</Tag>
                        )}
                        <Space size={2} onClick={(e) => e.stopPropagation()}>
                          <Tooltip title='View'>
                            <Button
                              type='text'
                              size='small'
                              icon={<EyeOutlined />}
                              onClick={() => handleViewCard(activeCard)}
                            />
                          </Tooltip>
                          <Tooltip title='Copy'>
                            <Button
                              type='text'
                              size='small'
                              icon={<CopyOutlined />}
                              onClick={() => handleCopyText(activeCard.back)}
                            />
                          </Tooltip>
                          <Tooltip title='Listen'>
                            <Button
                              type='text'
                              size='small'
                              icon={<SoundOutlined />}
                              onClick={() => speakLocalText(activeCard.back)}
                            />
                          </Tooltip>
                        </Space>
                      </div>

                      <div className={styles.cardFaceBody}>
                        <div className={styles.cardMainText} style={{ color: token.colorText }}>
                          {activeCard.back}
                        </div>
                        {activeCard.note && (
                          <div
                            className={styles.cardNoteText}
                            style={{ color: token.colorTextSecondary }}
                          >
                            {activeCard.note}
                          </div>
                        )}
                      </div>

                      <div
                        className={styles.cardFaceFooter}
                        style={{ color: token.colorTextTertiary }}
                      >
                        <span>Click to flip back • Swipe left / right</span>
                        <span>
                          {safeStudyIndex + 1} / {studyDeck.length}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.studyNavRow}>
                <Button
                  size='small'
                  icon={<LeftOutlined />}
                  disabled={studyDeck.length <= 1}
                  onClick={() => goToCard(safeStudyIndex - 1)}
                >
                  Prev
                </Button>

                <Space size={6}>
                  <Tooltip title='Shuffle'>
                    <Button
                      size='small'
                      icon={<SwapOutlined />}
                      disabled={studyDeck.length <= 1}
                      onClick={handleShuffle}
                    >
                      Shuffle
                    </Button>
                  </Tooltip>
                  <Button
                    size='small'
                    icon={<RetweetOutlined />}
                    onClick={() => setIsFlipped((prev) => !prev)}
                  >
                    Flip
                  </Button>
                </Space>

                <Button
                  size='small'
                  disabled={studyDeck.length <= 1}
                  onClick={() => goToCard(safeStudyIndex + 1)}
                >
                  Next <RightOutlined />
                </Button>
              </div>

              <div className={styles.studyActionRow}>
                <Button icon={<ReloadOutlined />} onClick={() => handleReviewDecision(false)}>
                  Still Learning
                </Button>
                <Button
                  type='primary'
                  icon={<CheckCircleOutlined />}
                  onClick={() => handleReviewDecision(true)}
                >
                  Got It
                </Button>
              </div>
            </>
          )
        )
      ) : (
        <>
          <div className={styles.toolbarRow}>
            <Input
              size='small'
              allowClear
              prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
              placeholder='Search cards...'
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setCurrentPage(1)
              }}
              style={{ flex: 1, minWidth: 140 }}
            />
            <Segmented
              size='small'
              value={listFilter}
              onChange={(val) => {
                setListFilter(val as ListFilter)
                setCurrentPage(1)
              }}
              options={[
                { label: 'All', value: 'all' },
                { label: 'Learning', value: 'learning' },
                { label: 'Mastered', value: 'mastered' },
              ]}
            />
          </div>

          {filteredList.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No matching flash cards.' />
          ) : (
            <>
              <div className='flex flex-col gap-2'>
                {paginatedList.map((card) => (
                  <div
                    key={card.id}
                    className={clsx(styles.itemCard, card.isMastered && styles.mastered)}
                    style={{
                      backgroundColor: token.colorBgContainer,
                      borderColor: card.isMastered ? token.colorBorder : token.colorBorder,
                    }}
                  >
                    <div className={styles.itemRow}>
                      <div className={styles.itemLeft}>
                        <Checkbox
                          checked={card.isMastered}
                          onChange={(e) => toggleMastered(card.id, e.target.checked)}
                          style={{ marginTop: 2 }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className='flex items-center flex-wrap gap-1.5'>
                            <span className={styles.itemFront} style={{ color: token.colorText }}>
                              {card.front}
                            </span>
                            {card.catId !== undefined && getCategory(card.catId) && (
                              <Tag style={{ margin: 0, fontSize: 11, lineHeight: '18px' }}>
                                {getCategory(card.catId)}
                              </Tag>
                            )}
                          </div>
                          <div
                            className={styles.itemBack}
                            style={{ color: token.colorTextSecondary }}
                          >
                            {card.back}
                          </div>
                          {card.note && (
                            <div
                              className={styles.itemNote}
                              style={{ color: token.colorTextTertiary }}
                            >
                              {card.note}
                            </div>
                          )}
                        </div>
                      </div>

                      <Space size={2} style={{ flexShrink: 0 }}>
                        <Tooltip title='View'>
                          <Button
                            type='text'
                            size='small'
                            icon={<EyeOutlined />}
                            onClick={() => handleViewCard(card)}
                          />
                        </Tooltip>
                        <Tooltip title='Copy'>
                          <Button
                            type='text'
                            size='small'
                            icon={<CopyOutlined />}
                            onClick={() => handleCopyText(card.front)}
                          />
                        </Tooltip>
                        <Tooltip title='Delete'>
                          <Button
                            type='text'
                            size='small'
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => handleDeleteCard(card)}
                          />
                        </Tooltip>
                      </Space>
                    </div>
                  </div>
                ))}
              </div>

              {filteredList.length > PAGE_SIZE && (
                <div className={styles.paginationWrapper}>
                  <Pagination
                    current={safeCurrentPage}
                    pageSize={PAGE_SIZE}
                    total={filteredList.length}
                    onChange={(page) => setCurrentPage(page)}
                    showSizeChanger={false}
                    size='small'
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      <Modal
        open={Boolean(viewingCard)}
        onCancel={() => setViewingCard(null)}
        title='Flash Card Details'
        footer={
          <Button type='primary' onClick={() => setViewingCard(null)}>
            Close
          </Button>
        }
      >
        {viewingCard && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            <div>
              <div style={{ fontSize: 12, color: token.colorTextSecondary }}>Front</div>
              <div style={{ fontSize: 16, fontWeight: 600, whiteSpace: 'pre-wrap' }}>
                {viewingCard.front}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: token.colorTextSecondary }}>Back</div>
              <div style={{ fontSize: 15, whiteSpace: 'pre-wrap' }}>{viewingCard.back}</div>
            </div>
            {viewingCard.note && (
              <div>
                <div style={{ fontSize: 12, color: token.colorTextSecondary }}>Note / Example</div>
                <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{viewingCard.note}</div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
