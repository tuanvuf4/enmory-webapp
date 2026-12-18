import { CSSProperties } from 'react'
import { Button, Space, theme } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useSelector } from '@/core/hooks'
import { Toolbar } from '../toolbar'

interface IAppHeader {
  styles?: CSSProperties
}

export const AppHeader = ({ styles }: IAppHeader) => {
  const { token } = theme.useToken()
  const { isAuth } = useSelector((state) => state.auth)
  const { themeMode } = useSelector((state) => state.setting)

  const navigate = useNavigate()

  const isDark = themeMode === 'dark'

  return (
    <header
      style={{
        padding: '8px 16px 0',
        maxWidth: 1480,
        width: '100%',
        margin: '0 auto',
        ...styles,
      }}
    >
      <div
        style={{
          borderRadius: 8,
          padding: '8px',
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
          <div className='flex flex-col md:flex-row md:items-center md:justify-between gap-2'>
            <Toolbar pagination={undefined} />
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
