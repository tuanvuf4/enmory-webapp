import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Tabs,
  Badge,
  Tag,
  Button,
  Space,
  Input,
  Popover,
  Spin,
  Empty,
  Tooltip,
  theme,
  Flex,
} from 'antd'
import {
  RobotOutlined,
  SoundOutlined,
  PlusCircleOutlined,
  CopyOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  BookOutlined,
  CheckOutlined,
  ThunderboltOutlined,
  EyeOutlined,
} from '@ant-design/icons'
import { useLiveQuery } from 'dexie-react-hooks'
import { localDb } from '@/services/localDb'
import { itemApi } from '@/services/firebase/api/item.api'
import { IItem, ECategory, EType } from '@/models/item.model'
import {
  IClassifiedVocabItem,
  IContentClassificationData,
  TCEFRLevel,
  TVocabCategory,
  CEFR_LEVELS,
} from '@/models/vocabClassification.model'
import {
  geminiVocabClassifierService,
  getTranscriptHash,
  findFullSegmentForVocab,
  extractSegmentsFromContent,
  cleanContentForAI,
} from '@/services/gemini/geminiVocabClassifier.service'
import {
  geminiTtsService,
  DEFAULT_USER_TTS_MODEL,
  DEFAULT_USER_TTS_VOICE,
  TGeminiTtsModel,
  TGeminiVoice,
} from '@/services/gemini'
import { useSelector } from '@/core/hooks'
import { usePrompt, useItemModal } from '@/helpers/hooks'
import { initItem } from '@/views/features/modals/itemModal/data'
import { sanitizePronunciation } from '@/core/utils'
import appStyle from '@/style/appStyle.module.scss'
import styles from './vocabClassificationTabs.module.scss'
import clsx from 'clsx'

export const CEFR_LEVEL_COLORS: Record<TCEFRLevel, string> = {
  A1: '#52c41a', // Green
  A2: '#13c2c2', // Cyan
  B1: '#1677ff', // Blue
  B2: '#2f54eb', // Geekblue
  C1: '#722ed1', // Purple
  C2: '#eb2f96', // Magenta
}

export const LEVEL_DESCRIPTIONS: Record<TCEFRLevel, string> = {
  A1: 'Beginner - Căn bản',
  A2: 'Elementary - Sơ cấp',
  B1: 'Intermediate - Trung cấp',
  B2: 'Upper-Intermediate - Trung cao cấp',
  C1: 'Advanced - Nâng cao',
  C2: 'Proficiency - Thành thạo',
}

export const CATEGORY_COLORS: Record<TVocabCategory, string> = {
  word: 'blue',
  phrase: 'cyan',
  collocation: 'purple',
  idiom: 'gold',
  phrasal_verb: 'volcano',
  slang: 'magenta',
  other: 'default',
}

export const CATEGORY_LABELS: Record<TVocabCategory, string> = {
  word: 'Word',
  phrase: 'Phrase',
  collocation: 'Collocation',
  idiom: 'Idiom',
  phrasal_verb: 'Phrasal Verb',
  slang: 'Slang',
  other: 'Other',
}

export interface IVocabClassificationTabsProps {
  /** Unique ID of the content (e.g. trackId or blogId) for caching & saving */
  contentId?: string | number
  /** The text or HTML content to classify (e.g. transcript or blog.description) */
  content: string
  /** Content type: 'transcript' for listening audio tracks, 'blog' or 'article' for reading posts */
  contentType?: 'transcript' | 'blog' | 'article' | 'text'
  /** Optional title of the content */
  title?: string
  /** Optional parallel translation (e.g. for bilingual transcript) */
  translation?: string
  /** Already classified items (e.g. from track.vocabClassification or blog.vocabClassification) */
  initialItems?: IClassifiedVocabItem[]
  /** Callback when classification is successfully executed or updated */
  onSave?: (items: IClassifiedVocabItem[]) => Promise<void> | void
  /** Optional callback for audio seek (only for audio tracks) */
  onSeekAudio?: (item: IClassifiedVocabItem) => void
  /** Custom title for the card header (default: "Từ vựng (A1 → C2)") */
  headerTitle?: React.ReactNode
  /** Context box label (e.g. "🎧 Ngữ cảnh trong bài nghe:" or "📖 Ngữ cảnh trong bài viết:") */
  contextLabel?: string
  /** Empty state message */
  emptyText?: string
  /** Custom loading spinner text */
  spinText?: string
  /** Custom className */
  className?: string
  /** Custom style */
  style?: React.CSSProperties
}

