import React, { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Divider,
  Grid,
  Input,
  Radio,
  Row,
  Space,
  Tag,
  Typography,
  theme,
} from 'antd'
import {
  ArrowLeftOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  FlagFilled,
  FlagOutlined,
  ReadOutlined,
} from '@ant-design/icons'
import { IReadingQuestion, IReadingTest } from '@/services/gemini/geminiReading.service'

const { Title, Text, Paragraph } = Typography
const { useBreakpoint } = Grid

interface ReadingPracticeProps {
  test: IReadingTest
  onBack: () => void
  onSubmit: (answers: Record<string, string>, durationSeconds: number) => void
}

const formatTime = (totalSeconds: number): string => {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const getQuestionTypeLabel = (type: IReadingQuestion['type']): string => {
  switch (type) {
    case 'true_false_not_given':
      return 'True / False / Not Given'
    case 'yes_no_not_given':
      return 'Yes / No / Not Given'
    case 'short_answer':
      return 'Short Answer'
    default:
      return 'Multiple Choice'
  }
}

export const ReadingPractice: React.FC<ReadingPracticeProps> = ({ test, onBack, onSubmit }) => {
  const { token } = theme.useToken()
  const { modal } = App.useApp()
  const screens = useBreakpoint()
  const isDesktop = Boolean(screens.lg)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [flaggedIds, setFlaggedIds] = useState<string[]>([])
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const answeredCount = useMemo(
    () => test.questions.filter((q) => Boolean(answers[q.id]?.trim())).length,
    [test.questions, answers],
  )

  const handleAnswerChange = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }))
  }

  const toggleFlag = (questionId: string) => {
    setFlaggedIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId],
    )
  }

  const scrollToQuestion = (questionId: string) => {
    const el = document.getElementById(`reading-q-${questionId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  const handleConfirmSubmit = () => {
    const totalCount = test.questions.length
    const unanswered = totalCount - answeredCount
    modal.confirm({
      title: `Nộp bài đọc ${test.examType}?`,
      content:
        unanswered > 0
          ? `Bạn đã trả lời ${answeredCount}/${totalCount} câu (còn ${unanswered} câu chưa làm). Bạn có chắc chắn muốn nộp bài?`
          : `Bạn đã hoàn thành tất cả ${totalCount}/${totalCount} câu. Nộp bài để xem kết quả ngay?`,
      okText: 'Nộp bài',
      cancelText: 'Làm tiếp',
      centered: true,
      onOk: () => onSubmit(answers, elapsedSeconds),
    })
  }

  return (
    <Space direction='vertical' size='middle' style={{ width: '100%' }}>
      {/* Top Bar */}
      <Card size='small' style={{ borderRadius: token.borderRadiusLG }}>
        <Row justify='space-between' align='middle' gutter={[12, 12]}>
          <Col xs={24} md='auto'>
            <Space wrap>
              <Button icon={<ArrowLeftOutlined />} onClick={onBack}>
                Thoát
              </Button>
              <Tag color={test.examType === 'IELTS' ? 'purple' : 'blue'} style={{ margin: 0 }}>
                {test.examType}
              </Tag>
              <Tag style={{ margin: 0 }}>{test.format}</Tag>
              <Tag color='geekblue' style={{ margin: 0 }}>
                {test.level}
              </Tag>
            </Space>
          </Col>

          <Col xs={24} md='auto'>
            <Space size='middle' wrap style={{ width: '100%', justifyContent: 'space-between' }}>
              <Space>
                <ClockCircleOutlined style={{ color: token.colorPrimary }} />
                <Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatTime(elapsedSeconds)}
                </Text>
                <Text type='secondary'>/ ~{test.estimatedMinutes} phút</Text>
              </Space>

              <Tag color={answeredCount === test.questions.length ? 'success' : 'processing'}>
                Đã làm: {answeredCount}/{test.questions.length}
              </Tag>

              <Button type='primary' icon={<CheckOutlined />} onClick={handleConfirmSubmit}>
                Nộp bài
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      {/* Split Workspace */}
      <Row gutter={[16, 16]} align='top'>
        {/* Passage Column */}
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <ReadOutlined style={{ color: token.colorPrimary }} />
                <span>{test.passage.title}</span>
              </Space>
            }
            extra={
              test.passage.subtitle ? <Tag color='default'>{test.passage.subtitle}</Tag> : null
            }
            style={{
              borderRadius: token.borderRadiusLG,
              ...(isDesktop
                ? {
                    position: 'sticky',
                    top: 16,
                    maxHeight: 'calc(100vh - 140px)',
                    overflowY: 'auto',
                  }
                : {}),
            }}
          >
            <div style={{ fontSize: isDesktop ? 15 : 14, lineHeight: 1.8, whiteSpace: 'pre-line' }}>
              {test.passage.content}
            </div>

            {test.passage.secondContent && (
              <>
                <Divider />
                {test.passage.secondTitle && (
                  <Title level={5} style={{ marginBottom: 12 }}>
                    {test.passage.secondTitle}
                  </Title>
                )}
                <div
                  style={{ fontSize: isDesktop ? 15 : 14, lineHeight: 1.8, whiteSpace: 'pre-line' }}
                >
                  {test.passage.secondContent}
                </div>
              </>
            )}
          </Card>
        </Col>

        {/* Questions Column */}
        <Col xs={24} lg={12}>
          <Space direction='vertical' size='middle' style={{ width: '100%' }}>
            {/* Navigator */}
            <Card size='small' style={{ borderRadius: token.borderRadiusLG }}>
              <Space wrap size={[6, 6]}>
                <Text type='secondary' style={{ marginRight: 4 }}>
                  Câu hỏi:
                </Text>
                {test.questions.map((q) => {
                  const isAnswered = Boolean(answers[q.id]?.trim())
                  const isFlagged = flaggedIds.includes(q.id)
                  return (
                    <Button
                      key={q.id}
                      size='small'
                      type={isAnswered ? 'primary' : 'default'}
                      ghost={isAnswered}
                      danger={isFlagged}
                      onClick={() => scrollToQuestion(q.id)}
                    >
                      {q.index}
                      {isFlagged ? ' ⚑' : ''}
                    </Button>
                  )
                })}
              </Space>
            </Card>

            {/* Question List */}
            {test.questions.map((q) => {
              const isFlagged = flaggedIds.includes(q.id)
              return (
                <Card
                  key={q.id}
                  id={`reading-q-${q.id}`}
                  size='small'
                  style={{
                    borderRadius: token.borderRadiusLG,
                    borderColor: isFlagged ? token.colorWarning : undefined,
                  }}
                  title={
                    <Space>
                      <Tag color='blue' style={{ margin: 0 }}>
                        Câu {q.index}
                      </Tag>
                      <Tag style={{ margin: 0 }}>{getQuestionTypeLabel(q.type)}</Tag>
                    </Space>
                  }
                  extra={
                    <Button
                      type='text'
                      size='small'
                      icon={
                        isFlagged ? (
                          <FlagFilled style={{ color: token.colorWarning }} />
                        ) : (
                          <FlagOutlined />
                        )
                      }
                      onClick={() => toggleFlag(q.id)}
                    >
                      {isFlagged ? 'Đã đánh dấu' : 'Đánh dấu'}
                    </Button>
                  }
                >
                  <Paragraph strong style={{ fontSize: 15, marginBottom: 12 }}>
                    {q.question}
                  </Paragraph>

                  {q.type === 'short_answer' ? (
                    <Space direction='vertical' style={{ width: '100%' }}>
                      <Input
                        placeholder='Nhập câu trả lời của bạn (tối đa 3 từ/số)...'
                        value={answers[q.id] || ''}
                        onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                        allowClear
                      />
                      <Alert
                        type='info'
                        showIcon={false}
                        message={
                          <Text type='secondary' style={{ fontSize: 12 }}>
                            Lưu ý: Không phân biệt chữ hoa/thường. Kiểm tra chính tả trước khi nộp.
                          </Text>
                        }
                        style={{ padding: '4px 10px' }}
                      />
                    </Space>
                  ) : (
                    <Radio.Group
                      value={answers[q.id]}
                      onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                      style={{ width: '100%' }}
                    >
                      <Space direction='vertical' style={{ width: '100%' }}>
                        {(q.options || []).map((opt) => {
                          const isSelected = answers[q.id] === opt.key
                          return (
                            <Radio
                              key={opt.key}
                              value={opt.key}
                              style={{
                                width: '100%',
                                padding: '8px 12px',
                                borderRadius: token.borderRadius,
                                border: `1px solid ${
                                  isSelected ? token.colorPrimary : token.colorBorderSecondary
                                }`,
                                background: isSelected ? token.colorPrimaryBg : 'transparent',
                              }}
                            >
                              {q.type === 'multiple_choice' ? (
                                <span>
                                  <Text strong>{opt.key}.</Text> {opt.text}
                                </span>
                              ) : (
                                <Text strong>{opt.text}</Text>
                              )}
                            </Radio>
                          )
                        })}
                      </Space>
                    </Radio.Group>
                  )}
                </Card>
              )
            })}

            <Button
              type='primary'
              size='large'
              block
              icon={<CheckOutlined />}
              onClick={handleConfirmSubmit}
            >
              Nộp bài & Xem đánh giá kết quả
            </Button>
          </Space>
        </Col>
      </Row>
    </Space>
  )
}
