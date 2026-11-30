import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Card, Empty, Spin } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import appStyle from '@/style/appStyle.module.scss'
import { useSelector } from '@/core/hooks'
import { firebaseAuthService } from '@/services/firebase/authService'
import {
  IReadingAiEvaluation,
  IReadingAttempt,
  IReadingTest,
} from '@/services/gemini/geminiReading.service'
import {
  getReadingAttemptById,
  getReadingTestById,
  loadReadingAttemptsLocal,
  saveReadingAttemptLocalAndSync,
} from '../reading/readingData'
import { ReadingResult as ReadingResultView } from '../reading/ReadingResult'

interface ReadingResultPageProps {
  testId?: string
  attemptId?: string
}

export const ReadingResultPage = ({ testId, attemptId }: ReadingResultPageProps) => {
  const [searchParams] = useSearchParams()
  const resolvedTestId = testId || searchParams.get('id') || ''
  const resolvedAttemptId = attemptId || searchParams.get('attemptId') || ''
  const navigate = useNavigate()
  const { user } = useSelector((state) => state.auth)
  const uid = user?.uid || firebaseAuthService.getCurrentUser()?.uid || ''

  const [test, setTest] = useState<IReadingTest | null>(null)
  const [attempt, setAttempt] = useState<IReadingAttempt | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!resolvedTestId) {
        setLoading(false)
        return
      }
      setLoading(true)
      const foundTest = await getReadingTestById(resolvedTestId)
      let foundAttempt: IReadingAttempt | null = null

      if (resolvedAttemptId) {
        foundAttempt = await getReadingAttemptById(resolvedAttemptId)
      } else {
        const allAttempts = await loadReadingAttemptsLocal(uid)
        foundAttempt = allAttempts.find((a) => a.testId === resolvedTestId) || null
      }

      if (active) {
        setTest(foundTest)
        setAttempt(foundAttempt)
        setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [resolvedTestId, resolvedAttemptId, uid])

  const handleEvaluationLoaded = async (
    targetAttemptId: string,
    evaluation: IReadingAiEvaluation,
  ) => {
    if (!attempt || attempt.id !== targetAttemptId) return
    const updated: IReadingAttempt = { ...attempt, aiEvaluation: evaluation }
    setAttempt(updated)
    await saveReadingAttemptLocalAndSync(updated, uid)
  }

  if (loading) {
    return (
      <div className={appStyle.container} style={{ textAlign: 'center', padding: 64 }}>
        <Spin size='large' tip='Đang tải kết quả bài đọc...' />
      </div>
    )
  }

  if (!test || !attempt) {
    return (
      <div className={appStyle.container}>
        <Card>
          <Empty description='Không tìm thấy kết quả bài làm này'>
            <Button
              type='primary'
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate('/reading')}
            >
              Quay lại danh sách bài đọc
            </Button>
          </Empty>
        </Card>
      </div>
    )
  }

  return (
    <div className={appStyle.container}>
      <ReadingResultView
        test={test}
        attempt={attempt}
        onRetry={() => navigate(`/reading?id=${test.id}`)}
        onBackToList={() => navigate('/reading')}
        onEvaluationLoaded={handleEvaluationLoaded}
      />
    </div>
  )
}

export default ReadingResultPage
