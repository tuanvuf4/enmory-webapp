import React, { useState, useEffect, useRef } from 'react'
import { App, Modal, Button, Checkbox, Select, Typography, Flex, theme, Tag } from 'antd'
import {
  CloudSyncOutlined,
  SyncOutlined,
  ClockCircleOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { appSetting } from '@/config/appConfig'
import { useDispatch, useSelector } from '@/core/hooks/redux'
import { apiUser } from '@/services/firebase/api/user.api'
import { authAction } from '@/store/reducers/auth.reducer'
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

type TMuteDuration = '1h' | '12h' | '24h' | 'never'

const getSnoozeStorageKey = (uid?: string) => `enmory_sync_snooze_until_${uid || 'default'}`

const MUTE_OPTIONS: Array<{ label: string; value: TMuteDuration }> = [
  { label: '1 hour', value: '1h' },
  { label: '12 hours', value: '12h' },
  { label: '24 hours', value: '24h' },
  { label: "Don't ask again", value: 'never' },
]

export interface SyncChangeModalProps {
  open?: boolean
  onClose?: () => void
}

interface ISyncFieldMismatch {
  key: string
  label: string
  detail: string
}

const SYNC_ERROR_NOTIF_KEY = 'enmory-sync-modal-error'

export const SyncChangeModal: React.FC<SyncChangeModalProps> = ({
  open: controlledOpen,
  onClose: controlledOnClose,
}) => {
  const { token } = theme.useToken()
  const { notification } = App.useApp()
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const { user, isAuth } = useSelector((state) => state.auth)

  const [internalOpen, setInternalOpen] = useState(false)
  const [changes, setChanges] = useState<IDataChanges | null>(null)
  const [muteChecked, setMuteChecked] = useState(false)
  const [muteDuration, setMuteDuration] = useState<TMuteDuration>('1h')

  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : internalOpen

  const hasCheckedInitialRef = useRef(false)
  const isCheckingRef = useRef(false)

  const { isSyncing, syncNow, clearSyncFeedback } = useManualSync({
    showMessages: false,
  })

  // Detect data changes on initial page load / reload
  useEffect(() => {
    if (!isAuth || !user?.uid) return
    if (user?.configuration?.showSyncModal === false) {
      hasCheckedInitialRef.current = true
      return
    }
    try {
      const snoozeUntil = window.localStorage.getItem(getSnoozeStorageKey(user.uid))
      if (snoozeUntil && Date.now() < Number(snoozeUntil)) {
        hasCheckedInitialRef.current = true
        return
      }
    } catch {}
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
  }, [isAuth, user?.uid, user?.configuration?.showSyncModal])

  // When controlled open is passed, verify changes and auto-close if none
  useEffect(() => {
    if (isControlled && controlledOpen && user?.uid) {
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

  const closeModalOnly = () => {
    if (isControlled) {
      controlledOnClose?.()
    } else {
      setInternalOpen(false)
    }
    setMuteChecked(false)
    clearSyncFeedback()
  }

  const applyMutePreference = async () => {
    if (!muteChecked || !user?.uid) return

    if (muteDuration === 'never') {
      const nextConfig = {
        ...appSetting.meta,
        ...user.configuration,
        showSyncModal: false,
      }
      dispatch(authAction.updateUserConfig(nextConfig))
      try {
        await apiUser.updateUserConfig(nextConfig)
      } catch (err) {
        console.warn('Failed to persist showSyncModal=false:', err)
      }
      return
    }

    const hours = muteDuration === '1h' ? 1 : muteDuration === '12h' ? 12 : 24
    const snoozeUntil = Date.now() + hours * 60 * 60 * 1000
    try {
      window.localStorage.setItem(getSnoozeStorageKey(user.uid), String(snoozeUntil))
    } catch {}
  }

  const handleClose = () => {
    if (isSyncing) return
    applyMutePreference()
    closeModalOnly()
    setChanges(null)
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
          detail: `Local (${localCount}) ≠ Cloud (${serverCount})`,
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

  const showErrorNotification = (description: React.ReactNode) => {
    notification.error({
      key: SYNC_ERROR_NOTIF_KEY,
      message: 'Đồng bộ chưa thành công',
      description,
      duration: 10,
      btn: (
        <Button
          type='primary'
          size='small'
          icon={<UserOutlined />}
          onClick={() => {
            notification.destroy(SYNC_ERROR_NOTIF_KEY)
            navigate('/setting')
          }}
        >
          Vào Setting
        </Button>
      ),
    })
  }

  const handleSync = async (mode: SyncMode = 'sync', type: SyncType = 'all') => {
    if (isSyncing) return

    applyMutePreference()
    // Đóng modal ngay lập tức; nút Sync trên Header sẽ tự xoay qua useManualSync
    closeModalOnly()

    try {
      const result = await syncNow(mode, type)

      if (result && result.isSuccess && user?.uid) {
        const mismatches = await verifySyncResults(user.uid, result.unsyncedRecords || [])
        setChanges(null)

        if (mismatches.length === 0) {
          notification.success({
            message: 'Sync thành công!',
            description: 'Tất cả dữ liệu giữa thiết bị và Cloud đã trùng khớp hoàn toàn.',
            duration: 5,
          })
        } else {
          showErrorNotification(
            <Flex vertical gap={6} style={{ marginTop: 4 }}>
              <Text type='secondary' style={{ fontSize: 12.5 }}>
                Một số trường dữ liệu chưa trùng khớp sau khi đồng bộ:
              </Text>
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
            </Flex>,
          )
        }
      } else {
        showErrorNotification('Không thể thực hiện đồng bộ. Vui lòng kiểm tra lại trong Profile.')
      }
    } catch (err: any) {
      console.error('Modal sync execution error:', err)
      showErrorNotification(err?.message || 'Đã xảy ra lỗi khi đồng bộ dữ liệu.')
    }
  }

  if (!isOpen) {
    return null
  }

  const lastSyncLabel = changes?.lastSyncTime
    ? moment(changes.lastSyncTime).fromNow()
    : 'Never synced on this device'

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
            Để sau
          </Button>
          <Button
            type='default'
            icon={<SyncOutlined />}
            disabled={isSyncing}
            onClick={() => handleSync('full-sync', 'all')}
          >
            Full Sync
          </Button>
          <Button
            type='primary'
            icon={<CloudSyncOutlined />}
            disabled={isSyncing}
            onClick={() => handleSync('sync', 'all')}
          >
            Sync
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
              Phát hiện dữ liệu mới trên Cloud
            </Text>
          </Flex>
        </Flex>
      }
    >
      <div style={{ marginTop: 12 }}>
        <Text type='secondary' style={{ display: 'block', fontSize: 13 }}>
          Có dữ liệu mới hoặc thay đổi trên Cloud. Nhấn <b>Sync</b> để cập nhật về thiết bị này.
        </Text>

        <Flex align='center' gap={6} style={{ marginTop: 14 }}>
          <ClockCircleOutlined style={{ color: token.colorTextTertiary, fontSize: 12 }} />
          <Text type='secondary' style={{ fontSize: 12 }}>
            Last synced: <Text style={{ fontSize: 12, fontWeight: 500 }}>{lastSyncLabel}</Text>
          </Text>
        </Flex>

        <Flex
          align='center'
          justify='space-between'
          gap={10}
          wrap='wrap'
          style={{
            marginTop: 16,
            padding: '10px 12px',
            borderRadius: token.borderRadius,
            background: token.colorFillAlter,
            border: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <Checkbox
            checked={muteChecked}
            onChange={(e) => setMuteChecked(e.target.checked)}
            style={{ fontSize: 12.5 }}
          >
            Tắt thông báo trong
          </Checkbox>

          <Select
            size='small'
            value={muteDuration}
            disabled={!muteChecked}
            onChange={(val) => setMuteDuration(val as TMuteDuration)}
            options={MUTE_OPTIONS}
            style={{ width: 150 }}
          />
        </Flex>
      </div>
    </Modal>
  )
}
