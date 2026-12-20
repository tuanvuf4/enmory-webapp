import { Card, Col, Flex, Row, Space, theme } from 'antd'
import appStyle from '@/style/appStyle.module.scss'
import { useSelector } from '@/core/hooks/redux'
import clsx from 'clsx'

import { SyncDataCard } from './SyncDataCard'
import Statistic from '../statistic/Statistic'
import { ProfileOutlined } from '@ant-design/icons'
import { PageTitle } from '@/views/components/pageTitle/PageTitle'

const Profile = () => {
  const { token } = theme.useToken()

  const { user } = useSelector((state) => state.auth)

  return (
    <>
      <PageTitle content='Profile' />

      <div className={clsx(appStyle.bodyContent)}>
        <Row gutter={[token.size * 1.5, token.size * 1.5]} style={{ marginTop: token.size * 1.5 }}>
          <Col xs={24} md={8}>
            <Card
              style={{ height: '100%' }}
              title={
                <Space align='center' size={8}>
                  <ProfileOutlined style={{ color: token.colorPrimary, fontSize: 18 }} />
                  <span>User Information</span>
                </Space>
              }
            >
              <Space direction={'vertical'} size={token.size}>
                <Flex justify={'flex-start'} align={'center'} className={`w-full`} gap={token.size}>
                  <div>
                    <img src={user?.photoURL} style={{ maxWidth: '200px' }} alt='' />
                  </div>

                  <div>
                    <h2
                      style={{
                        fontSize: token.fontSizeHeading2,
                        margin: 0,
                      }}
                    >
                      Hello, {user?.firstName + ' ' + user?.lastName}
                    </h2>

                    <h4
                      style={{
                        fontSize: token.fontSizeHeading4,
                        margin: 0,
                      }}
                    >
                      {user?.email}
                    </h4>
                  </div>
                </Flex>
              </Space>
            </Card>
          </Col>

          <Col xs={24} md={16}>
            <SyncDataCard />
          </Col>
        </Row>

        <Statistic />
      </div>
    </>
  )
}

export default Profile
