import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { App, Button, Card, Empty, Spin } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import appStyle from '@/style/appStyle.module.scss'
import { useSelector } from '@/core/hooks'
import { firebaseAuthService } from '@/services/firebase/authService'
import {
  IReadingAttempt,
  IReadingTest,
  isAnswerCorrect,
} from '@/services/gemini/geminiReading.service'
import { getReadingTestById, saveReadingAttemptLocalAndSync } from '../reading/readingData'
import { ReadingPractice } from '../reading/ReadingPractice'

interface ReadingDetailProps {
  testId?: string
}

export const ReadingDetail = ({ testId }: ReadingDetailProps) => {
  const [searchParams] = useSearchParams()
  const resolvedId = testId || searchParams.get('id') || ''
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { user } = useSelector((state) => state.auth)
  const uid = user?.uid || firebaseAuthService.getCurrentUser()?.uid || ''

  const [test, setTest] = useState<IReadingTest | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!resolvedId) {
        setLoading(false)
        return
      }
      setLoading(true)
      const found = await getReadingTestById(resolvedId)
      if (active) {
        setTest(found)
        setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [resolvedId])

  const handleSubmit = async (answers: Record<string, string>, durationSeconds: number) => {
    if (!test) return

    const correctCount = test.questions.filter((q) => isAnswerCorrect(q, answers[q.id])).length
    const totalQuestions = test.questions.length
    const accuracy = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0

    const newAttempt: IReadingAttempt = {
      id: `ra_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid,
      testId: test.id,
      examType: test.examType,
      testTitle: test.passage.title,
      createdAt: Date.now(),
      durationSeconds,
      answers,
      correctCount,
      totalQuestions,
      accuracy,
    }

    const { saved, error } = await saveReadingAttemptLocalAndSync(newAttempt, uid)
    if (error) {
      message.warning(`Đã lưu kết quả trên máy (${error})`)
    }

    navigate(`/reading?id=${test.id}&result=true&attemptId=${saved.id}`)
  }

  if (loading) {
    return (
      <div className={appStyle.container} style={{ textAlign: 'center', padding: 64 }}>
        <Spin size='large' tip='Đang tải bài đọc...' />
      </div>
    )
  }

  if (!test) {
    return (
      <div className={appStyle.container}>
        <Card>
          <Empty description='Không tìm thấy bài đọc này'>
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
      <ReadingPractice test={test} onBack={() => navigate('/reading')} onSubmit={handleSubmit} />
    </div>
  )
}

export default ReadingDetail
