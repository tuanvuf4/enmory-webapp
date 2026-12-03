import React, { useState, useMemo, useEffect } from 'react'
import {
  theme,
  Progress,
  Checkbox,
  Button,
  Empty,
  Spin,
  Segmented,
  Dropdown,
  Tag,
  Pagination,
  Input,
  Badge,
  Space,
  Alert,
} from 'antd'
import {
  DeleteOutlined,
  ClearOutlined,
  MoreOutlined,
  CheckSquareOutlined,
  UndoOutlined,
  EditOutlined,
  SearchOutlined,
  FilterOutlined,
  DownOutlined,
  AudioOutlined,
  PlusOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import clsx from 'clsx'
import { useChecklist, useSpeakingSet } from '@/core/hooks'
import { useManualSync } from '@/services/localDb'
import { ISpeakingSetItem, TSpeakingSetTargetType } from '@/models/speakingSet.model'
import { useExampleModal, useItemModal, usePrompt, useShadowingModal } from '@/helpers/hooks'
import { getCategory } from '@/helpers/item'
import { ECategory, IExample, IItem } from '@/models/item.model'
import { TShadowingItem } from '@/views/features/shadowing/Shadowing'
import { AddSpeakingModal } from './AddSpeakingModal'
import styles from './speakingSet.module.scss'

type FilterType = 'all' | 'active' | 'completed'
type TypeFilter = 'all' | TSpeakingSetTargetType

const PAGE_SIZE = 10

const stripHtml = (html?: string): string => {
  if (!html) return ''
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
}

const toShadowingItem = (entry: ISpeakingSetItem): TShadowingItem => {
  if (entry.targetType === 'item') {
    if (entry.rawItem) return entry.rawItem
    return {
      id: entry.targetId,
      origin: entry.origin,
      catId: entry.catId as ECategory,
      meanings: entry.meanings || (entry.translation ? [{ translation: entry.translation }] : []),
    } as IItem
  }

  if (entry.rawExample) return entry.rawExample
  return {
    id: entry.targetId,
    origin: entry.origin,
    translation: entry.translation || '',
    note: entry.note,
    itemId: entry.itemId,
    itemOrigin: entry.itemOrigin,
    catId: entry.catId,
  } as IExample
}

const getTargetTypeLabel = (type: TSpeakingSetTargetType) => {
  switch (type) {
    case 'item':
      return { label: 'Item', color: 'blue' }
    case 'example':
      return { label: 'Example', color: 'cyan' }
    case 'custom':
      return { label: 'Custom', color: 'purple' }
  }
}

export const SpeakingSet: React.FC = () => {
  const { token } = theme.useToken()
  const {
    speakingSet,
    isLoading,
    isError,
    refetch,
    toggleItem,
    removeItem,
    clearCompleted,
    clearAll,
    setAllCompletion,
  } = useSpeakingSet()
  const { openItemModal } = useItemModal()
  const { openExampleModal } = useExampleModal()
  const { openShadowingModal } = useShadowingModal()
  const { isItemInChecklist, toggleChecklist } = useChecklist()
  const { isSyncing, syncNow } = useManualSync({ showMessages: true })
  const { message, confirm } = usePrompt()

  const [filter, setFilter] = useState<FilterType>('active')
  const [selectedType, setSelectedType] = useState<TypeFilter>('all')
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false)

  const total = speakingSet.length
  const completed = speakingSet.filter((item) => item.isCompleted).length
  const toPractice = total - completed
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0

  const typeCounts = useMemo(() => {
    const counts: Record<TSpeakingSetTargetType, number> = {
      item: 0,
      example: 0,
      custom: 0,
    }
    speakingSet.forEach((entry) => {
      counts[entry.targetType] = (counts[entry.targetType] || 0) + 1
    })
    return counts
  }, [speakingSet])

  const typeMenuItems = useMemo(
    () => [
      {
        key: 'all',
        label: (
          <div className='flex items-center justify-between gap-4' style={{ minWidth: 110 }}>
            <span>All</span>
            <span style={{ fontSize: 11, opacity: 0.65, fontWeight: 500 }}>{total}</span>
          </div>
        ),
      },
      {
        key: 'item',
        label: (
          <div className='flex items-center justify-between gap-4' style={{ minWidth: 110 }}>
            <span>Item</span>
            <span style={{ fontSize: 11, opacity: 0.65, fontWeight: 500 }}>{typeCounts.item}</span>
          </div>
        ),
      },
      {
        key: 'example',
        label: (
          <div className='flex items-center justify-between gap-4' style={{ minWidth: 110 }}>
            <span>Example</span>
            <span style={{ fontSize: 11, opacity: 0.65, fontWeight: 500 }}>
              {typeCounts.example}
            </span>
          </div>
        ),
      },
      {
        key: 'custom',
        label: (
          <div className='flex items-center justify-between gap-4' style={{ minWidth: 110 }}>
            <span>Custom</span>
            <span style={{ fontSize: 11, opacity: 0.65, fontWeight: 500 }}>
              {typeCounts.custom}
            </span>
          </div>
        ),
      },
    ],
    [total, typeCounts],
  )

  const handleDelete = async (entry: ISpeakingSetItem) => {
    try {
      await removeItem(entry.speakingSetId)
      message({
        type: 'success',
        content: `Removed "${stripHtml(entry.origin)}" from Speaking Set!`,
      })
    } catch (error: any) {
      message({
        type: 'error',
        content: error?.message || 'Failed to remove item from Speaking Set',
      })
    }
  }

  const handleClearCompleted = async () => {
    try {
      const res = await clearCompleted()
      if (res.isSuccess) {
        message({
          type: 'success',
          content: res.message || `Cleared ${completed} practiced item(s)!`,
        })
      }
    } catch (error: any) {
      message({
        type: 'error',
        content: error?.message || 'Failed to clear practiced items',
      })
    }
  }

  const handleClearAll = async () => {
    try {
      const res = await clearAll()
      if (res.isSuccess) {
        message({
          type: 'success',
          content: res.message || 'Cleared all items from Speaking Set!',
        })
      }
    } catch (error: any) {
      message({
        type: 'error',
        content: error?.message || 'Failed to clear Speaking Set',
      })
    }
  }

  const handleSetAllCompletion = async (isCompleted: boolean) => {
    try {
      await setAllCompletion(isCompleted)
      message({
        type: 'success',
        content: isCompleted ? 'Marked all items as practiced!' : 'Reset all items to unpracticed!',
      })
    } catch (error: any) {
      message({
        type: 'error',
        content: error?.message || 'Failed to update items',
      })
    }
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return speakingSet.filter((entry) => {
      if (filter === 'active' && entry.isCompleted) return false
      if (filter === 'completed' && !entry.isCompleted) return false

      if (selectedType !== 'all' && entry.targetType !== selectedType) return false

      if (q) {
        const originMatch = stripHtml(entry.origin).toLowerCase().includes(q)
        const transMatch = stripHtml(entry.translation).toLowerCase().includes(q)
        const meaningMatch = (entry.meanings || []).some(
          (m) =>
            stripHtml(m.translation).toLowerCase().includes(q) ||
            stripHtml(m.definition).toLowerCase().includes(q),
        )
        return originMatch || transMatch || meaningMatch
      }

      return true
    })
  }, [speakingSet, filter, selectedType, searchQuery])

  const handlePracticeAll = () => {
    const targets = filteredItems.length > 0 ? filteredItems : speakingSet
    if (targets.length === 0) return
    openShadowingModal(targets.map(toShadowingItem))
  }

  const totalPages = Math.ceil(filteredItems.length / PAGE_SIZE) || 1
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages)

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [totalPages, currentPage])

  const paginatedItems = useMemo(() => {
    const start = (safeCurrentPage - 1) * PAGE_SIZE
    return filteredItems.slice(start, start + PAGE_SIZE)
  }, [filteredItems, safeCurrentPage])

  if (isLoading) {
    return (
      <div className='flex justify-center items-center p-6'>
        <Spin tip='Loading...' />
      </div>
    )
  }

  if (isError) {
    return (
      <div className='p-4'>
        <Alert
          type='error'
          message='Không thể tải Speaking Set'
          description={
            <Space direction='vertical' style={{ marginTop: 8 }}>
              <span>Đã xảy ra lỗi trong quá trình tải dữ liệu Speaking Set.</span>
              <Button size='small' type='primary' onClick={() => refetch()}>
                Thử lại
              </Button>
            </Space>
          }
          showIcon
        />
      </div>
    )
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        {/* Row 1: Practiced progress (Left) & Actions (Right) */}
        <div className={styles.topRow}>
          {total > 0 ? (
            <div className={styles.progressContainer}>
              <div className={styles.progressHeader}>
                <span className={styles.practicedText}>
                  <strong>{completed}</strong> / {total}
                </span>
                <span className={styles.percentText}>{percent}%</span>
              </div>

              <Progress
                percent={percent}
                showInfo={false}
                strokeColor={token.colorPrimary}
                trailColor='rgba(255, 255, 255, 0.08)'
                size={['100%', 5]}
                className={styles.progressBar}
              />
            </div>
          ) : (
            <div style={{ flex: 1 }} />
          )}

          <div className={styles.topActions}>
            <Button
              size='middle'
              type='primary'
              icon={<PlusOutlined />}
              onClick={() => setIsAddModalOpen(true)}
            >
              Add
            </Button>

            <Button
              size='middle'
              icon={<SyncOutlined spin={isSyncing} />}
              loading={isSyncing}
              onClick={() => syncNow('sync', 'speakingSet')}
            />

            {total > 0 && (
              <Button size='middle' icon={<AudioOutlined />} onClick={handlePracticeAll} />
            )}

            {total > 0 && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    {
                      key: 'practice-all',
                      icon: <AudioOutlined />,
                      label: 'Practice with Shadowing',
                      onClick: handlePracticeAll,
                    },
                    { type: 'divider' as const },
                    {
                      key: 'mark-all-done',
                      icon: <CheckSquareOutlined />,
                      label: 'Mark all as practiced',
                      disabled: total === 0 || toPractice === 0,
                      onClick: () => handleSetAllCompletion(true),
                    },
                    {
                      key: 'reset-all',
                      icon: <UndoOutlined />,
                      label: 'Reset all to unpracticed',
                      disabled: total === 0 || completed === 0,
                      onClick: () => handleSetAllCompletion(false),
                    },
                    ...(completed > 0
                      ? [
                          { type: 'divider' as const },
                          {
                            key: 'clear-completed',
                            icon: <ClearOutlined />,
                            label: `Clear Done (${completed} items)`,
                            onClick: () => {
                              confirm({
                                title: 'Clear Practiced Items?',
                                content: `Remove ${completed} practiced item(s) from your Speaking Set?`,
                                okText: 'Clear',
                                okType: 'danger',
                                onOk: handleClearCompleted,
                              })
                            },
                          },
                        ]
                      : []),
                    { type: 'divider' as const },
                    {
                      key: 'clear-all',
                      icon: <DeleteOutlined />,
                      danger: true,
                      label: 'Clear entire Speaking Set',
                      disabled: total === 0,
                      onClick: () => {
                        confirm({
                          title: 'Clear Entire Speaking Set?',
                          content:
                            'Are you sure you want to remove all items from your Speaking Set?',
                          okText: 'Clear All',
                          okType: 'danger',
                          onOk: handleClearAll,
                        })
                      },
                    },
                  ],
                }}
              >
                <Button size='middle' type='default' icon={<MoreOutlined />} title='More actions' />
              </Dropdown>
            )}
          </div>
        </div>

        {/* Row 2: Filter Tabs (Left) & Search + Type Filter (Right) */}
        {total > 0 && (
          <div className={styles.filterRow}>
            <Segmented
              size='small'
              className={styles.filterSegmented}
              value={filter}
              onChange={(val) => {
                setFilter(val as FilterType)
                setCurrentPage(1)
              }}
              options={[
                {
                  label: (
                    <Space
                      size={6}
                      align='center'
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      <span>All</span>
                      <Badge
                        count={total}
                        showZero
                        overflowCount={999}
                        style={{
                          backgroundColor: token.colorPrimary,
                          color: token.colorWhite,
                          fontSize: 11,
                          lineHeight: '16px',
                          height: 16,
                          minWidth: 16,
                          padding: '0 5px',
                          boxShadow: 'none',
                        }}
                      />
                    </Space>
                  ),
                  value: 'all',
                },
                {
                  label: (
                    <Space
                      size={6}
                      align='center'
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      <span>Progress</span>
                      <Badge
                        count={toPractice}
                        showZero
                        overflowCount={999}
                        style={{
                          backgroundColor: token.colorWarning,
                          color: token.colorWhite,
                          fontSize: 11,
                          lineHeight: '16px',
                          height: 16,
                          minWidth: 16,
                          padding: '0 5px',
                          boxShadow: 'none',
                        }}
                      />
                    </Space>
                  ),
                  value: 'active',
                },
                {
                  label: (
                    <Space
                      size={6}
                      align='center'
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      <span>Done</span>
                      <Badge
                        count={completed}
                        showZero
                        overflowCount={999}
                        style={{
                          backgroundColor: token.colorSuccess,
                          color: token.colorWhite,
                          fontSize: 11,
                          lineHeight: '16px',
                          height: 16,
                          minWidth: 16,
                          padding: '0 5px',
                          boxShadow: 'none',
                        }}
                      />
                    </Space>
                  ),
                  value: 'completed',
                },
              ]}
            />

            <div className={styles.filterControls}>
              <Input
                className={styles.searchInput}
                prefix={<SearchOutlined className={styles.searchIcon} />}
                placeholder='Search'
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
                allowClear
              />

              <Dropdown
                trigger={['click']}
                menu={{
                  items: typeMenuItems,
                  selectedKeys: [selectedType],
                  onClick: ({ key }) => {
                    setSelectedType(key as TypeFilter)
                    setCurrentPage(1)
                  },
                }}
              >
                <Button
                  size='small'
                  className={clsx(selectedType !== 'all' && styles.filterTypeActive)}
                  icon={<FilterOutlined style={{ fontSize: 13 }} />}
                >
                  <span className={styles.filterTypeLabel}>
                    {selectedType === 'all' ? 'Type' : getTargetTypeLabel(selectedType).label}
                  </span>
                  <DownOutlined className={styles.filterTypeDown} />
                </Button>
              </Dropdown>
            </div>
          </div>
        )}
      </div>

      {filteredItems.length === 0 ? (
        <div className={styles.emptyState}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              total === 0 ? (
                <span>
                  No items in your Speaking Set yet.
                  <br />
                  Click <b>Add</b> above or use the <b>Speaking Set</b> action on any item or
                  example.
                </span>
              ) : searchQuery ? (
                <span>No items found matching &quot;{searchQuery}&quot;.</span>
              ) : selectedType !== 'all' ? (
                <span>No {selectedType} entries found.</span>
              ) : filter === 'active' ? (
                <span>🎉 Great job! You have practiced all items in your Speaking Set.</span>
              ) : (
                <span>No items match the selected filter.</span>
              )
            }
          />
          {total === 0 && (
            <Button type='primary' icon={<PlusOutlined />} onClick={() => setIsAddModalOpen(true)}>
              Add Item or Example
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className='flex flex-col gap-2'>
            {paginatedItems.map((entry) => {
              const typeBadge = getTargetTypeLabel(entry.targetType)
              const categoryLabel =
                entry.catId !== undefined ? getCategory(entry.catId as ECategory) : null
              const quickMeaning =
                entry.translation ||
                entry.meanings?.[0]?.translation ||
                entry.meanings?.[0]?.definition ||
                ''

              const menuItems = [
                {
                  key: 'speak',
                  icon: <AudioOutlined />,
                  label: 'Practice',
                  onClick: () => openShadowingModal([toShadowingItem(entry)]),
                },
                ...(entry.targetType === 'item'
                  ? [
                      {
                        key: 'checklist',
                        icon: (
                          <CheckSquareOutlined
                            style={{
                              color: isItemInChecklist(entry.targetId) ? '#52c41a' : undefined,
                            }}
                          />
                        ),
                        label: 'Checklist',
                        onClick: async () => {
                          const targetItem =
                            entry.rawItem ||
                            ({
                              id: entry.targetId,
                              origin: entry.origin,
                              catId: entry.catId as ECategory,
                            } as IItem)
                          const res = await toggleChecklist(targetItem)
                          message({
                            type: res.isSuccess ? 'success' : 'info',
                            content: res.message,
                          })
                        },
                      },
                      {
                        key: 'edit',
                        icon: <EditOutlined style={{ color: token.palette?.gold?.[7] }} />,
                        label: 'Edit',
                        onClick: () =>
                          openItemModal('edit', entry.rawItem || ({ id: entry.targetId } as IItem)),
                      },
                    ]
                  : entry.targetType === 'example' && entry.rawExample
                    ? [
                        {
                          key: 'edit',
                          icon: <EditOutlined style={{ color: token.palette?.gold?.[7] }} />,
                          label: 'Edit',
                          onClick: () => openExampleModal('edit', entry.rawExample!),
                        },
                      ]
                    : []),
                {
                  key: 'delete',
                  danger: true,
                  icon: <DeleteOutlined />,
                  label: 'Delete',
                  onClick: () => handleDelete(entry),
                },
              ]

              return (
                <div
                  key={entry.speakingSetId}
                  className={clsx(styles.itemCard, entry.isCompleted && styles.completed)}
                  style={{
                    backgroundColor: token.colorBgContainer,
                    borderColor: entry.isCompleted ? token.colorBorderSecondary : token.colorBorder,
                  }}
                  onClick={() => {
                    if (entry.targetType === 'item') {
                      openItemModal('view', entry.rawItem || ({ id: entry.targetId } as IItem))
                    } else if (entry.targetType === 'example') {
                      const parentItemId = entry.itemId || entry.rawExample?.itemId
                      if (parentItemId) {
                        openItemModal('view', { id: parentItemId } as IItem)
                      } else {
                        openShadowingModal([toShadowingItem(entry)])
                      }
                    } else {
                      openShadowingModal([toShadowingItem(entry)])
                    }
                  }}
                >
                  <div className={styles.itemHeader}>
                    <div className={styles.itemLeft}>
                      <div onClick={(e) => e.stopPropagation()} className='flex items-center'>
                        <Checkbox
                          checked={entry.isCompleted}
                          onChange={(e) => toggleItem(entry.speakingSetId, e.target.checked)}
                        />
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className='flex items-center flex-wrap gap-1.5'>
                          <span className={styles.wordOrigin} style={{ color: token.colorText }}>
                            {stripHtml(entry.origin)}
                          </span>

                          <Tag
                            color={typeBadge.color}
                            className={styles.categoryTag}
                            style={{ marginLeft: 4 }}
                          >
                            {typeBadge.label}
                          </Tag>

                          {categoryLabel && (
                            <Tag
                              className={styles.categoryTag}
                              color='default'
                              style={{
                                backgroundColor: token.colorFillAlter,
                                borderColor: token.colorBorderSecondary,
                                color: token.colorTextTertiary,
                              }}
                            >
                              {categoryLabel}
                            </Tag>
                          )}
                        </div>

                        {quickMeaning && (
                          <div
                            className={styles.quickMeaning}
                            style={{ color: token.colorTextSecondary }}
                            title={stripHtml(quickMeaning)}
                            dangerouslySetInnerHTML={{ __html: quickMeaning }}
                          />
                        )}
                      </div>
                    </div>

                    <div className={styles.actions} onClick={(e) => e.stopPropagation()}>
                      <Dropdown
                        trigger={['click']}
                        placement='bottomRight'
                        menu={{ items: menuItems }}
                      >
                        <Button type='text' size='small' icon={<MoreOutlined />} />
                      </Dropdown>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {filteredItems.length > PAGE_SIZE && (
            <div className={styles.paginationWrapper}>
              <Pagination
                current={safeCurrentPage}
                pageSize={PAGE_SIZE}
                total={filteredItems.length}
                onChange={(page) => setCurrentPage(page)}
                showSizeChanger={false}
                size='small'
              />
            </div>
          )}
        </>
      )}

      <AddSpeakingModal open={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} />
    </div>
  )
}