export const VocabClassificationTabs: React.FC<IVocabClassificationTabsProps> = ({
  contentId,
  content,
  contentType = 'transcript',
  title,
  translation,
  initialItems,
  onSave,
  onSeekAudio,
  headerTitle,
  contextLabel,
  emptyText,
  spinText,
  style,
}) => {
  const { token } = theme.useToken()
  const { message } = usePrompt()
  const { openItemModal } = useItemModal()

  const [activeTab, setActiveTab] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [loading, setLoading] = useState<boolean>(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [speakingId, setSpeakingId] = useState<string | null>(null)
  const userConfig = useSelector((state) => state.auth.user?.configuration)
  const userTtsVoice = (userConfig?.defaultTtsVoice as TGeminiVoice) || DEFAULT_USER_TTS_VOICE
  const userTtsModel = (userConfig?.defaultTtsModel as TGeminiTtsModel) || DEFAULT_USER_TTS_MODEL

  const [classificationData, setClassificationData] = useState<IContentClassificationData | null>(
    null,
  )

  // Real-time query of user's vocabulary items from Dexie localDb
  const liveItems = useLiveQuery(() => localDb.items.toArray(), [], [])
  const [localDbItems, setLocalDbItems] = useState<IItem[]>([])
  const [extraSavedMap, setExtraSavedMap] = useState<Map<string, IItem>>(new Map())

  // Helper to normalize word key for lookup (stripping edge punctuation/quotes)
  const normalizeWordKey = useCallback((text: string) => {
    return text
      .trim()
      .toLowerCase()
      .replace(/^[.,/#!$%^&*;:{}=\-_`~()'"\s]+|[.,/#!$%^&*;:{}=\-_`~()'"\s]+$/g, '')
  }, [])

  // Manual fallback reader for localDb to ensure instant sync even if liveQuery is delayed
  const refreshLocalItems = useCallback(async () => {
    try {
      const items = await localDb.items.toArray()
      if (items && items.length > 0) {
        setLocalDbItems(items)
      }
    } catch (err) {
      console.warn('Error reading localDb.items in VocabClassificationTabs:', err)
    }
  }, [])

  useEffect(() => {
    refreshLocalItems()
  }, [refreshLocalItems])

  // Listen to item created/updated events across the application
  useEffect(() => {
    const handleItemUpdated = (e: Event) => {
      const customEvt = e as CustomEvent<IItem>
      const item = customEvt.detail
      if (item && item.origin) {
        setExtraSavedMap((prev) => {
          const next = new Map(prev)
          const key = item.origin.trim().toLowerCase()
          next.set(key, item)
          const normalized = normalizeWordKey(item.origin)
          if (normalized) next.set(normalized, item)
          return next
        })
      }
      refreshLocalItems()
    }

    window.addEventListener('enmory:item-updated', handleItemUpdated)
    return () => window.removeEventListener('enmory:item-updated', handleItemUpdated)
  }, [normalizeWordKey, refreshLocalItems])

  // Create a map of existing items by lowercased origin for fast O(1) lookups
  const existingItemsMap = useMemo(() => {
    const map = new Map<string, IItem>()
    const list = liveItems && liveItems.length > 0 ? liveItems : localDbItems
    if (list && list.length > 0) {
      for (const it of list) {
        if (it.origin) {
          const rawKey = it.origin.trim().toLowerCase()
          map.set(rawKey, it)
          const normKey = normalizeWordKey(it.origin)
          if (normKey) map.set(normKey, it)
        }
      }
    }
    // Also include extra saved items from current session
    for (const [k, it] of extraSavedMap.entries()) {
      map.set(k, it)
    }
    return map
  }, [liveItems, localDbItems, extraSavedMap, normalizeWordKey])

  // Check if an item text is saved in user's vocabulary
  const checkIsItemSaved = useCallback(
    (text: string): boolean => {
      if (!text) return false
      const raw = text.trim().toLowerCase()
      if (existingItemsMap.has(raw)) return true
      const norm = normalizeWordKey(text)
      return norm ? existingItemsMap.has(norm) : false
    },
    [existingItemsMap, normalizeWordKey],
  )

  // Retrieve existing item by text
  const getExistingItem = useCallback(
    (text: string): IItem | undefined => {
      if (!text) return undefined
      const raw = text.trim().toLowerCase()
      if (existingItemsMap.has(raw)) return existingItemsMap.get(raw)
      const norm = normalizeWordKey(text)
      return norm ? existingItemsMap.get(norm) : undefined
    },
    [existingItemsMap, normalizeWordKey],
  )

  // Parse segments/sentences for context mapping
  const segments = useMemo(
    () => extractSegmentsFromContent(content || '', translation),
    [content, translation],
  )

  // Cache key based on contentId or content hash
  const currentKey = useMemo(() => {
    if (contentId) return String(contentId)
    if (content) {
      const cleaned = cleanContentForAI(content)
      return getTranscriptHash(cleaned)
    }
    return ''
  }, [contentId, content])

  // Helper to ensure every classified item has the complete segment/sentence text as context
  const enrichItemsWithFullContext = useCallback(
    (items: IClassifiedVocabItem[]): IClassifiedVocabItem[] => {
      if (!segments || segments.length === 0 || !items || items.length === 0) return items
      return items.map((it) => {
        const match = findFullSegmentForVocab(it.text, it.context || '', segments)
        return {
          ...it,
          context: match.text || it.context,
          contextTranslation: match.translation || it.contextTranslation || '',
        }
      })
    },
    [segments],
  )

  // Hydrate classification data on change
  useEffect(() => {
    if (!content?.trim()) {
      setClassificationData(null)
      return
    }

    // 1. Check if initialItems are provided (stored in Firestore or localDb)
    if (initialItems && initialItems.length > 0) {
      setClassificationData({
        id: contentId,
        items: enrichItemsWithFullContext(initialItems),
        summary: `Đã phân loại ${initialItems.length} từ vựng, cụm từ & collocation theo chuẩn CEFR.`,
        updatedAt: Date.now(),
      })
      return
    }

    // 2. Check localStorage cache
    if (currentKey) {
      const cached = geminiVocabClassifierService.getCached(currentKey)
      if (cached && cached.items?.length > 0) {
        setClassificationData({
          ...cached,
          items: enrichItemsWithFullContext(cached.items),
        })
        return
      }
    }

    setClassificationData(null)
  }, [contentId, initialItems, content, currentKey, enrichItemsWithFullContext])

  // Perform AI Classification
  const handleClassify = async () => {
    if (!content?.trim()) {
      message({
        type: 'warning',
        content: 'Chưa có nội dung để phân loại.',
      })
      return
    }

    try {
      setLoading(true)
      const res = await geminiVocabClassifierService.classifyContent(content, {
        id: contentId,
        contentType,
        title,
        translation,
      })

      if (res.isSuccess && res.content) {
        const enrichedItems = enrichItemsWithFullContext(res.content.items)
        const enrichedData: IContentClassificationData = {
          ...res.content,
          items: enrichedItems,
        }
        setClassificationData(enrichedData)
        message({
          type: 'success',
          content: `Phân loại thành công ${res.content.items.length} từ vựng & cụm từ bằng Gemini!`,
        })

        // Call onSave callback for persistence
        if (onSave) {
          try {
            await onSave(enrichedItems)
          } catch (saveErr) {
            console.warn('[VocabClassificationTabs] onSave error:', saveErr)
          }
        }
      } else {
        message({
          type: 'error',
          content: res.message || 'Không thể phân loại từ vựng bằng Gemini. Vui lòng thử lại.',
        })
      }
    } catch (err: any) {
      message({
        type: 'error',
        content: err?.message || 'Có lỗi xảy ra khi phân loại từ vựng.',
      })
    } finally {
      setLoading(false)
    }
  }

  // Audio pronunciation via Gemini TTS (with browser SpeechSynthesis fallback)
  const handleSpeak = async (text: string, id: string) => {
    if (!text) return
    geminiTtsService.stop()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }

    const fallbackBrowserSpeak = () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.lang = 'en-US'
        utterance.rate = 0.92
        utterance.onend = () => setSpeakingId(null)
        utterance.onerror = () => setSpeakingId(null)
        window.speechSynthesis.speak(utterance)
      } else {
        setSpeakingId(null)
      }
    }

    setSpeakingId(id)
    try {
      await geminiTtsService.playSpeech(text, {
        voice: userTtsVoice,
        model: userTtsModel,
        onStart: () => setSpeakingId(id),
        onEnd: () => setSpeakingId(null),
        onError: fallbackBrowserSpeak,
      })
    } catch {
      fallbackBrowserSpeak()
    }
  }

  // Copy word & meaning
  const handleCopy = (item: IClassifiedVocabItem) => {
    const textToCopy = `${item.text} (${item.level} - ${item.category}): ${item.vietnamese || item.meaning}`
    navigator.clipboard.writeText(textToCopy).then(() => {
      setCopiedId(item.id)
      message({ type: 'success', content: `Đã sao chép "${item.text}" vào clipboard!` })
      setTimeout(() => setCopiedId(null), 2000)
    })
  }

  // Map category to ECategory enum
  const mapCategoryToECategory = (cat: TVocabCategory): ECategory => {
    switch (cat) {
      case 'collocation':
        return ECategory.COLLOCATION
      case 'phrase':
      case 'phrasal_verb':
        return ECategory.PHRASE
      case 'idiom':
        return ECategory.IDIOM
      case 'slang':
        return ECategory.SLANG
      case 'word':
      default:
        return ECategory.WORD
    }
  }

  // Map CEFR level to 1-5 rating
  const mapLevelToNumber = (level: TCEFRLevel): number => {
    switch (level) {
      case 'A1':
        return 1
      case 'A2':
        return 2
      case 'B1':
        return 3
      case 'B2':
        return 4
      case 'C1':
      case 'C2':
        return 5
      default:
        return 1
    }
  }

  // Add item to personal vocabulary
  const handleAddToVocabulary = (item: IClassifiedVocabItem) => {
    openItemModal(
      'add',
      {
        ...initItem,
        origin: item.text.trim(),
        catId: mapCategoryToECategory(item.category),
        level: mapLevelToNumber(item.level),
        tags: [item.level.toUpperCase()],
        meanings: [
          {
            typeId: EType.NOUN,
            common: true,
            enable: true,
            pronunciation: {
              us: sanitizePronunciation(item.phonetic),
              uk: '',
              common: sanitizePronunciation(item.phonetic),
            },
            note: item.notes || '',
            definition: item.meaning || '',
            translation: item.vietnamese || '',
            grammar: '',
            collocations: item.category === 'collocation' ? item.text : '',
            synonyms: [],
            antonyms: [],
            examples: item.context
              ? [
                  {
                    origin: item.context,
                    translation: item.contextTranslation || '',
                  },
                ]
              : [],
          },
        ],
      },
      () => {
        refreshLocalItems()
      },
    )
  }

  // View existing item in vocabulary modal
  const handleViewVocabulary = async (item: IClassifiedVocabItem) => {
    let target = getExistingItem(item.text)

    if (!target) {
      try {
        const res = await itemApi.getItems({
          keyword: item.text.trim(),
          page: 0,
          size: 1,
          exact: true,
        })
        if (res.isSuccess && res.content && res.content.length > 0) {
          target = res.content[0]
        }
      } catch (err) {
        console.warn('Error fetching item by origin:', err)
      }
    }

    if (target) {
      openItemModal('view', target)
    } else {
      message({
        type: 'warning',
        content: `Không tìm thấy thông tin từ vựng "${item.text}".`,
      })
    }
  }

  // Group items by CEFR level
  const itemsByLevel = useMemo(() => {
    const map: Record<TCEFRLevel, IClassifiedVocabItem[]> = {
      A1: [],
      A2: [],
      B1: [],
      B2: [],
      C1: [],
      C2: [],
    }

    if (!classificationData?.items) return map

    classificationData.items.forEach((item) => {
      if (map[item.level]) {
        map[item.level].push(item)
      } else {
        map.B1.push(item)
      }
    })

    return map
  }, [classificationData?.items])

  const allItems = classificationData?.items || []

  // Filtered items based on activeTab and search query
  const filteredItems = useMemo(() => {
    let list = activeTab === 'all' ? allItems : itemsByLevel[activeTab as TCEFRLevel] || []

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      list = list.filter(
        (it) =>
          it.text.toLowerCase().includes(q) ||
          it.vietnamese.toLowerCase().includes(q) ||
          it.meaning.toLowerCase().includes(q) ||
          (it.context && it.context.toLowerCase().includes(q)),
      )
    }

    return list
  }, [allItems, itemsByLevel, activeTab, searchQuery])

  // Context label computed
  const resolvedContextLabel =
    contextLabel ||
    (contentType === 'transcript' ? '🎧 Ngữ cảnh trong bài nghe' : '📖 Ngữ cảnh trong bài viết')

  // Render Popover content for hovering/clicking item
  const renderItemPopover = (item: IClassifiedVocabItem) => {
    const isSpeaking = speakingId === item.id
    const isCopied = copiedId === item.id
    const levelColor = CEFR_LEVEL_COLORS[item.level] || token.colorPrimary
    const catColor = CATEGORY_COLORS[item.category] || 'default'

    const existingItem = getExistingItem(item.text)
    const isSaved = !!existingItem

    return (
      <div className={styles.popoverContent}>
        {/* Header: Word title, Speaker, Level & Category badges */}
        <div className={styles.popoverHeader}>
          <div className={styles.wordTitle}>
            <span>{item.text}</span>
            <Tooltip title='Phát âm từ vựng'>
              <Button
                type='text'
                size='small'
                icon={<SoundOutlined className={isSpeaking ? appStyle.soundPlaying : undefined} />}
                onClick={(e) => {
                  e.stopPropagation()
                  handleSpeak(item.text, item.id)
                }}
              />
            </Tooltip>
          </div>

          <Flex gap={(token.size / 8) * 3} align={'center'}>
            {isSaved && (
              <Tag color='success' style={{ margin: 0 }} icon={<CheckOutlined />}>
                Đã có
              </Tag>
            )}
            <Tag style={{ margin: 0 }} color={levelColor} className={styles.levelTag}>
              {item.level}
            </Tag>
            <Tag style={{ margin: 0 }} color={catColor}>
              {CATEGORY_LABELS[item.category] || item.category}
            </Tag>
          </Flex>
        </div>

        {/* Phonetic & Part of Speech */}
        {(item.phonetic || item.type) && (
          <div className={styles.phoneticRow}>
            {item.phonetic && <span className={styles.phonetic}>{item.phonetic}</span>}
          </div>
        )}

        {/* Meaning Box */}
        <div className={styles.meaningBox}>
          {item.vietnamese && <div className={styles.vietnamese}>🇻🇳 {item.vietnamese}</div>}
          {item.meaning && <div className={styles.definition}>💡 {item.meaning}</div>}
        </div>

        {/* Context Sentence in Transcript / Article */}
        {item.context && (
          <div className={styles.contextBox}>
            <div className={styles.contextLabel}>{resolvedContextLabel}:</div>
            <div className={styles.contextText}>"{item.context}"</div>
            {item.contextTranslation && (
              <div className={styles.contextTranslation}>🇻🇳 "{item.contextTranslation}"</div>
            )}
          </div>
        )}

        {/* Notes / Tips */}
        {item.notes && (
          <div className={styles.notesBox}>
            📌 <strong>Ghi chú:</strong> {item.notes}
          </div>
        )}

        {/* Actions Footer */}
        <div className={styles.popoverFooter}>
          <Space size='small'>
            {onSeekAudio && (
              <Tooltip title='Nghe đoạn audio chứa từ này'>
                <Button
                  size='small'
                  icon={<PlayCircleOutlined />}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSeekAudio(item)
                  }}
                >
                  Nghe trong bài
                </Button>
              </Tooltip>
            )}

            <Tooltip title='Sao chép'>
              <Button
                size='small'
                icon={isCopied ? <CheckOutlined /> : <CopyOutlined />}
                onClick={(e) => {
                  e.stopPropagation()
                  handleCopy(item)
                }}
              />
            </Tooltip>
          </Space>

          {isSaved ? (
            <Button
              type='primary'
              size='small'
              icon={<EyeOutlined />}
              onClick={(e) => {
                e.stopPropagation()
                handleViewVocabulary(item)
              }}
            >
              Xem từ vựng
            </Button>
          ) : (
            <Button
              type='primary'
              size='small'
              icon={<PlusCircleOutlined />}
              onClick={(e) => {
                e.stopPropagation()
                handleAddToVocabulary(item)
              }}
            >
              Lưu lại từ vựng
            </Button>
          )}
        </div>
      </div>
    )
  }

  // Render individual vocabulary chip with Popover
  const renderVocabChip = (item: IClassifiedVocabItem) => {
    const levelColor = CEFR_LEVEL_COLORS[item.level] || token.colorPrimary
    const catColor = CATEGORY_COLORS[item.category] || 'default'
    const isSaved = checkIsItemSaved(item.text)

    return (
      <Popover
        key={item.id}
        content={renderItemPopover(item)}
        trigger={['click']}
        placement='top'
        mouseEnterDelay={0.15}
        mouseLeaveDelay={0.15}
        overlayStyle={{ maxWidth: '92vw' }}
      >
        <div
          className={styles.vocabChip}
          style={isSaved ? { borderColor: token.colorSuccess } : undefined}
        >
          {isSaved && (
            <Tooltip title='Đã lưu trong bộ từ vựng'>
              <CheckOutlined style={{ color: token.colorSuccess, fontSize: 11 }} />
            </Tooltip>
          )}
          <span className={styles.chipText}>{item.text}</span>
          <Tag
            color={levelColor}
            style={{
              margin: 0,
              fontSize: '10.5px',
              lineHeight: '16px',
              padding: '0 4px',
              fontWeight: 600,
            }}
          >
            {item.level}
          </Tag>
          <Tag
            color={catColor}
            style={{
              margin: 0,
              fontSize: '10.5px',
              lineHeight: '16px',
              padding: '0 4px',
            }}
          >
            {CATEGORY_LABELS[item.category] || item.category}
          </Tag>
        </div>
      </Popover>
    )
  }

  // Build Tab Items for A1 -> C2 difficulty levels
  const tabItems = useMemo(() => {
    const tabs = [
      {
        key: 'all',
        label: (
          <span>
            All{' '}
            <Badge
              count={allItems.length}
              overflowCount={999}
              style={{ backgroundColor: token.colorPrimary }}
            />
          </span>
        ),
      },
      ...CEFR_LEVELS.map((lvl) => {
        const count = itemsByLevel[lvl]?.length || 0
        const color = CEFR_LEVEL_COLORS[lvl]
        return {
          key: lvl,
          label: (
            <Tooltip title={LEVEL_DESCRIPTIONS[lvl]}>
              <span>
                <Tag
                  color={color}
                  style={{
                    marginRight: 4,
                    fontWeight: 700,
                    padding: '0 5px',
                    borderRadius: 4,
                  }}
                >
                  {lvl}
                </Tag>
                <Badge
                  count={count}
                  overflowCount={999}
                  style={{
                    backgroundColor: count > 0 ? color : token.colorTextQuaternary,
                  }}
                />
              </span>
            </Tooltip>
          ),
        }
      }),
    ]

    return tabs
  }, [allItems.length, itemsByLevel, token.colorPrimary, token.colorTextQuaternary])

  const defaultEmptyText =
    emptyText ||
    (contentType === 'transcript'
      ? 'Chưa phân loại từ vựng cho bài nghe này'
      : 'Chưa phân loại từ vựng cho bài viết này')

  const defaultSpinText =
    spinText ||
    (contentType === 'transcript'
      ? 'Gemini đang phân tích transcript và phân loại từ vựng, cụm từ, collocation theo cấp độ A1 → C2...'
      : 'Gemini đang phân tích nội dung bài viết và phân loại từ vựng, cụm từ, collocation theo cấp độ A1 → C2...')

  const hasSavedItems = Boolean(initialItems && initialItems.length > 0)

  return (
    <Space style={{ ...style }} className={clsx(appStyle.full)} direction='vertical'>
      {/* Top Header */}
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h4>
            <BookOutlined style={{ color: token.colorPrimary }} />
            {headerTitle || 'Từ vựng (A1 → C2)'}
          </h4>
          {classificationData && (
            <Tag color={hasSavedItems ? 'success' : 'processing'} icon={<RobotOutlined />}>
              {hasSavedItems ? 'Đã lưu' : 'Đã phân loại'}: {allItems.length} mục
            </Tag>
          )}
        </div>

        <div className={styles.headerActions}>
          <Button
            size='small'
            type={classificationData ? 'default' : 'primary'}
            icon={classificationData ? <ReloadOutlined /> : <ThunderboltOutlined />}
            loading={loading}
            onClick={handleClassify}
          >
            {classificationData ? 'Phân loại lại' : 'Phân loại'}
          </Button>
        </div>
      </div>

      {/* Loading Spin */}
      {loading && (
        <div style={{ padding: '32px 0', textAlign: 'center' }}>
          <Spin size='large'>
            <div style={{ marginTop: 12, color: token.colorTextSecondary }}>{defaultSpinText}</div>
          </Spin>
        </div>
      )}

      {/* Unclassified Empty State */}
      {!loading && !classificationData && (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <RobotOutlined />
          </div>
          <h5>{defaultEmptyText}</h5>
          <Button
            type='primary'
            size='middle'
            icon={<ThunderboltOutlined />}
            onClick={handleClassify}
            disabled={!content?.trim()}
          >
            Phân loại từ vựng
          </Button>
        </div>
      )}

      {/* Classified Content: Tabs & Items */}
      {!loading && classificationData && (
        <>
          {/* Level Tabs Component: A1 -> C2 */}
          <Tabs activeKey={activeTab} onChange={(key) => setActiveTab(key)} items={tabItems} />

          {/* Filter Bar: Search */}
          <Flex align={'center'} gap={token.size}>
            <Input
              size='small'
              placeholder='Search vocabulary, meaning...'
              prefix={<SearchOutlined style={{ color: token.colorTextQuaternary }} />}
              allowClear
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: 220 }}
            />
          </Flex>

          {/* Items Grid with Popover on Hover / Click */}
          {filteredItems.length > 0 ? (
            <Flex wrap align={'center'} gap={token.size / 2}>
              {filteredItems.map((item) => renderVocabChip(item))}
            </Flex>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                searchQuery
                  ? `No vocabulary found matching "${searchQuery}"`
                  : `No vocabulary or phrases available at level ${activeTab.toUpperCase()}`
              }
              style={{ margin: '20px 0' }}
            />
          )}
        </>
      )}
    </Space>
  )
}

export default VocabClassificationTabs
