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

  const navigate = useNavigate()

  return (
    <header
      style={{
        maxWidth: 1480,
        width: '100%',
        margin: '0 auto',
        position: 'sticky',
        top: 0,
        zIndex: 999,
        ...styles,
      }}
    >
      <div
        style={{
          borderRadius: 8,
          padding: '12px 16px',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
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
