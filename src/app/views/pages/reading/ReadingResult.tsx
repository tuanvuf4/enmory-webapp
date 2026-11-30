import React, { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Grid,
  Progress,
  Row,
  Segmented,
  Space,
  Spin,
  Statistic,
  Tag,
  Typography,
  theme,
} from 'antd'
import {
  ArrowLeftOutlined,
  BookOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  ReadOutlined,
  RedoOutlined,
  RobotOutlined,
  TrophyOutlined,
} from '@ant-design/icons'
import {
  IReadingAiEvaluation,
  IReadingAttempt,
  IReadingTest,
  evaluateReadingAttempt,
  isAnswerCorrect,
} from '@/services/gemini/geminiReading.service'

const { Title, Text, Paragraph } = Typography
const { useBreakpoint } = Grid

interface ReadingResultProps {
  test: IReadingTest
  attempt: IReadingAttempt
  onRetry: () => void
  onBackToList: () => void
  onEvaluationLoaded: (attemptId: string, evaluation: IReadingAiEvaluation) => void
}

type ReviewFilter = 'all' | 'wrong' | 'correct'

const formatDuration = (seconds: number): string => {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m} phút ${s} giây`
}

export const ReadingResult: React.FC<ReadingResultProps> = ({
  test,
  attempt,
  onRetry,
  onBackToList,
  onEvaluationLoaded,
}) => {
  const { token } = theme.useToken()
  const screens = useBreakpoint()
  const isDesktop = Boolean(screens.lg)
  const [filter, setFilter] = useState<ReviewFilter>('all')
  const [isEvaluating, setIsEvaluating] = useState(false)
  const [evalError, setEvalError] = useState<string | null>(null)

  const runAiEvaluation = async () => {
    setIsEvaluating(true)
    setEvalError(null)
    try {
      const evaluation = await evaluateReadingAttempt(test, attempt)
      onEvaluationLoaded(attempt.id, evaluation)
    } catch (err: any) {
      setEvalError(err?.message || 'Không thể tải đánh giá từ AI')
    } finally {
      setIsEvaluating(false)
    }
  }

  useEffect(() => {
    if (!attempt.aiEvaluation && !isEvaluating && !evalError) {
      runAiEvaluation()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.id])

  const filteredQuestions = useMemo(() => {
    return test.questions.filter((q) => {
      const correct = isAnswerCorrect(q, attempt.answers[q.id])
      if (filter === 'correct') return correct
      if (filter === 'wrong') return !correct
      return true
    })
  }, [test.questions, attempt.answers, filter])

  const accuracyColor =
    attempt.accuracy >= 80
      ? token.colorSuccess
      : attempt.accuracy >= 50
        ? token.colorWarning
        : token.colorError

  return (
    <Space direction='vertical' size='large' style={{ width: '100%' }}>
      {/* Header Actions */}
      <Row justify='space-between' align='middle' gutter={[12, 12]}>
        <Col>
          <Space wrap>
            <Button icon={<ArrowLeftOutlined />} onClick={onBackToList}>
              Danh sách bài đọc
            </Button>
            <Tag color={test.examType === 'IELTS' ? 'purple' : 'blue'}>{test.examType}</Tag>
            <Tag>{test.format}</Tag>
            <Tag color='geekblue'>{test.level}</Tag>
          </Space>
        </Col>
        <Col>
          <Button type='primary' icon={<RedoOutlined />} onClick={onRetry}>
            Làm lại bài này
          </Button>
        </Col>
      </Row>

      {/* Score Overview */}
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: token.borderRadiusLG, height: '100%' }}>
            <Statistic
              title='Số câu đúng'
              value={attempt.correctCount}
              suffix={`/ ${attempt.totalQuestions}`}
              prefix={<TrophyOutlined style={{ color: token.colorPrimary }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: token.borderRadiusLG, height: '100%' }}>
            <Text type='secondary'>Độ chính xác</Text>
            <div style={{ marginTop: 8 }}>
              <Progress
                percent={attempt.accuracy}
                strokeColor={accuracyColor}
                status={attempt.accuracy >= 50 ? 'normal' : 'exception'}
              />
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: token.borderRadiusLG, height: '100%' }}>
            <Statistic title='Thời gian làm bài' value={formatDuration(attempt.durationSeconds)} />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: token.borderRadiusLG, height: '100%' }}>
            <Text type='secondary'>Ước lượng kết quả</Text>
            <Title level={4} style={{ marginTop: 8, marginBottom: 0, color: token.colorPrimary }}>
              {attempt.aiEvaluation?.estimatedBandOrScore ||
                (isEvaluating ? 'Đang phân tích...' : `${attempt.accuracy}%`)}
            </Title>
          </Card>
        </Col>
      </Row>

      {/* AI Evaluation Card */}
      <Card
        title={
          <Space>
            <RobotOutlined style={{ color: token.colorPrimary }} />
            <span>Nhận xét & Đánh giá từ AI</span>
          </Space>
        }
        extra={
          <Button size='small' onClick={runAiEvaluation} loading={isEvaluating}>
            Đánh giá lại
          </Button>
        }
        style={{ borderRadius: token.borderRadiusLG }}
      >
        {isEvaluating && !attempt.aiEvaluation ? (
          <div style={{ textAlign: 'center', padding: '24px 0' }}>
            <Spin tip='AI đang phân tích bài làm và đưa ra nhận xét chi tiết...' />
          </div>
        ) : evalError && !attempt.aiEvaluation ? (
          <Alert
            type='warning'
            showIcon
            message='Chưa thể tải đánh giá AI'
            description={evalError}
            action={
              <Button size='small' type='primary' onClick={runAiEvaluation}>
                Thử lại
              </Button>
            }
          />
        ) : attempt.aiEvaluation ? (
          <Space direction='vertical' size='middle' style={{ width: '100%' }}>
            <Alert
              type='info'
              showIcon
              message={attempt.aiEvaluation.estimatedBandOrScore || 'Đánh giá tổng quan'}
              description={attempt.aiEvaluation.overallComment}
            />

            <Row gutter={[16, 16]}>
              <Col xs={24} md={8}>
                <Card size='small' title='Điểm mạnh' style={{ height: '100%' }}>
                  {attempt.aiEvaluation.strengths.length > 0 ? (
                    <ul style={{ paddingLeft: 18, margin: 0 }}>
                      {attempt.aiEvaluation.strengths.map((s, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>
                          {s}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Text type='secondary'>Chưa có dữ liệu</Text>
                  )}
                </Card>
              </Col>
              <Col xs={24} md={8}>
                <Card size='small' title='Điểm cần cải thiện' style={{ height: '100%' }}>
                  {attempt.aiEvaluation.weaknesses.length > 0 ? (
                    <ul style={{ paddingLeft: 18, margin: 0 }}>
                      {attempt.aiEvaluation.weaknesses.map((w, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>
                          {w}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Text type='secondary'>Không có lỗi đáng kể</Text>
                  )}
                </Card>
              </Col>
              <Col xs={24} md={8}>
                <Card size='small' title='Gợi ý luyện tập' style={{ height: '100%' }}>
                  {attempt.aiEvaluation.studyRecommendations.length > 0 ? (
                    <ul style={{ paddingLeft: 18, margin: 0 }}>
                      {attempt.aiEvaluation.studyRecommendations.map((r, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>
                          {r}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Text type='secondary'>Tiếp tục duy trì phong độ!</Text>
                  )}
                </Card>
              </Col>
            </Row>
          </Space>
        ) : null}
      </Card>

      {/* Vocabulary Highlights */}
      {test.vocabularyHighlights && test.vocabularyHighlights.length > 0 && (
        <Card
          size='small'
          title={
            <Space>
              <BookOutlined style={{ color: token.colorPrimary }} />
              <span>Từ vựng quan trọng trong bài</span>
            </Space>
          }
          style={{ borderRadius: token.borderRadiusLG }}
        >
          <Row gutter={[12, 12]}>
            {test.vocabularyHighlights.map((v, idx) => (
              <Col xs={24} sm={12} md={8} key={idx}>
                <Card size='small' style={{ background: token.colorBgLayout }}>
                  <Text strong style={{ color: token.colorPrimary }}>
                    {v.word}
                  </Text>
                  <div>
                    <Text>{v.meaning}</Text>
                  </div>
                  {v.context && (
                    <Text type='secondary' style={{ fontSize: 12 }}>
                      “{v.context}”
                    </Text>
                  )}
                </Card>
              </Col>
            ))}
          </Row>
        </Card>
      )}

      {/* Detailed Answer Review + Passage */}
      <Row gutter={[16, 16]} align='top'>
        <Col xs={24} lg={11}>
          <Card
            title={
              <Space>
                <ReadOutlined style={{ color: token.colorPrimary }} />
                <span>{test.passage.title}</span>
              </Space>
            }
            style={{
              borderRadius: token.borderRadiusLG,
              ...(isDesktop
                ? {
                    position: 'sticky',
                    top: 16,
                    maxHeight: 'calc(100vh - 120px)',
                    overflowY: 'auto',
                  }
                : {}),
            }}
          >
            <div style={{ fontSize: 14, lineHeight: 1.75, whiteSpace: 'pre-line' }}>
              {test.passage.content}
            </div>
            {test.passage.secondContent && (
              <>
                <Divider />
                {test.passage.secondTitle && <Title level={5}>{test.passage.secondTitle}</Title>}
                <div style={{ fontSize: 14, lineHeight: 1.75, whiteSpace: 'pre-line' }}>
                  {test.passage.secondContent}
                </div>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={13}>
          <Space direction='vertical' size='middle' style={{ width: '100%' }}>
            <Row justify='space-between' align='middle' gutter={[12, 12]}>
              <Col xs={24} sm='auto'>
                <Title level={4} style={{ margin: 0 }}>
                  Chi tiết đáp án ({filteredQuestions.length})
                </Title>
              </Col>
              <Col xs={24} sm='auto' style={{ maxWidth: '100%', overflowX: 'auto' }}>
                <Segmented
                  block={!screens.sm}
                  value={filter}
                  onChange={(val) => setFilter(val as ReviewFilter)}
                  options={[
                    { label: `Tất cả (${test.questions.length})`, value: 'all' },
                    {
                      label: `Câu sai (${test.questions.length - attempt.correctCount})`,
                      value: 'wrong',
                    },
                    { label: `Câu đúng (${attempt.correctCount})`, value: 'correct' },
                  ]}
                />
              </Col>
            </Row>

            {filteredQuestions.length === 0 ? (
              <Card style={{ borderRadius: token.borderRadiusLG }}>
                <Empty description='Không có câu hỏi nào trong bộ lọc này' />
              </Card>
            ) : (
              filteredQuestions.map((q) => {
                const userAns = attempt.answers[q.id] || ''
                const correct = isAnswerCorrect(q, userAns)

                return (
                  <Card
                    key={q.id}
                    size='small'
                    style={{
                      borderRadius: token.borderRadiusLG,
                      borderColor: correct ? token.colorSuccessBorder : token.colorErrorBorder,
                    }}
                    title={
                      <Space>
                        {correct ? (
                          <CheckCircleFilled style={{ color: token.colorSuccess }} />
                        ) : (
                          <CloseCircleFilled style={{ color: token.colorError }} />
                        )}
                        <Text strong>Câu {q.index}</Text>
                        <Tag color={correct ? 'success' : 'error'}>
                          {correct ? 'Chính xác' : 'Chưa đúng'}
                        </Tag>
                      </Space>
                    }
                  >
                    <Paragraph strong style={{ marginBottom: 10 }}>
                      {q.question}
                    </Paragraph>

                    {q.options && q.options.length > 0 && (
                      <Space
                        direction='vertical'
                        size={4}
                        style={{ width: '100%', marginBottom: 12 }}
                      >
                        {q.options.map((opt) => {
                          const isCorrectOpt = opt.key === q.correctAnswer
                          const isUserOpt = opt.key === userAns
                          let bg = 'transparent'
                          let border = token.colorBorderSecondary
                          if (isCorrectOpt) {
                            bg = token.colorSuccessBg
                            border = token.colorSuccessBorder
                          } else if (isUserOpt && !correct) {
                            bg = token.colorErrorBg
                            border = token.colorErrorBorder
                          }
                          return (
                            <div
                              key={opt.key}
                              style={{
                                padding: '6px 10px',
                                borderRadius: token.borderRadius,
                                border: `1px solid ${border}`,
                                background: bg,
                              }}
                            >
                              {q.type === 'multiple_choice' ? (
                                <span>
                                  <Text strong>{opt.key}.</Text> {opt.text}
                                </span>
                              ) : (
                                <Text strong>{opt.text}</Text>
                              )}
                            </div>
                          )
                        })}
                      </Space>
                    )}

                    <Space wrap style={{ marginBottom: 8 }}>
                      <Tag color={correct ? 'success' : 'error'}>
                        Bạn chọn: {userAns || 'Bỏ trống'}
                      </Tag>
                      <Tag color='green'>Đáp án đúng: {q.correctAnswer}</Tag>
                    </Space>

                    {q.explanation && (
                      <Alert
                        type='info'
                        showIcon={false}
                        message={<Text strong>Giải thích:</Text>}
                        description={
                          <Space direction='vertical' size={4}>
                            <Text>{q.explanation}</Text>
                            {q.evidence && (
                              <Text type='secondary' style={{ fontSize: 12 }}>
                                <Text strong>Dẫn chứng:</Text> “{q.evidence}”
                              </Text>
                            )}
                          </Space>
                        }
                      />
                    )}
                  </Card>
                )
              })
            )}
          </Space>
        </Col>
      </Row>
    </Space>
  )
}
