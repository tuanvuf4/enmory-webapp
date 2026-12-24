import { Col, Row, Space, theme } from 'antd'
import { Link } from 'react-router-dom'
import { useSelector } from '@/core/hooks'
import { StudySet } from '@/views/features/studySet/StudySet'
import { Widget } from '@/views/features/widget/Widget'
import appStyle from '@/style/appStyle.module.scss'
import { Checklist, FlashCard } from '@/views/features'

const Home = () => {
  const { token } = theme.useToken()
  const { isAuth } = useSelector((state) => state.auth)

  if (!isAuth) {
    return (
      <Space direction='vertical' size={[token.size, token.size]} className={appStyle.full}>
        <Row justify='center'>
          <Col span={24}>
            <div className='text-center'>
              <p>
                Don&apos;t have an account? <Link to='/register'>Register now!</Link>
              </p>
            </div>
          </Col>
        </Row>

        <Row justify='center'>
          <Col span={24}>
            <div className='text-center'>
              <p>
                Already have an account? <Link to='/login'>Log in</Link>
              </p>
            </div>
          </Col>
        </Row>
      </Space>
    )
  }

  return (
    <Space direction='vertical' size={16} style={{ width: '100%' }}>
      <Widget title='Checklist'>
        <Checklist />
      </Widget>

      <Widget title='Flashcard'>
        <FlashCard />
      </Widget>

      <Widget title='Study Set'>
        <StudySet />
      </Widget>
    </Space>
  )
}

export default Home
