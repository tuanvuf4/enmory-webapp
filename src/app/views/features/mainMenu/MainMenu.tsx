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
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCcw,
  Sun,
} from 'lucide-react'
import { useAuthLogout, useDispatch, useSelector } from '@/core/hooks'
import { EViewPort } from '@/models/app.model'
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
  const { themeMode, isSidebarOpened, viewPort } = useSelector((state) => state.setting)
  const { isAuth, user } = useSelector((state) => state.auth)
  const isExpanded = isSidebarOpened && viewPort !== EViewPort.XS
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
        // { key: 'flashcard', path: '/flashcard', label: 'Flashcards', icon: <PlayingCardsFan /> },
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
    { key: 'statistics', label: 'Statistics', icon: <BarChartOutlined /> },
    { key: 'blog', label: 'Blog', icon: <ReadOutlined /> },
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
    <aside className={clsx(styles.mainMenu, appStyle.glass, isExpanded && styles.expanded)}>
      <div
        className={clsx(
          'w-full h-full flex flex-row lg:flex-col justify-between gap-2',
          isExpanded ? 'items-center lg:items-stretch' : 'items-center',
        )}
      >
        {/* Brand Badge + Collapse/Expand Toggle (tablet & desktop only) */}
        <div className={clsx('flex items-center shrink-0 gap-2 lg:flex-col')}>
          <Tooltip title={isExpanded ? undefined : 'Enmory Master Class'} placement='right'>
            <Link to={'/'} className='flex flex-col items-center gap-1 shrink-0 no-underline'>
              <div
                className='flex items-center justify-center shrink-0'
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
              </div>
              {isExpanded && (
                <span
                  className='hidden md:inline font-bold tracking-tight whitespace-nowrap'
                  style={{ fontSize: 12, color: token.colorTextHeading }}
                >
                  Enmory
                </span>
              )}
            </Link>
          </Tooltip>

          <Tooltip title={isSidebarOpened ? 'Collapse menu' : 'Expand menu'} placement='right'>
            <button
              type='button'
              aria-label={isSidebarOpened ? 'Collapse menu' : 'Expand menu'}
              className='hidden md:flex items-center justify-center shrink-0'
              onClick={() => dispatch(settingAction.toggleSidebar())}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                fontSize: 16,
                cursor: 'pointer',
                border: '1px solid transparent',
                background: 'transparent',
                color: token.colorTextSecondary,
                transition: 'all 0.2s ease',
              }}
            >
              {isSidebarOpened ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </button>
          </Tooltip>
        </div>

        {/* Navigation Icons: vertical rail on desktop, single row on tablet, compact grid on mobile */}
        <div
          className={clsx(
            'flex-1 min-w-0 flex flex-wrap md:flex-nowrap lg:flex-col justify-center lg:justify-start gap-2 lg:gap-2.5 lg:overflow-y-auto lg:py-2',
            isExpanded ? 'items-center lg:items-stretch' : 'items-center',
          )}
        >
          {navItems.map((item) => {
            const active = isActivePath(item.path)
            return (
              <Tooltip key={item.key} title={isExpanded ? undefined : item.label} placement='right'>
                <button
                  type='button'
                  aria-label={item.label}
                  onClick={() => navigate(item.path)}
                  className={clsx(
                    'flex items-center justify-center shrink-0',
                    isExpanded ? 'md:flex-col md:gap-1 md:px-2.5 md:py-1.5 lg:w-full' : '',
                  )}
                  style={{
                    minWidth: 40,
                    minHeight: 40,
                    borderRadius: 12,
                    fontSize: 17,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    border: active ? '1px solid rgba(99, 102, 241, 0.45)' : '1px solid transparent',
                    background: active ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                    color: active ? token.colorPrimary : token.colorTextSecondary,
                  }}
                >
                  <span className='flex items-center justify-center shrink-0'>{item.icon}</span>
                  {isExpanded && (
                    <span
                      className='hidden md:inline text-[11px] leading-tight font-bold text-center whitespace-nowrap'
                      style={{
                        color: active ? token.colorTextHeading : token.colorText,
                      }}
                    >
                      {item.label}
                    </span>
                  )}
                </button>
              </Tooltip>
            )
          })}
        </div>

        {/* Bottom / Right Utilities */}
        <div className={clsx('flex flex-row lg:flex-col gap-3 shrink-0', 'items-center')}>
          {isAuth && (
            <Tooltip title={isExpanded ? undefined : 'Sync data'} placement='right'>
              <button
                type='button'
                aria-label='Sync data'
                className={clsx(
                  'hidden md:flex items-center',
                  isExpanded
                    ? 'lg:px-3 lg:gap-2.5 lg:justify-start justify-center'
                    : 'justify-center',
                )}
                onClick={() => syncNow()}
                disabled={isSyncing}
                style={{
                  minWidth: 38,
                  height: 38,
                  borderRadius: 12,
                  fontSize: 16,
                  cursor: 'pointer',
                  border: '1px solid transparent',
                  background: 'transparent',
                  color: token.colorTextSecondary,
                }}
              >
                <RefreshCcw className={isSyncing ? 'animate-spin' : ''} size={18} />
              </button>
            </Tooltip>
          )}

          <Tooltip
            title={
              isExpanded
                ? undefined
                : themeMode === 'dark'
                  ? 'Switch to Light Mode'
                  : 'Switch to Dark Mode'
            }
            placement='right'
          >
            <button
              type='button'
              aria-label='Toggle Theme'
              className={clsx(
                'hidden md:flex items-center',
                isExpanded
                  ? 'lg:px-3 lg:gap-2.5 lg:justify-start justify-center'
                  : 'justify-center',
              )}
              onClick={() => dispatch(settingAction.toggleTheme())}
              style={{
                minWidth: 38,
                height: 38,
                borderRadius: 12,
                fontSize: 16,
                cursor: 'pointer',
                border: '1px solid transparent',
                background: 'transparent',
                color: themeMode === 'dark' ? '#fbbf24' : token.colorPrimary,
              }}
            >
              {themeMode === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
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
              className={clsx(
                'flex items-center',
                isExpanded
                  ? 'lg:px-2 lg:py-1 lg:gap-2.5 lg:justify-start justify-center'
                  : 'justify-center',
              )}
              style={{
                padding: 0,
                border: isExpanded ? 'none' : '2px solid rgba(99, 102, 241, 0.45)',
                borderRadius: isExpanded ? 12 : '9999px',
                background: 'transparent',
                cursor: 'pointer',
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
                  flexShrink: 0,
                  border: isExpanded ? '2px solid rgba(99, 102, 241, 0.45)' : undefined,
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
