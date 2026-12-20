import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Avatar, Dropdown, MenuProps, Tooltip, theme } from 'antd'
import {
  BarChartOutlined,
  CodeOutlined,
  InfoCircleOutlined,
  LoginOutlined,
  PoweroffOutlined,
  ReadOutlined,
  SettingOutlined,
  UserAddOutlined,
  UserOutlined,
} from '@ant-design/icons'
import {
  BookBookmark,
  Crown,
  Headphones,
  Mic,
  MicAudioLines,
  Moon,
  PlayingCardsFan,
  RefreshCcw,
  Sun,
} from 'lucide-react'
import { useAuthLogout, useDispatch, useSelector } from '@/core/hooks'
import { settingAction } from '@/store/reducers/setting.reducer'
import { useManualSync } from '@/services/localDb'
import { UserProfileModal } from '@/views/features/modals/userProfileModal/UserProfileModal'
import { studySetAction } from '@/store/reducers/studySet.reducer'
import { iotdAction } from '@/store/reducers/iotd.reducer'
import { exampleAction } from '@/store/reducers/example.reducer'
import styles from './MainMenu.module.scss'
import appStyle from '@/style/appStyle.module.scss'
import clsx from 'clsx'

interface NavItem {
  key: string
  path: string
  label: string
  icon: React.ReactNode
}

