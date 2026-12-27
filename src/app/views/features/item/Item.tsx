import {
  checklistKeys,
  itemKeys,
  useChecklist,
  useSpeakingSet,
  useDeleteItem,
  useDispatch,
  useSelector,
} from '@/core/hooks'
import { useItemModal, usePrompt, useShadowingModal } from '@/helpers/hooks'
import { getCategory, isDefect } from '@/helpers/item'
import { speakWord } from '@/helpers/mics'
import { EViewMode } from '@/models/app.model'
import { IHttpResponse } from '@/models/http.model'
import { ECategory, IItem } from '@/models/item.model'
import { itemApi } from '@/services/firebase/api/item.api'
import { invalidateSearchIndex, localDb } from '@/services/localDb'
// import { getDueDurationText, isItemDue } from '@/services/srs/srs.service'
import { actionAsyncApp } from '@/store/asyncActions'
import { iotdAction } from '@/store/reducers/iotd.reducer'
import { studySetAction } from '@/store/reducers/studySet.reducer'
import appStyle from '@/style/appStyle.module.scss'
import { Level, Tags } from '@/views/components'
import {
  // BookOutlined,
  CheckOutlined,
  CopyOutlined,
  DownOutlined,
  // HeartFilled,
  // HeartOutlined,
  MoreOutlined,
  ReloadOutlined,
  UpOutlined,
} from '@ant-design/icons'
import { useQueryClient } from '@tanstack/react-query'
import { Button, Dropdown, Flex, MenuProps, Skeleton, Tag, theme, Tooltip } from 'antd'
import { ItemType } from 'antd/es/menu/interface'
import clsx from 'clsx'
import React, { useEffect, useMemo, useState } from 'react'
import { initItem } from '../modals'
import { useFlashCards } from '../flashCard/useFlashCards'
import { Reference } from '../references/References'
import { getActionMenuItem } from './ActionMenuItem'
import { ItemMeaning } from './ItemMeaning'
import styles from './item.module.scss'
import { Heart, PlayingCardsFan, SquareCheck, Volume1 } from 'lucide-react'

interface IProps {
  action?: boolean
  reload?: boolean
  compact?: boolean
  data: IItem
  onDeleteSuccess?: () => void
  onEditSuccess?: (data?: IItem) => void
  onViewSuccess?: () => void
  onArchive?: () => void
  onFavorite?: () => void
}

const getCategoryColor = (catId?: ECategory): string => {
  switch (catId) {
    case ECategory.WORD:
      return 'blue'
    case ECategory.PHRASE:
      return 'purple'
    case ECategory.IDIOM:
      return 'volcano'
    case ECategory.COLLOCATION:
      return 'cyan'
    case ECategory.SLANG:
      return 'magenta'
    case ECategory.SENTENCE:
      return 'green'
    default:
      return 'default'
  }
}

