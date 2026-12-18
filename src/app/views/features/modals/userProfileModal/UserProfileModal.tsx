import React, { useEffect, useState } from 'react'
import { Avatar, Button, Flex, Input, Modal, theme, Typography } from 'antd'
import { CloseOutlined, GlobalOutlined, UserOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from '@/core/hooks'
import { useAuthLogout } from '@/core/hooks/useAuthLogout'
import { usePrompt } from '@/helpers/hooks'
import { apiAuth } from '@/services/firebase'
import { firebaseAuthService } from '@/services/firebase/authService'
import { exampleAction } from '@/store/reducers/example.reducer'
import { iotdAction } from '@/store/reducers/iotd.reducer'
import { studySetAction } from '@/store/reducers/studySet.reducer'
import { Moon, RefreshCcw, Sun } from 'lucide-react'
import { useManualSync } from '@/services/localDb/useManualSync'
import { settingAction } from '@/store/reducers/setting.reducer'

interface UserProfileModalProps {
  open: boolean
  onClose: () => void
}

type StudyLanguage = 'English' | 'Chinese'
type InterfaceLanguage = 'English' | 'Chinese' | 'Tiếng Việt'
type LearningGoal = 'General Fluency' | 'TOEIC' | 'IELTS' | 'HSK'
type VoiceId = 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir'

interface IUserPreferences {
  studyLanguage: StudyLanguage
  interfaceLanguage: InterfaceLanguage
  learningGoal: LearningGoal
  voice: VoiceId
}

const getPrefsKey = (uid?: string) => `enmory_user_prefs_${uid || 'default'}`

const loadPreferences = (uid?: string): IUserPreferences => {
  const defaults: IUserPreferences = {
    studyLanguage: 'English',
    interfaceLanguage: 'English',
    learningGoal: 'General Fluency',
    voice: 'Puck',
  }
  if (typeof window === 'undefined') return defaults
  try {
    const raw = window.localStorage.getItem(getPrefsKey(uid))
    if (!raw) return defaults
    return { ...defaults, ...JSON.parse(raw) }
  } catch {
    return defaults
  }
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ open, onClose }) => {
  const { token } = theme.useToken()
  const { isAuth, user } = useSelector((state) => state.auth)
  const { themeMode } = useSelector((state) => state.setting)
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { logout } = useAuthLogout()

  const { isSyncing, lastSyncTime, syncNow } = useManualSync()

  const { message } = usePrompt()
  const isDark = themeMode === 'dark'
  const [prefs, setPrefs] = useState<IUserPreferences>(() => loadPreferences(user?.uid))
  const [password, setPassword] = useState('')
  const [isLinking, setIsLinking] = useState(false)

  const fbUser = firebaseAuthService.getCurrentUser()
  const isSyncedWithGoogle =
    user?.provider === 'google' ||
    Boolean(fbUser?.providerData?.some((p) => p?.providerId === 'google.com'))

  useEffect(() => {
    if (open) {
      setPrefs(loadPreferences(user?.uid))
      setPassword('')
    }
  }, [open, user?.uid])

  const handleEnableEmailPassword = async () => {
    if (!user?.email) {
      message({ type: 'error', content: 'No email available for the current user.' })
      return
    }
    if (!password || password.length < 6) {
      message({ type: 'error', content: 'Password must be at least 6 characters.' })
      return
    }

    setIsLinking(true)
    try {
      const result = await apiAuth.linkEmailPassword(user.email, password)
      if (result.isSuccess) {
        message({
          type: 'success',
          content: 'Email/password login enabled successfully.',
        })
        setPassword('')
      } else {
        message({
          type: 'error',
          content: result.message || 'Failed to enable email/password login.',
        })
      }
    } catch (error: any) {
      console.error('Error enabling email/password login:', error)
      if (error.code === 'auth/provider-already-linked') {
        message({ type: 'error', content: 'This email is already linked to your account.' })
        return
      }
      message({ type: 'error', content: error.message || 'Failed to enable email/password login.' })
    } finally {
      setIsLinking(false)
    }
  }

  const updatePref = <K extends keyof IUserPreferences>(key: K, value: IUserPreferences[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value }
      try {
        window.localStorage.setItem(getPrefsKey(user?.uid), JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const handleSignOut = async () => {
    onClose()
    await logout()
    dispatch(studySetAction.resetStudySet())
    dispatch(iotdAction.resetIotd())
    dispatch(exampleAction.reset())
    navigate('/login')
  }

  const avatarChar = user?.displayName
    ? user.displayName.charAt(0).toUpperCase()
    : user?.email
      ? user.email.charAt(0).toUpperCase()
      : 'E'

  const surfaceBg = isDark ? 'rgba(24, 24, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)'
  const subtleBg = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.04)'
  const subtleBorder = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.1)'

  const pillButtonStyle = (active: boolean): React.CSSProperties => ({
    padding: '8px 12px',
    borderRadius: 12,
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    cursor: 'pointer',
    transition: 'all 0.18s ease',
    textAlign: 'center',
    border: active ? '1px solid #6366f1' : `1px solid ${subtleBorder}`,
    background: active ? '#5b5bf0' : subtleBg,
    color: active ? '#ffffff' : token.colorText,
  })

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      centered
      width={520}
      styles={{
        mask: {
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
        },
        content: {
          padding: 24,
          borderRadius: 24,
          background: surfaceBg,
          border: `1px solid ${subtleBorder}`,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.45)',
        },
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <Avatar
              size={44}
              src={user?.photoURL || undefined}
              icon={!user?.photoURL ? <UserOutlined /> : undefined}
              style={{
                backgroundColor: '#4f46e5',
                color: '#ffffff',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {avatarChar}
            </Avatar>
            <div style={{ minWidth: 0 }}>
              <h3
                style={{
                  margin: 0,
                  fontSize: 18,
                  fontWeight: 700,
                  color: token.colorTextHeading,
                  lineHeight: 1.3,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user?.displayName || 'Enmory Learner'}
              </h3>
              <div
                style={{
                  fontSize: 12.5,
                  color: token.colorTextSecondary,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user?.email || 'Guest Mode (Saved on this device)'}
              </div>
            </div>
          </div>

          <button
            type='button'
            aria-label='Close account modal'
            onClick={onClose}
            style={{
              width: 34,
              height: 34,
              borderRadius: '9999px',
              border: `1px solid ${subtleBorder}`,
              background: subtleBg,
              color: token.colorTextSecondary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <CloseOutlined style={{ fontSize: 14 }} />
          </button>
        </div>

        {/* Cloud Sync Status / Enable Email-Password Login */}
        {isSyncedWithGoogle ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 16px',
              borderRadius: 16,
              background: subtleBg,
              border: `1px solid ${subtleBorder}`,
            }}
          >
            <span style={{ fontSize: 13, color: token.colorTextSecondary }}>Cloud Sync Status</span>
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: '#10b981',
              }}
            >
              Synced with Google Account
            </span>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '12px 14px',
              borderRadius: 16,
              background: subtleBg,
              border: `1px solid ${subtleBorder}`,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600, color: token.colorTextSecondary }}>
              Enable login using the email/password
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Input.Password
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder='Password'
                style={{ flex: 1 }}
              />
              <Button type='primary' onClick={handleEnableEmailPassword} loading={isLinking}>
                Link account
              </Button>
            </div>
          </div>
        )}

        <div>
          <Flex align='center' justify='space-between' gap={token.size}>
            <Flex align='center' justify='space-between' gap={token.size}>
              <div>
                <Typography.Paragraph
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: token.colorTextSecondary,
                    marginBottom: 0,
                  }}
                >
                  Last Synced:
                </Typography.Paragraph>
                <Typography.Paragraph
                  style={{
                    fontSize: 11,
                    color: token.colorTextSecondary,
                    marginBottom: 0,
                  }}
                >
                  {lastSyncTime ? new Date(lastSyncTime).toLocaleString() : 'Never'}
                </Typography.Paragraph>
              </div>

              <Button
                type='text'
                size='small'
                aria-label='Sync data'
                onClick={() => syncNow()}
                disabled={isSyncing}
              >
                <RefreshCcw
                  style={{ color: token.colorTextSecondary }}
                  className={` ${isSyncing ? 'animate-spin' : ''}`}
                />
              </Button>
            </Flex>

            <Flex align='center' justify='space-between' gap={token.size}>
              <Typography.Paragraph
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: token.colorTextSecondary,
                  marginBottom: 0,
                }}
              >
                Theme:
              </Typography.Paragraph>

              <Button
                type='text'
                aria-label='Toggle Theme'
                onClick={() => dispatch(settingAction.toggleTheme())}
                style={{
                  color: themeMode === 'dark' ? '#fbbf24' : token.colorPrimary,
                }}
              >
                {themeMode === 'dark' ? <Sun /> : <Moon />}
              </Button>
            </Flex>
          </Flex>
        </div>

        {/* Active Study Language */}
        <div>
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: token.colorTextSecondary,
              marginBottom: 8,
            }}
          >
            Active Study Language
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type='button'
              style={pillButtonStyle(prefs.studyLanguage === 'English')}
              onClick={() => updatePref('studyLanguage', 'English')}
            >
              English
            </button>
            <button
              type='button'
              style={pillButtonStyle(prefs.studyLanguage === 'Chinese')}
              onClick={() => updatePref('studyLanguage', 'Chinese')}
            >
              中文 (Chinese)
            </button>
          </div>
        </div>

        {/* Interface Language */}
        <div>
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: token.colorTextSecondary,
              marginBottom: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <GlobalOutlined />
            <span>Interface Language</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {(
              [
                { label: 'English', value: 'English' },
                { label: '中文', value: 'Chinese' },
                { label: 'Tiếng Việt', value: 'Tiếng Việt' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type='button'
                style={pillButtonStyle(prefs.interfaceLanguage === opt.value)}
                onClick={() => updatePref('interfaceLanguage', opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Target Learning Goal */}
        <div>
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: token.colorTextSecondary,
              marginBottom: 8,
            }}
          >
            Target Learning Goal
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
              gap: 8,
            }}
          >
            {(['Fluency', 'TOEIC', 'IELTS', 'HSK'] as LearningGoal[]).map((goal) => (
              <button
                key={goal}
                type='button'
                style={pillButtonStyle(prefs.learningGoal === goal)}
                onClick={() => updatePref('learningGoal', goal)}
              >
                {goal}
              </button>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 12,
            borderTop: `1px solid ${subtleBorder}`,
          }}
        >
          {isAuth ? (
            <button
              type='button'
              onClick={handleSignOut}
              style={{
                padding: '9px 16px',
                borderRadius: 12,
                border: '1px solid rgba(244, 63, 94, 0.28)',
                background: 'rgba(244, 63, 94, 0.12)',
                color: '#fb7185',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sign Out
            </button>
          ) : (
            <button
              type='button'
              onClick={() => {
                onClose()
                navigate('/login')
              }}
              style={{
                padding: '9px 16px',
                borderRadius: 12,
                border: `1px solid ${subtleBorder}`,
                background: subtleBg,
                color: token.colorText,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sign In / Register
            </button>
          )}

          <button
            type='button'
            onClick={onClose}
            style={{
              padding: '9px 22px',
              borderRadius: 12,
              border: 'none',
              background: '#5b5bf0',
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  )
}
