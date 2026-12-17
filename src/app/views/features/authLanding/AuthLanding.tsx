import React, { useEffect, useState } from 'react'
import {
  ArrowRightOutlined,
  AudioOutlined,
  BookOutlined,
  GlobalOutlined,
  LockOutlined,
  MoonOutlined,
  ReadOutlined,
  SunOutlined,
  TrophyOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Button, Input, Space, theme } from 'antd'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { useDispatch, useFirebaseAuth, useSelector } from '@/core/hooks'
import { ILogin } from '@/models/user.model'
import { settingAction } from '@/store/reducers/setting.reducer'

interface AuthLandingProps {
  initialTab?: 'signin' | 'register'
}

type UiLang = 'EN' | '中文' | 'VI'
type LearningGoal = 'General Fluency' | 'TOEIC' | 'IELTS' | 'HSK'

const GoogleGIcon = () => (
  <svg width='18' height='18' viewBox='0 0 24 24' aria-hidden='true'>
    <path
      fill='#4285F4'
      d='M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z'
    />
    <path
      fill='#34A853'
      d='M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z'
    />
    <path
      fill='#FBBC05'
      d='M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z'
    />
    <path
      fill='#EA4335'
      d='M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z'
    />
  </svg>
)

export const AuthLanding: React.FC<AuthLandingProps> = ({ initialTab = 'signin' }) => {
  const { token } = theme.useToken()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { themeMode } = useSelector((state) => state.setting)
  const isDark = themeMode === 'dark'

  const [activeTab, setActiveTab] = useState<'signin' | 'register'>(initialTab)
  const [uiLang, setUiLang] = useState<UiLang>('EN')
  const [displayName, setDisplayName] = useState('')
  const [learningGoal, setLearningGoal] = useState<LearningGoal>('General Fluency')
  const [showEmailForm, setShowEmailForm] = useState(false)

  const { loginWithEmail, loginWithGoogle, isLoading, authError, errorMsg } = useFirebaseAuth({})

  const { control, handleSubmit } = useForm<ILogin>({
    defaultValues: { email: '', password: '' },
  })

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  const handleTabSwitch = (tab: 'signin' | 'register') => {
    setActiveTab(tab)
    navigate(tab === 'signin' ? '/login' : '/register', { replace: true })
  }

  const handleGoogleAuth = async () => {
    try {
      const prefs = {
        studyLanguage: 'English',
        interfaceLanguage:
          uiLang === 'VI' ? 'Tiếng Việt' : uiLang === '中文' ? 'Chinese' : 'English',
        learningGoal,
        voice: 'Puck',
        displayName: displayName.trim() || undefined,
      }
      window.localStorage.setItem('enmory_user_prefs_default', JSON.stringify(prefs))
    } catch {}
    await loginWithGoogle()
  }

  const onEmailSubmit = async (data: ILogin) => {
    await loginWithEmail(data)
  }

  const cardBg = isDark ? 'rgba(18, 21, 48, 0.72)' : 'rgba(255, 255, 255, 0.84)'
  const innerCardBg = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.03)'
  const borderCol = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(99, 102, 241, 0.15)'

  const features = [
    {
      icon: <BookOutlined style={{ color: '#818cf8', fontSize: 18 }} />,
      title: 'Smart Dictionary',
      desc: 'English idioms, Chinese Hanzi/Pinyin, and neural pronunciation.',
    },
    {
      icon: <ReadOutlined style={{ color: '#f472b6', fontSize: 18 }} />,
      title: '3D Flashcards',
      desc: 'Bilingual spaced review decks synced with your saved words.',
    },
    {
      icon: <AudioOutlined style={{ color: '#34d399', fontSize: 18 }} />,
      title: 'Shadowing & Dictation',
      desc: 'Practice English & Mandarin speaking rhythm and listening accuracy.',
    },
    {
      icon: <TrophyOutlined style={{ color: '#fbbf24', fontSize: 18 }} />,
      title: 'TOEIC · IELTS · HSK',
      desc: 'Timed practice exams with instant scoring and rubric review.',
    },
  ]

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '16px 20px 24px',
        maxWidth: 1120,
        margin: '0 auto',
        width: '100%',
      }}
    >
      {/* Top Header Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '8px 0 20px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
              boxShadow: '0 4px 16px rgba(99, 102, 241, 0.45)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 18,
            }}
          >
            E
          </div>
          <span
            style={{
              fontSize: 20,
              fontWeight: 800,
              color: token.colorTextHeading,
              letterSpacing: '-0.3px',
            }}
          >
            Enmory
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 6px',
              borderRadius: 9999,
              background: cardBg,
              border: `1px solid ${borderCol}`,
              backdropFilter: 'blur(16px)',
            }}
          >
            <GlobalOutlined
              style={{ fontSize: 13, color: token.colorTextSecondary, marginInline: 6 }}
            />
            {(['EN', '中文', 'VI'] as UiLang[]).map((lang) => {
              const active = uiLang === lang
              return (
                <button
                  key={lang}
                  type='button'
                  onClick={() => setUiLang(lang)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 9999,
                    border: 'none',
                    fontSize: 12,
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                    background: active ? '#5b5bf0' : 'transparent',
                    color: active ? '#ffffff' : token.colorTextSecondary,
                    transition: 'all 0.15s ease',
                  }}
                >
                  {lang}
                </button>
              )
            })}
          </div>

          <button
            type='button'
            aria-label='Toggle Theme'
            onClick={() => dispatch(settingAction.toggleTheme())}
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              border: `1px solid ${borderCol}`,
              background: cardBg,
              backdropFilter: 'blur(16px)',
              color: isDark ? '#fbbf24' : token.colorPrimary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: 16,
            }}
          >
            {isDark ? <SunOutlined /> : <MoonOutlined />}
          </button>
        </div>
      </header>

      {/* Main 2-Column Equal-Height Card Split */}
      <main
        className='grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch my-auto'
        style={{ width: '100%' }}
      >
        {/* Left Column — Marketing / Feature Showcase Card */}
        <section
          className='lg:col-span-7 flex flex-col justify-between'
          style={{
            borderRadius: 24,
            padding: '32px 28px',
            background: cardBg,
            border: `1px solid ${borderCol}`,
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            boxShadow: isDark
              ? '0 20px 60px rgba(0, 0, 0, 0.35)'
              : '0 12px 36px rgba(79, 70, 229, 0.08)',
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: isDark ? '#a5b4fc' : '#4f46e5',
                marginBottom: 12,
                letterSpacing: '0.02em',
              }}
            >
              Bilingual Language Studio · English &amp; Chinese
            </div>

            <h1
              style={{
                fontSize: 'clamp(24px, 3vw, 34px)',
                fontWeight: 800,
                lineHeight: 1.2,
                color: token.colorTextHeading,
                margin: '0 0 14px',
                letterSpacing: '-0.5px',
              }}
            >
              Master English, Mandarin Chinese, speaking, and global exams in one place.
            </h1>

            <p
              style={{
                fontSize: 14.5,
                lineHeight: 1.6,
                color: token.colorTextSecondary,
                margin: '0 0 24px',
              }}
            >
              Sign in with Google to save your bookmarks, track XP streaks, and keep your TOEIC,
              IELTS, and HSK score reports synced across devices.
            </p>
          </div>

          <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
            {features.map((feat) => (
              <div
                key={feat.title}
                style={{
                  borderRadius: 16,
                  padding: 16,
                  background: innerCardBg,
                  border: `1px solid ${borderCol}`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 6,
                    fontWeight: 700,
                    fontSize: 14,
                    color: token.colorTextHeading,
                  }}
                >
                  {feat.icon}
                  <span>{feat.title}</span>
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.5, color: token.colorTextSecondary }}>
                  {feat.desc}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Column — Auth Card */}
        <section
          className='lg:col-span-5 flex flex-col justify-between'
          style={{
            borderRadius: 24,
            padding: '28px 26px',
            background: cardBg,
            border: `1px solid ${borderCol}`,
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            boxShadow: isDark
              ? '0 20px 60px rgba(0, 0, 0, 0.35)'
              : '0 12px 36px rgba(79, 70, 229, 0.08)',
          }}
        >
          <div>
            {/* Segmented Tab Switcher */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                padding: 4,
                borderRadius: 14,
                background: innerCardBg,
                border: `1px solid ${borderCol}`,
                marginBottom: 24,
              }}
            >
              <button
                type='button'
                onClick={() => handleTabSwitch('signin')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: 'none',
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  background: activeTab === 'signin' ? '#5b5bf0' : 'transparent',
                  color: activeTab === 'signin' ? '#ffffff' : token.colorTextSecondary,
                }}
              >
                Sign In
              </button>
              <button
                type='button'
                onClick={() => handleTabSwitch('register')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: 'none',
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  background: activeTab === 'register' ? '#5b5bf0' : 'transparent',
                  color: activeTab === 'register' ? '#ffffff' : token.colorTextSecondary,
                }}
              >
                Register
              </button>
            </div>

            {activeTab === 'signin' ? (
              <div>
                <h2
                  style={{
                    fontSize: 22,
                    fontWeight: 800,
                    margin: '0 0 8px',
                    color: token.colorTextHeading,
                  }}
                >
                  Sign in to your workspace
                </h2>
                <p
                  style={{
                    fontSize: 13.5,
                    lineHeight: 1.55,
                    color: token.colorTextSecondary,
                    margin: '0 0 20px',
                  }}
                >
                  Use your Google account to restore your learning progress, saved vocabulary, and
                  exam history.
                </p>

                <button
                  type='button'
                  onClick={handleGoogleAuth}
                  disabled={isLoading}
                  style={{
                    width: '100%',
                    height: 46,
                    borderRadius: 12,
                    border: isDark ? 'none' : '1px solid rgba(15, 23, 42, 0.14)',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: 14,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.12)',
                  }}
                >
                  <GoogleGIcon />
                  <span>{isLoading ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>

                <div style={{ marginTop: 14, textAlign: 'center' }}>
                  <button
                    type='button'
                    onClick={() => setShowEmailForm((prev) => !prev)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      fontSize: 12.5,
                      color: token.colorLink,
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    {showEmailForm ? 'Hide email sign in' : 'Or sign in with Email'}
                  </button>
                </div>

                {showEmailForm && (
                  <form onSubmit={handleSubmit(onEmailSubmit)} style={{ marginTop: 12 }}>
                    <Space direction='vertical' size={10} style={{ width: '100%' }}>
                      <Controller
                        control={control}
                        name='email'
                        render={({ field: { onChange, value } }) => (
                          <Input
                            prefix={<UserOutlined />}
                            value={value}
                            onChange={onChange}
                            placeholder='Username or Email'
                          />
                        )}
                      />
                      <Controller
                        control={control}
                        name='password'
                        render={({ field: { onChange, value } }) => (
                          <Input.Password
                            prefix={<LockOutlined />}
                            value={value}
                            onChange={onChange}
                            placeholder='Password'
                          />
                        )}
                      />
                      {(errorMsg || authError) && (
                        <div style={{ color: token.colorError, fontSize: 12.5 }}>
                          {errorMsg || authError}
                        </div>
                      )}
                      <Button type='primary' htmlType='submit' loading={isLoading} block>
                        Sign In
                      </Button>
                    </Space>
                  </form>
                )}
              </div>
            ) : (
              <div>
                <h2
                  style={{
                    fontSize: 22,
                    fontWeight: 800,
                    margin: '0 0 8px',
                    color: token.colorTextHeading,
                  }}
                >
                  Create your Enmory account
                </h2>
                <p
                  style={{
                    fontSize: 13.5,
                    lineHeight: 1.55,
                    color: token.colorTextSecondary,
                    margin: '0 0 18px',
                  }}
                >
                  Personalize your study goal and register instantly in one step with your Google
                  account.
                </p>

                <div style={{ marginBottom: 14 }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: token.colorTextSecondary,
                      marginBottom: 6,
                    }}
                  >
                    Display Name (optional)
                  </label>
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder='Uses your Google name if left blank'
                  />
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: token.colorTextSecondary,
                      marginBottom: 6,
                    }}
                  >
                    Target Learning Goal
                  </label>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))',
                      gap: 6,
                    }}
                  >
                    {(['General Fluency', 'TOEIC', 'IELTS', 'HSK'] as LearningGoal[]).map(
                      (goal) => {
                        const selected = learningGoal === goal
                        return (
                          <button
                            key={goal}
                            type='button'
                            onClick={() => setLearningGoal(goal)}
                            style={{
                              padding: '8px 6px',
                              borderRadius: 10,
                              fontSize: 12,
                              fontWeight: selected ? 700 : 500,
                              cursor: 'pointer',
                              border: selected ? '1px solid #6366f1' : `1px solid ${borderCol}`,
                              background: selected ? 'rgba(99, 102, 241, 0.2)' : innerCardBg,
                              color: selected ? '#ffffff' : token.colorText,
                            }}
                          >
                            {goal}
                          </button>
                        )
                      },
                    )}
                  </div>
                </div>

                <button
                  type='button'
                  onClick={handleGoogleAuth}
                  disabled={isLoading}
                  style={{
                    width: '100%',
                    height: 46,
                    borderRadius: 12,
                    border: isDark ? 'none' : '1px solid rgba(15, 23, 42, 0.14)',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: 14,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.12)',
                  }}
                >
                  <GoogleGIcon />
                  <span>{isLoading ? 'Registering...' : 'Register with Google'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Card Footer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingTop: 16,
              marginTop: 20,
              borderTop: `1px solid ${borderCol}`,
              fontSize: 12.5,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ color: token.colorTextSecondary }}>Just exploring on this device?</span>
            <button
              type='button'
              onClick={handleGoogleAuth}
              style={{
                background: 'transparent',
                border: 'none',
                color: isDark ? '#818cf8' : '#4f46e5',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: 0,
              }}
            >
              <span>Continue as Guest</span>
              <ArrowRightOutlined style={{ fontSize: 11 }} />
            </button>
          </div>
        </section>
      </main>

      {/* Bottom Footer */}
      <footer
        style={{
          textAlign: 'center',
          paddingTop: 24,
          fontSize: 12,
          color: token.colorTextSecondary,
        }}
      >
        © 2026 Enmory · Secure Google Authentication
      </footer>
    </div>
  )
}
