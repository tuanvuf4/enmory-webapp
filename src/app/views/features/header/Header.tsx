import { CSSProperties } from 'react'
import { Button, Space, theme } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useSelector } from '@/core/hooks'
import { Toolbar } from '../toolbar'
import appStyle from '@/style/appStyle.module.scss'
import clsx from 'clsx'

interface IAppHeader {
  styles?: CSSProperties
}

export const AppHeader = ({ styles }: IAppHeader) => {
  const { token } = theme.useToken()
  const { isAuth } = useSelector((state) => state.auth)

  const navigate = useNavigate()

  return (
    <header
      className={clsx(appStyle.container)}
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 999,
        paddingTop: '12px',
        paddingBottom: '12px',
        ...styles,
      }}
    >
      <div
        className={appStyle.box}
        style={{
          borderRadius: 40,
          padding: '12px 16px',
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
