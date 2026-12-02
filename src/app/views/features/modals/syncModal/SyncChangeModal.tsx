import React, { useState, useEffect, useRef } from 'react'
import { Modal, Button, Typography, Flex, Alert, theme, Tag } from 'antd'
import {
  CloudSyncOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  ClockCircleOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { useSelector } from '@/core/hooks/redux'
import {
  syncService,
  localDb,
  IDataChanges,
  useManualSync,
  SyncMode,
  SyncType,
} from '@/services/localDb'
import moment from 'moment'

const { Text, Title } = Typography

export interface SyncChangeModalProps {
  open?: boolean
  onClose?: () => void
}

interface ISyncFieldMismatch {
  key: string
  label: string
  detail: string
}

export const SyncChangeModal: React.FC<SyncChangeModalProps> = ({
  open: controlledOpen,
  onClose: controlledOnClose,
}) => {
  const { token } = theme.useToken()
  const { user, isAuth } = useSelector((state) => state.auth)

  const [internalOpen, setInternalOpen] = useState(false)
  const [changes, setChanges] = useState<IDataChanges | null>(null)
  const [syncingType, setSyncingType] = useState<SyncType | null>(null)
  const [hasSyncedInModal, setHasSyncedInModal] = useState(false)
  const [mismatches, setMismatches] = useState<ISyncFieldMismatch[]>([])
  const [syncError, setSyncError] = useState<string | null>(null)

  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : internalOpen

  const hasCheckedInitialRef = useRef(false)
  const isCheckingRef = useRef(false)

  const { isSyncing, progressText, syncNow, clearSyncFeedback } = useManualSync({
    showMessages: false,
  })

  // Detect data changes on initial page load / reload
  useEffect(() => {
    if (!isAuth || !user?.uid) return
    if (hasCheckedInitialRef.current || isCheckingRef.current) {
      return
    }

    const runDetection = async () => {
      isCheckingRef.current = true
      try {
        const detected = await syncService.detectDataChanges(user.uid, true)
        hasCheckedInitialRef.current = true

        if (detected.hasChanges) {
          setChanges(detected)
          setInternalOpen(true)
        } else {
          setChanges(null)
          setInternalOpen(false)
        }
      } catch (err) {
        console.warn('Initial data changes detection error:', err)
      } finally {
        isCheckingRef.current = false
      }
    }

    const timer = setTimeout(runDetection, 1200)
    return () => clearTimeout(timer)
  }, [isAuth, user?.uid])

  // When controlled open is passed, verify changes and auto-close if none
  useEffect(() => {
    if (isControlled && controlledOpen && user?.uid) {
      setHasSyncedInModal(false)
      setMismatches([])
      setSyncError(null)
      syncService.detectDataChanges(user.uid, true).then((detected) => {
        if (detected.hasChanges) {
          setChanges(detected)
        } else {
          setChanges(null)
          controlledOnClose?.()
        }
      })
    }
  }, [isControlled, controlledOpen, user?.uid, controlledOnClose])

  const handleClose = () => {
    if (isSyncing) return
    if (isControlled) {
      controlledOnClose?.()
    } else {
      setInternalOpen(false)
    }
    setChanges(null)
    setHasSyncedInModal(false)
    setMismatches([])
    setSyncError(null)
    clearSyncFeedback()
  }

  const verifySyncResults = async (
    uid: string,
    unsyncedRecords: { type: string; title: string; reason: string }[] = [],
  ): Promise<ISyncFieldMismatch[]> => {
    const [
      localItems,
      localBlogs,
      localDictations,
      localToeic,
      localSpeakingSets,
      serverItems,
      serverBlogs,
      serverDictations,
      serverToeic,
      serverSpeakingSets,
    ] = await Promise.all([
      localDb.items.where('uid').equals(uid).count(),
      localDb.blogs.where('uid').equals(uid).count(),
      localDb.listeningHistory.where('uid').equals(uid).count(),
      localDb.toeicExams.filter((e) => !e.is_deleted && !e.isSample).count(),
      localDb.speakingSets.where('uid').equals(uid).count(),
      syncService.getServerItemCount(uid, true).catch(() => null),
      syncService.getServerBlogCount(uid, true).catch(() => null),
      syncService.getServerDictationCount(uid, true).catch(() => null),
      syncService.getServerToeicCount(uid, true).catch(() => null),
      syncService.getServerSpeakingSetCount(uid, true).catch(() => null),
    ])

    const found: ISyncFieldMismatch[] = []

    const checkField = (
      key: string,
      label: string,
      localCount: number,
      serverCount: number | null,
      recordType: string,
    ) => {
      const typeErrors = unsyncedRecords.filter((r) => r.type === recordType)
      if (serverCount !== null && localCount !== serverCount) {
        found.push({
          key,
          label,
          detail: `Local (${localCount}) không khớp Cloud (${serverCount})`,
        })
      } else if (typeErrors.length > 0) {
        found.push({
          key,
          label,
          detail: `${typeErrors.length} bản ghi lỗi (${typeErrors[0].reason})`,
        })
      }
    }

    checkField('items', 'Vocabulary (Items)', localItems, serverItems, 'item')
    checkField('blogs', 'Articles (Blogs)', localBlogs, serverBlogs, 'blog')
    checkField('dictations', 'Dictation', localDictations, serverDictations, 'dictation')
    checkField('toeic', 'TOEIC Exams', localToeic, serverToeic, 'toeic')
    checkField('speakingSets', 'Speaking Set', localSpeakingSets, serverSpeakingSets, 'speakingSet')

    const readingErrors = unsyncedRecords.filter((r) => r.type === 'reading')
    if (readingErrors.length > 0) {
      found.push({
        key: 'reading',
        label: 'Reading Tests',
        detail: readingErrors[0].reason,
      })
    }

    return found
  }

  const handleSync = async (mode: SyncMode = 'sync', type: SyncType = 'all') => {
    if (isSyncing) return
    setSyncingType(type)
    setSyncError(null)
    setMismatches([])
    clearSyncFeedback()
    try {
      const result = await syncNow(mode, type)
      if (result && result.isSuccess && user?.uid) {
        const [detected, verifiedMismatches] = await Promise.all([
          syncService.detectDataChanges(user.uid, true),
          verifySyncResults(user.uid, result.unsyncedRecords || []),
        ])
        setChanges(detected)
        setMismatches(verifiedMismatches)
        setHasSyncedInModal(true)
      } else if (!result) {
        setSyncError('Không thể thực hiện đồng bộ. Vui lòng thử lại.')
        setHasSyncedInModal(true)
      }
    } catch (err: any) {
      console.error('Modal sync execution error:', err)
      setSyncError(err?.message || 'Đã xảy ra lỗi khi đồng bộ.')
      setHasSyncedInModal(true)
    } finally {
      setSyncingType(null)
    }
  }

  if (!isOpen) {
    return null
  }

  const lastSyncLabel = changes?.lastSyncTime
    ? moment(changes.lastSyncTime).fromNow()
    : 'Never synced on this device'

  const isAllSuccess = hasSyncedInModal && !isSyncing && !syncError && mismatches.length === 0

  return (
    <Modal
      open={isOpen}
      onCancel={handleClose}
      closable={!isSyncing}
      centered
      width={460}
      footer={
        <Flex justify='flex-end' gap={8} style={{ paddingTop: 8 }} wrap='wrap'>
          <Button onClick={handleClose} disabled={isSyncing}>
            {hasSyncedInModal ? 'Đóng' : 'Để sau'}
          </Button>
          <Button
            type='default'
            icon={<SyncOutlined />}
            loading={isSyncing && syncingType === 'all'}
            disabled={isSyncing}
            onClick={() => handleSync('full-sync', 'all')}
          >
            Full Sync
          </Button>
          <Button
            type='primary'
            icon={
              isSyncing && syncingType === 'all' ? <SyncOutlined spin /> : <CloudSyncOutlined />
            }
            loading={isSyncing && syncingType === 'all'}
            disabled={isSyncing}
            onClick={() => handleSync('sync', 'all')}
          >
            {isSyncing && syncingType === 'all' ? 'Syncing...' : 'Sync'}
          </Button>
        </Flex>
      }
      title={
        <Flex align='center' gap={10}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: token.borderRadiusLG,
              backgroundColor: token.colorPrimaryBg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CloudSyncOutlined style={{ fontSize: 20, color: token.colorPrimary }} />
          </div>
          <Flex vertical gap={2}>
            <Title level={5} style={{ margin: 0, lineHeight: 1.3 }}>
              Data Synchronization
            </Title>
            <Text type='secondary' style={{ fontSize: 12, fontWeight: 'normal' }}>
              {hasSyncedInModal ? 'Kết quả đồng bộ dữ liệu' : 'Phát hiện dữ liệu mới trên Cloud'}
            </Text>
          </Flex>
        </Flex>
      }
    >
      <div style={{ marginTop: 12 }}>
        {/* Before Sync: concise prompt */}
        {!isSyncing && !hasSyncedInModal && (
          <Text type='secondary' style={{ display: 'block', fontSize: 13 }}>
            Có dữ liệu mới hoặc thay đổi trên Cloud. Nhấn <b>Sync</b> để cập nhật về thiết bị này.
          </Text>
        )}

        {/* During Sync */}
        {isSyncing && (
          <Alert
            type='info'
            showIcon
            icon={<SyncOutlined spin />}
            message='Đang đồng bộ dữ liệu...'
            description={progressText || 'Đang tải và cập nhật dữ liệu vào bộ nhớ cục bộ...'}
          />
        )}

        {/* After Sync: only show result */}
        {!isSyncing && hasSyncedInModal && (
          <>
            {syncError && (
              <Alert type='error' showIcon message='Đồng bộ thất bại' description={syncError} />
            )}

            {isAllSuccess && (
              <Alert
                type='success'
                showIcon
                icon={<CheckCircleOutlined />}
                message='Sync thành công!'
                description='Tất cả dữ liệu giữa thiết bị và Cloud đã trùng khớp hoàn toàn.'
              />
            )}

            {!syncError && mismatches.length > 0 && (
              <Alert
                type='error'
                showIcon
                icon={<WarningOutlined />}
                message='Dữ liệu sau khi sync chưa trùng khớp'
                description={
                  <Flex vertical gap={6} style={{ marginTop: 6 }}>
                    {mismatches.map((m) => (
                      <Flex key={m.key} justify='space-between' align='center' gap={8} wrap='wrap'>
                        <Text strong style={{ fontSize: 12.5 }}>
                          {m.label}
                        </Text>
                        <Tag color='error' style={{ margin: 0 }}>
                          {m.detail}
                        </Tag>
                      </Flex>
                    ))}
                  </Flex>
                }
              />
            )}
          </>
        )}

        {/* Last Sync Info */}
        <Flex align='center' gap={6} style={{ marginTop: 14 }}>
          <ClockCircleOutlined style={{ color: token.colorTextTertiary, fontSize: 12 }} />
          <Text type='secondary' style={{ fontSize: 12 }}>
            Last synced: <Text style={{ fontSize: 12, fontWeight: 500 }}>{lastSyncLabel}</Text>
          </Text>
        </Flex>
      </div>
    </Modal>
  )
}