export const Item: React.FC<IProps> = ({
  action = true,
  reload = false,
  compact = false,
  data,
  onDeleteSuccess,
  onEditSuccess,
  onViewSuccess,
  onArchive,
  onFavorite,
}) => {
  const { token } = theme.useToken()

  const queryClient = useQueryClient()

  const { list } = useSelector((state) => state.studySet)

  const [, setSize] = useState<number>(8)
  const [spin, setSpin] = useState(false)

  const dispatch = useDispatch()

  const { openItemModal } = useItemModal()
  const { openShadowingModal } = useShadowingModal()

  const { mutate: mutateDeleteItem } = useDeleteItem()

  const { confirm, notification, message } = usePrompt()
  const { isItemInChecklist, toggleChecklist } = useChecklist()
  const isInChecklist = isItemInChecklist(data?.id)
  const { isItemInSpeakingSet, toggleItemInSpeakingSet } = useSpeakingSet()
  const isInSpeakingSet = isItemInSpeakingSet(data?.id)
  const { isItemInFlashCard, toggleItemInFlashCard } = useFlashCards()
  const isInFlashCard = isItemInFlashCard(data?.id)

  const { viewMode } = useSelector((state) => state.setting)

  const [showAllMeanings, setShowAllMeanings] = useState(false)

  useEffect(() => {
    setShowAllMeanings(false)
  }, [data?.id])

  const { displayMeanings, hasMoreMeanings, hiddenCount } = useMemo(() => {
    if (!data?.meanings || data.meanings.length === 0) {
      return { displayMeanings: [], hasMoreMeanings: false, hiddenCount: 0 }
    }

    // Only show enabled meanings in item
    const enabled = data.meanings.filter((m) => m.enable !== false)
    if (enabled.length === 0) {
      return { displayMeanings: [], hasMoreMeanings: false, hiddenCount: 0 }
    }

    // Prioritize common meanings (sort common meanings first)
    const sorted = [...enabled].sort((a, b) => (b.common ? 1 : 0) - (a.common ? 1 : 0))
    const common = sorted.filter((m) => Boolean(m.common))

    const hasCommon = common.length > 0
    const primary = hasCommon ? common : sorted
    const hidden = hasCommon ? sorted.length - common.length : 0

    return {
      displayMeanings: showAllMeanings ? sorted : primary,
      hasMoreMeanings: hidden > 0,
      hiddenCount: hidden,
    }
  }, [data?.meanings, showAllMeanings])

  const handleMenuClick: MenuProps['onClick'] = async (e) => {
    switch (String(e.key)) {
      case '0':
        await onView(data.id || '')
        onViewSuccess?.()
        break

      case '1':
        await onEdit(data.id || '')
        onEditSuccess?.()
        break

      case 'speak':
        openShadowingModal([data])
        break

      case '2':
        await onRedo(data)
        break

      case '3':
        await onReset(data)
        break

      case '4':
        onDelete(data.id || '')
        onDeleteSuccess?.()
        break

      case '5':
        await archive(data)
        onArchive?.()
        break

      case '7':
        await favorite(data)
        onFavorite?.()
        break

      case '8': {
        try {
          const res = await toggleChecklist(data)
          notification({
            type: res.isSuccess ? 'success' : 'info',
            message: res.message,
          })
        } catch (error: any) {
          notification({
            type: 'error',
            message: error?.message || 'Failed to update checklist',
          })
        }
        break
      }

      case 'speaking-set': {
        try {
          const res = await toggleItemInSpeakingSet(data)
          notification({
            type: res.isSuccess ? 'success' : 'info',
            message: res.message,
          })
        } catch (error: any) {
          notification({
            type: 'error',
            message: error?.message || 'Failed to update Speaking Set',
          })
        }
        break
      }

      case 'flash-card': {
        try {
          const res = await toggleItemInFlashCard(data)
          notification({
            type: res.isSuccess ? 'success' : 'info',
            message: res.message,
          })
        } catch (error: any) {
          notification({
            type: 'error',
            message: error?.message || 'Failed to update Flash Card',
          })
        }
        break
      }

      default:
        if (onViewSuccess) onViewSuccess()
        break
    }
  }

  const getActionMenus = (
    menus = getActionMenuItem(data, isInChecklist, isInSpeakingSet, isInFlashCard),
  ) => {
    return menus
      .map((menu) => {
        if (!menu) return false
        const key = 'key' in menu ? String(menu.key) : ''
        if (!onViewSuccess && !action && key === '0') return false
        if (!onEditSuccess && !action && key === '1') return false
        if (!onDeleteSuccess && !action && key === '4') return false
        return menu
      })
      .filter(Boolean) as ItemType[]
  }

  const menuProps = {
    items: getActionMenus(),
    onClick: handleMenuClick,
    style: {
      backgroundColor: token.colorBgElevated,
      border: `1px solid ${token.colorBorderBg}`,
      boxShadow: token.boxShadowSecondary,
    },
  }

  const onUpdateItemSuccess = async ({ isSuccess, content }: IHttpResponse<IItem>) => {
    if (isSuccess && content && content.id) {
      await localDb.items.put(content)
      invalidateSearchIndex()

      queryClient.setQueryData(itemKeys.detail(content.id), content)
      await queryClient.invalidateQueries({ queryKey: itemKeys.detail(content.id) })
      await queryClient.invalidateQueries({ queryKey: itemKeys.lists() })
      await queryClient.invalidateQueries({ queryKey: checklistKeys.all })

      // update item in study set
      if (list.find((item) => item.id === content.id)) {
        dispatch(studySetAction.update(content))
      }
      // update iotd item
      dispatch(iotdAction.update(content))
      // update item in library
      await queryClient.invalidateQueries({ queryKey: itemKeys.lists() })
    }
  }

  const onEdit = async (id: string) => {
    try {
      const { isSuccess, content } = await itemApi.getItemById(id)
      if (isSuccess && content) {
        openItemModal('edit', content as IItem)
        onEditSuccess?.(content as IItem)
      }
    } catch (error) {
      notification({ type: 'error', message: JSON.stringify(error) })
    }
  }

  const onDelete = (id: string) => {
    confirm({
      onOk: async () => {
        try {
          mutateDeleteItem(id, {
            onSuccess: () => {
              onDeleteSuccess?.()
              notification({ type: 'success', message: 'Deleted item successfully!' })
            },
          })
        } catch (error) {
          notification({ type: 'error', message: JSON.stringify(error) })
        }
      },
    })
  }

  const onView = async (id: string) => {
    const { isSuccess, content } = await itemApi.getItemById(id)
    if (isSuccess && content) {
      openItemModal('view', content)
    }
  }

  const onReset = async (data: IItem) => {
    const now = new Date().getTime()
    const response = await itemApi.updateItem(data.id || '', {
      ...initItem,
      origin: '*',
      created_date: now,
      last_update: now,
    })
    await onUpdateItemSuccess(response)
    message({
      type: 'success',
      content: `Item has been reset successfully!`,
    })
  }

  const onRedo = async (data: IItem) => {
    const level = data.level === 5 ? 0 : 5
    const response = await itemApi.updateItem(data.id || '', { level })
    await onUpdateItemSuccess(response)
    message({
      type: 'success',
      content: `Item has been set to level ${level} successfully!`,
    })
  }

  const archive = async (data: IItem) => {
    const archive = !data.archive
    const response = await itemApi.updateItem(data.id || '', { archive })
    await onUpdateItemSuccess(response)
    message({
      type: 'success',
      content: `Item has been ${archive ? 'archived' : 'unarchived'} successfully!`,
    })
  }

  const favorite = async (data: IItem) => {
    const favorite = !data.favorite
    const response = await itemApi.updateItem(data.id || '', { favorite })
    await onUpdateItemSuccess(response)
    message({
      type: 'success',
      content: `Item has been ${favorite ? 'added to' : 'removed from'} favorites successfully!`,
    })
  }

  const handleToggleChecklist = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const res = await toggleChecklist(data)
      message({
        type: res.isSuccess ? 'success' : 'info',
        content: res.message,
      })
    } catch (error: any) {
      message({
        type: 'error',
        content: error?.message || 'Failed to update checklist',
      })
    }
  }

  const handleToggleFlashCard = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const res = await toggleItemInFlashCard(data)
      notification({
        type: res.isSuccess ? 'success' : 'info',
        message: res.message,
      })
    } catch (error: any) {
      notification({
        type: 'error',
        message: error?.message || 'Failed to update Flash Card',
      })
    }
  }

  const onRefetchIotd = async (catId: ECategory) => {
    setSpin(true)
    await dispatch(actionAsyncApp.fetchIotd({ catId, generate: true }))
    setSpin(false)
  }

  const [isSpeakingOrigin, setIsSpeakingOrigin] = useState(false)

  const handleQuickSpeak = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!data?.origin) return
    setIsSpeakingOrigin(true)
    speakWord(data.origin, 'en-GB', 0.8, {
      onEnd: () => setIsSpeakingOrigin(false),
      onError: () => setIsSpeakingOrigin(false),
    })
  }

  const [isCopied, setIsCopied] = useState(false)

  const handleCopyOrigin = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!data?.origin) return
    const textToCopy = data.origin.trim()
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard
        .writeText(textToCopy)
        .then(() => {
          setIsCopied(true)
          setTimeout(() => setIsCopied(false), 2000)
        })
        .catch(() => {
          message({ type: 'error', content: 'Không thể sao chép vào clipboard!' })
        })
    } else {
      try {
        const textArea = document.createElement('textarea')
        textArea.value = textToCopy
        textArea.style.position = 'fixed'
        textArea.style.opacity = '0'
        document.body.appendChild(textArea)
        textArea.select()
        document.execCommand('copy')
        document.body.removeChild(textArea)
        setIsCopied(true)
        message({ type: 'success', content: `Đã sao chép "${textToCopy}"!` })
        setTimeout(() => setIsCopied(false), 2000)
      } catch {
        message({ type: 'error', content: 'Không thể sao chép vào clipboard!' })
      }
    }
  }

  useEffect(() => {
    viewMode === EViewMode.LIST ? setSize(24) : setSize(8)
  }, [viewMode])

  const handleDeleteExample = (meaningIndex: number, exampleIndex: number) => {
    if (!data?.id || !data?.meanings) return
    confirm({
      title: 'Xóa câu ví dụ',
      content: 'Bạn có chắc chắn muốn xóa câu ví dụ này khỏi mục từ không?',
      okText: 'Xóa',
      okType: 'danger',
      onOk: async () => {
        try {
          const updatedMeanings = (data.meanings || []).map((m, mIdx) => {
            if (mIdx !== meaningIndex) return m
            const nextExamples = (m.examples || []).filter((_, exIdx) => exIdx !== exampleIndex)
            return { ...m, examples: nextExamples }
          })
          const response = await itemApi.updateItem(data.id!, { meanings: updatedMeanings })
          await onUpdateItemSuccess(response)
          message({ type: 'success', content: 'Đã xóa câu ví dụ' })
        } catch (error: any) {
          message({ type: 'error', content: error?.message || 'Không thể xóa câu ví dụ' })
        }
      },
    })
  }

  const primaryMeaning = useMemo(() => {
    const meanings = data?.meanings || []
    return meanings.find((m) => m.common) || meanings[0]
  }, [data?.meanings])

  const stripHtml = (html?: string) => {
    if (!html) return ''
    return html
      .replace(/<[^>]*>?/gm, '')
      .replace(/&nbsp;/g, ' ')
      .trim()
  }

  if (compact) {
    const defText = stripHtml(primaryMeaning?.definition)
    const transText = stripHtml(primaryMeaning?.translation)
    const catLabel = data?.catId ? getCategory(data.catId) : ''

    return (
      <div
        onClick={() => openItemModal('view', data)}
        role='button'
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openItemModal('view', data)
          }
        }}
        style={{
          padding: '12px 14px',
          borderRadius: 16,
          background: token.colorFillTertiary,
          border: `1px solid ${token.colorBorder}`,
          cursor: 'pointer',
          transition: 'all 0.2s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: defText || transText ? 4 : 0,
          }}
        >
          <span
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: token.colorTextHeading,
              lineHeight: 1.3,
              wordBreak: 'break-word',
              flex: 1,
              minWidth: 0,
            }}
          >
            {data.origin}
          </span>

          <div
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            {catLabel && (
              <Tag
                color={getCategoryColor(data.catId)}
                style={{
                  margin: 0,
                  borderRadius: 9999,
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  lineHeight: '18px',
                }}
              >
                {catLabel}
              </Tag>
            )}
            {reload && (
              <Tooltip title='Reload'>
                <Button
                  type='text'
                  size='small'
                  icon={<ReloadOutlined spin={spin} style={{ fontSize: 13 }} />}
                  onClick={() => onRefetchIotd(data.catId as ECategory)}
                />
              </Tooltip>
            )}
          </div>
        </div>

        {defText && (
          <div
            style={{
              fontSize: 12.5,
              lineHeight: 1.45,
              color: token.colorTextSecondary,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {defText}
          </div>
        )}

        {transText && (
          <div
            style={{
              fontSize: 12.5,
              lineHeight: 1.45,
              color: token.colorText,
              marginTop: defText ? 2 : 0,
              fontWeight: 500,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {transText}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={styles.item}>
      {!data && <Skeleton active />}

      {data && (
        <Flex gap={token.size / 2} vertical>
          {/* Header row: Title + Quick Sound + Defect Badge + Action buttons */}
          <div className={styles.header}>
            <div className={styles.titleArea}>
              <h2 className={clsx(styles.originTitle, isDefect(data) && styles.originTitleDefect)}>
                {data.origin}
                <Tooltip title={isCopied ? 'Copied' : 'Copy'}>
                  <Button
                    type={'text'}
                    size='small'
                    className={styles.headerActionDim}
                    onClick={handleCopyOrigin}
                    style={{ marginLeft: token.size / 4 }}
                  >
                    {isCopied ? <CheckOutlined /> : <CopyOutlined />}
                  </Button>
                </Tooltip>
              </h2>
            </div>

            <div className={styles.headerActions}>
              {reload && (
                <Button
                  type='text'
                  size='small'
                  icon={<ReloadOutlined spin={spin} />}
                  onClick={() => onRefetchIotd(data.catId as ECategory)}
                />
              )}

              {action && (
                <>
                  <Dropdown
                    placement='bottomRight'
                    menu={menuProps}
                    arrow={{ pointAtCenter: true }}
                    trigger={['click']}
                  >
                    <Button
                      size='small'
                      type='text'
                      icon={<MoreOutlined />}
                      className={clsx(styles.btnMore)}
                    />
                  </Dropdown>
                </>
              )}
            </div>
          </div>

          {/* Metadata Row: Category Tag + Level Stars + SRS Status Badge + Author */}
          {!!data.catId && (
            <Flex align={'center'} justify={'space-between'} gap={token.size / 2}>
              <Flex align={'center'} justify={'space-between'} gap={token.size / 2}>
                <Tag color={getCategoryColor(data.catId)} className={styles.categoryBadge}>
                  {getCategory(data.catId)}
                </Tag>

                <div className={styles.levelWrapper}>
                  <Level level={data.level as number} size={14} />
                </div>
              </Flex>

              <Flex align={'center'} justify={'space-between'} gap={token.size / 2}>
                <Button
                  type='text'
                  size='small'
                  icon={
                    <PlayingCardsFan
                      size={16}
                      style={{ color: isInFlashCard ? '#0ba270' : undefined }}
                      className={!isInFlashCard ? styles.headerActionDim : undefined}
                    />
                  }
                  onClick={handleToggleFlashCard}
                />

                <Button
                  type='text'
                  size='small'
                  icon={
                    isInChecklist ? (
                      <SquareCheck size={16} style={{ color: '#52c41a' }} />
                    ) : (
                      <SquareCheck size={16} className={styles.headerActionDim} />
                    )
                  }
                  onClick={handleToggleChecklist}
                />

                <Button
                  type='text'
                  size='small'
                  icon={
                    data.favorite ? (
                      <Heart
                        size={16}
                        fill='currentColor'
                        strokeWidth={0}
                        className={styles.favoriteActive}
                      />
                    ) : (
                      <Heart
                        size={16}
                        fill='currentColor'
                        strokeWidth={0}
                        className={styles.headerActionDim}
                      />
                    )
                  }
                  onClick={(e) => {
                    e.stopPropagation()
                    favorite(data)
                    onFavorite?.()
                  }}
                />

                {/* <Button
                  type='text'
                  size='small'
                  icon={
                    data.archive ? (
                      <SquareBookmark size={16} className={styles.archiveActive} />
                    ) : (
                      <SquareBookmark size={16} className={styles.headerActionDim} />
                    )
                  }
                  onClick={(e) => {
                    e.stopPropagation()
                    archive(data)
                    onArchive?.()
                  }}
                /> */}

                {/* {isItemDue(data) && (
                  <Tooltip title={`${getDueDurationText(data)}`}>
                    <Button
                      type='text'
                      size='small'
                      icon={<Clock size={16} style={{ color: token?.palette?.yellow?.[0] }} />}
                    />
                  </Tooltip>
                )} */}

                {/* {data.uid && (
                  <div className={styles.authorBadge} title={data.uid.email}>
                    <UserOutlined style={{ fontSize: 11 }} />
                    <span>{data.uid.firstName}</span>
                  </div>
                )} */}

                <Button type={'text'} size='small' onClick={handleQuickSpeak}>
                  <Volume1
                    size={16}
                    className={clsx(
                      styles.headerActionDim,
                      isSpeakingOrigin ? appStyle.soundPlaying : undefined,
                    )}
                  />
                </Button>
              </Flex>
            </Flex>
          )}

          {/* Reference dictionary links */}
          <Reference origin={data.origin} />

          {/* Tags */}
          {data.tags && data.tags.filter(Boolean).length > 0 && (
            <Tags label={'Tags'} tags={data.tags} searchBy={'tags'} />
          )}

          {/* Category-specific Tags: Form, Family, Relation */}
          {data.catId === ECategory.WORD && (
            <>
              {data.forms && data.forms.filter(Boolean).length > 0 && (
                <Tags label={'Form'} tags={data.forms} />
              )}

              {data.word_family && data.word_family.filter(Boolean).length > 0 && (
                <Tags label={'Family'} tags={data.word_family} />
              )}
            </>
          )}

          {data.relation && data.relation.filter(Boolean).length > 0 && (
            <Tags label={'Relation'} tags={data.relation} />
          )}

          {/* Meanings */}
          {displayMeanings &&
            displayMeanings.length > 0 &&
            displayMeanings.map((meaning, key) => {
              const originalMeaningIdx = (data.meanings || []).indexOf(meaning)
              return (
                <ItemMeaning
                  key={meaning.id || key}
                  itemData={data}
                  itemId={data.id}
                  meaning={meaning}
                  catId={data.catId as ECategory}
                  origin={data.origin}
                  onDeleteExample={(exIdx) =>
                    handleDeleteExample(originalMeaningIdx >= 0 ? originalMeaningIdx : key, exIdx)
                  }
                />
              )
            })}

          {/* Show / Hide more meanings */}
          {hasMoreMeanings && (
            <Button
              type='dashed'
              size='small'
              icon={showAllMeanings ? <UpOutlined /> : <DownOutlined />}
              onClick={() => setShowAllMeanings((prev) => !prev)}
              className={styles.toggleMeaningsBtn}
            >
              {showAllMeanings ? 'Collapse' : `Expand (+${hiddenCount})`}
            </Button>
          )}
        </Flex>
      )}
    </div>
  )
}
