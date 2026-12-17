import { CSSProperties } from 'react'
import {
  BarChartOutlined,
  CodeOutlined,
  DownOutlined,
  PlusOutlined,
  PoweroffOutlined,
  SettingOutlined,
  SyncOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Avatar, Button, Dropdown, MenuProps, Space, theme } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from '@/core/hooks'
import { useAuthLogout } from '@/core/hooks/useAuthLogout'
import { useItemModal, useMediaUploadModal } from '@/helpers/hooks'
import { useBlogModal } from '@/helpers/hooks/useBlogModal'
import { useManualSync } from '@/services/localDb'
import { exampleAction } from '@/store/reducers/example.reducer'
import { iotdAction } from '@/store/reducers/iotd.reducer'
import { studySetAction } from '@/store/reducers/studySet.reducer'
import { Toolbar } from '../toolbar'
import { addNewType } from './Menu'

interface IAppHeader {
  styles?: CSSProperties
}

export const AppHeader = ({ styles: customStyles }: IAppHeader) => {
  const { token } = theme.useToken()
  const { isAuth, user } = useSelector((state) => state.auth)
  const { themeMode } = useSelector((state) => state.setting)

  const dispatch = useDispatch()
  const { logout } = useAuthLogout()
  const navigate = useNavigate()

  const { openItemModal } = useItemModal()
  const { openBlogModal } = useBlogModal()
  const { openMediaUploadModal } = useMediaUploadModal()
  const { isSyncing, syncNow } = useManualSync()

  const handleMenuClick: MenuProps['onClick'] = async (e) => {
    switch (e.key) {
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
    { key: 'statistics', label: 'Statistics', icon: <BarChartOutlined /> },
    { key: 'setting', label: 'Setting', icon: <SettingOutlined /> },
    ...(import.meta.env.DEV || user?.configuration?.role === 'admin'
      ? [{ key: 'developer', label: 'Developer', icon: <CodeOutlined /> }]
      : []),
    { key: 'logout', label: 'Log Out', icon: <PoweroffOutlined /> },
  ]

  const handleAddMenuClick: MenuProps['onClick'] = (e) => {
    if (e.key === 'ADD_ITEM') openItemModal('add')
    if (e.key === 'ADD_POST' || e.key === 'ADD_BLOG') openBlogModal('add')
    if (e.key === 'ADD_MEDIA') openMediaUploadModal('add')
  }

  const isDark = themeMode === 'dark'

  return (
    <header
      style={{
        padding: '16px 16px 0',
        maxWidth: 1480,
        width: '100%',
        margin: '0 auto',
        ...customStyles,
      }}
    >
      <div
        style={{
          borderRadius: 24,
          padding: '12px 16px',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          background: isDark ? 'rgba(18, 21, 48, 0.72)' : 'rgba(255, 255, 255, 0.78)',
          border: isDark
            ? '1px solid rgba(255, 255, 255, 0.1)'
            : '1px solid rgba(99, 102, 241, 0.14)',
          boxShadow: isDark
            ? '0 10px 32px rgba(0, 0, 0, 0.3)'
            : '0 8px 28px rgba(79, 70, 229, 0.08)',
        }}
      >
        {isAuth ? (
          <div className='flex flex-col md:flex-row md:items-center md:justify-between gap-3'>
            <div className='flex-1 min-w-0'>
              <Toolbar pagination={undefined} />
            </div>

            <div className='flex flex-wrap items-center justify-end gap-2 shrink-0'>
              <Button
                shape='round'
                icon={<SyncOutlined spin={isSyncing} />}
                loading={isSyncing}
                onClick={() => syncNow()}
              >
                Sync
              </Button>

              <Dropdown
                trigger={['click']}
                menu={{ items: addNewType, onClick: handleAddMenuClick }}
                placement='bottomRight'
              >
                <Button type='primary' shape='round' icon={<PlusOutlined />}>
                  Add
                </Button>
              </Dropdown>

              <Dropdown
                trigger={['click']}
                menu={{ items: menu, onClick: handleMenuClick }}
                placement='bottomRight'
              >
                <Button
                  shape='round'
                  style={{
                    paddingInline: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    borderColor: token.colorBorder,
                  }}
                >
                  <Space size={6}>
                    <Avatar
                      size={24}
                      src={user?.photoURL || undefined}
                      icon={!user?.photoURL ? <UserOutlined /> : undefined}
                      style={{ backgroundColor: '#4f46e5', color: '#fff' }}
                    />
                    <span
                      style={{
                        maxWidth: 110,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontWeight: 600,
                      }}
                    >
                      {user?.displayName || 'Account'}
                    </span>
                    <DownOutlined style={{ fontSize: 11, opacity: 0.7 }} />
                  </Space>
                </Button>
              </Dropdown>
            </div>
          </div>
        ) : (
          <div className='flex items-center justify-between gap-3 flex-wrap'>
            <div
              style={{
                fontWeight: 800,
                fontSize: 16,
                letterSpacing: '0.02em',
                color: token.colorTextHeading,
              }}
            >
              ENMORY MASTER CLASS
            </div>

            <Space size={8}>
              <Button type='primary' shape='round' onClick={() => navigate('/login')}>
                Login
              </Button>
              <Button shape='round' onClick={() => navigate('/register')}>
                Register
              </Button>
            </Space>
          </div>
        )}
      </div>
    </header>
  )
}