export const MainMenu: React.FC = () => {
  const { themeMode } = useSelector((state) => state.setting)
  const { isAuth, user } = useSelector((state) => state.auth)
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const { token } = theme.useToken()
  const { isSyncing, syncNow } = useManualSync()
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false)

  const { logout } = useAuthLogout()

  const navItems: NavItem[] = isAuth
    ? [
        // { key: 'home', path: '/', label: 'Study Set', icon: <House /> },
        { key: 'library', path: '/library', label: 'Library', icon: <BookBookmark /> },
        { key: 'flashcard', path: '/flashcard', label: 'Flashcards', icon: <PlayingCardsFan /> },
        { key: 'dictation', path: '/dictation', label: 'Dictation', icon: <MicAudioLines /> },
        { key: 'shadowing', path: '/shadowing', label: 'Shadowing', icon: <Mic /> },
        {
          key: 'listening',
          path: '/listening',
          label: 'Listening',
          icon: <Headphones />,
        },
        // { key: 'reading', path: '/reading', label: 'Reading', icon: <FileTextOutlined /> },
        { key: 'test', path: '/test', label: 'Test Center', icon: <Crown /> },
        // { key: 'blog', path: '/blog', label: 'Blog', icon: <Newspaper /> },
      ]
    : [
        { key: 'login', path: '/login', label: 'Login', icon: <LoginOutlined /> },
        { key: 'register', path: '/register', label: 'Register', icon: <UserAddOutlined /> },
        { key: 'about', path: '/about', label: 'About', icon: <InfoCircleOutlined /> },
      ]

  const isActivePath = (path: string) => {
    if (path === '/') return location.pathname === '/'
    return location.pathname.startsWith(path)
  }

  const handleMenuClick: MenuProps['onClick'] = async (e) => {
    switch (e.key) {
      case 'profile':
        setIsProfileModalOpen(true)
        break

      case 'blog':
        navigate('/blog')
        break

      case 'statistics':
        navigate('/statistics')
        break

      case 'setting':
        navigate('/setting')
        break

      case 'developer':
        navigate('/developer')
        break

      case 'logout':
        await logout()
        dispatch(studySetAction.resetStudySet())
        dispatch(iotdAction.resetIotd())
        dispatch(exampleAction.reset())
        break

      default:
        break
    }
  }

  const menu: MenuProps['items'] = [
    { key: 'profile', label: 'Profile', icon: <UserOutlined /> },
    { key: 'blog', label: 'Blog', icon: <ReadOutlined /> },
    { key: 'statistics', label: 'Statistics', icon: <BarChartOutlined /> },
    { key: 'setting', label: 'Setting', icon: <SettingOutlined /> },
    ...(import.meta.env.DEV || user?.configuration?.role === 'admin'
      ? [{ key: 'developer', label: 'Developer', icon: <CodeOutlined /> }]
      : []),
    { key: 'logout', label: 'Log Out', icon: <PoweroffOutlined /> },
  ]

  const avatarChar = user?.displayName
    ? user.displayName.charAt(0).toUpperCase()
    : user?.email
      ? user.email.charAt(0).toUpperCase()
      : 'E'

  return (
    <aside className={clsx(styles.mainMenu, appStyle.glass)}>
      <div className='w-full h-full flex flex-row lg:flex-col items-center justify-between gap-2'>
        {/* Brand Badge */}
        <Tooltip title='Enmory Master Class' placement='right'>
          <Link
            to={'/'}
            className='flex items-center justify-center shrink-0 no-underline'
            style={{
              width: 42,
              height: 42,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
              boxShadow: '0 4px 16px rgba(99, 102, 241, 0.45)',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: 20,
              letterSpacing: '-0.5px',
            }}
          >
            E
          </Link>
        </Tooltip>

        {/* Navigation Icons: vertical rail on desktop, single row on tablet, compact grid on mobile */}
        <div className='flex-1 min-w-0 flex lg:flex-col items-center lg:justify-start gap-1.5 lg:gap-4 lg:overflow-y-auto lg:py-2'>
          {navItems.map((item) => {
            const active = isActivePath(item.path)
            return (
              <Tooltip key={item.key} title={item.label} placement='right'>
                <button
                  type='button'
                  aria-label={item.label}
                  onClick={() => navigate(item.path)}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 17,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    border: active ? '1px solid rgba(99, 102, 241, 0.45)' : '1px solid transparent',
                    background: active ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                    color: active ? token.colorPrimary : token.colorTextSecondary,
                  }}
                >
                  {item.icon}
                </button>
              </Tooltip>
            )
          })}
        </div>

        {/* Bottom / Right Utilities */}
        <div className='flex flex-row lg:flex-col items-center gap-4 shrink-0'>
          {isAuth && (
            <Tooltip title='Sync data' placement='right'>
              <button
                type='button'
                aria-label='Sync data'
                className='hidden md:flex'
                onClick={() => syncNow()}
                disabled={isSyncing}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                  cursor: 'pointer',
                  border: '1px solid transparent',
                  background: 'transparent',
                  color: token.colorTextSecondary,
                }}
              >
                <RefreshCcw className={` ${isSyncing ? 'animate-spin' : ''}`} />
              </button>
            </Tooltip>
          )}

          <Tooltip
            title={themeMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            placement='right'
          >
            <button
              type='button'
              aria-label='Toggle Theme'
              className='hidden md:flex'
              onClick={() => dispatch(settingAction.toggleTheme())}
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 16,
                cursor: 'pointer',
                border: '1px solid transparent',
                background: 'transparent',
                color: themeMode === 'dark' ? '#fbbf24' : token.colorPrimary,
              }}
            >
              {themeMode === 'dark' ? <Sun /> : <Moon />}
            </button>
          </Tooltip>

          <Dropdown
            trigger={['click']}
            menu={{ items: menu, onClick: handleMenuClick }}
            placement='topRight'
          >
            <button
              type='button'
              aria-label='User Profile'
              style={{
                padding: 0,
                border: '2px solid rgba(99, 102, 241, 0.45)',
                borderRadius: '9999px',
                background: 'transparent',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Avatar
                size={34}
                src={user?.photoURL || undefined}
                icon={!user?.photoURL ? <UserOutlined /> : undefined}
                style={{
                  backgroundColor: '#4f46e5',
                  color: '#ffffff',
                  fontWeight: 700,
                }}
              >
                {avatarChar}
              </Avatar>
            </button>
          </Dropdown>
        </div>

        <UserProfileModal open={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} />
      </div>
    </aside>
  )
}
