import { PropsWithChildren, useEffect } from 'react'
import { Col, Layout, Row } from 'antd'
import { Content } from 'antd/es/layout/layout'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from '@/core/hooks/redux'
import { EViewPort } from '@/models/app.model'
import { settingAction } from '@/store/reducers/setting.reducer'
import { AppFooter } from '../footer/Footer'
import { AppHeader } from '../header/Header'
import { LoadingBar } from '../loading/LoadingBar'
import { SideBarMain } from '../sideBar/SideBarMain'
import { RightSidebar } from './RightSidebar'
import styles from './layout.module.scss'

export const AppLayout: React.FC<PropsWithChildren> = (props) => {
  const { isAuth } = useSelector((state) => state.auth)
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const hideRightSidebar =
    location.pathname.startsWith('/developer') ||
    location.pathname === '/dev' ||
    location.pathname === '/statistics' ||
    location.pathname === '/listening' ||
    location.pathname === '/reading' ||
    location.pathname === '/library' ||
    location.pathname === '/profile' ||
    location.pathname === '/test' ||
    location.pathname === '/blog' ||
    location.pathname.startsWith('/setting')

  useEffect(() => {
    const updateViewMode = (width: number) => {
      if (width < 768) {
        dispatch(settingAction.setViewPort(EViewPort.XS))
      } else {
        dispatch(settingAction.setViewPort(EViewPort.MD))
      }
    }

    const handleResize = () => updateViewMode(window.innerWidth)
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
    }
  }, [dispatch])

  useEffect(() => {
    if (!isAuth) navigate('/login')
  }, [isAuth, navigate])

  if (!isAuth) {
    return (
      <>
        {props.children}
        <LoadingBar />
      </>
    )
  }

  return (
    <>
      <Layout className={styles.wrapper}>
        <Layout className={styles.mainShell}>
          {/* <Sider> */}
          <aside className={styles.floatingRail}>
            <SideBarMain />
          </aside>
          {/* </Sider> */}

          <Content className={styles.contentStyle}>
            <AppHeader />

            <div className={styles.main}>
              {hideRightSidebar ? (
                props.children
              ) : (
                <Row gutter={[16, 16]} align='top'>
                  <Col xs={24} lg={16}>
                    {props.children}
                  </Col>
                  <Col xs={24} lg={8}>
                    <RightSidebar />
                  </Col>
                </Row>
              )}
            </div>
          </Content>
        </Layout>
      </Layout>

      <AppFooter />

      <LoadingBar />
    </>
  )
}
