import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  App,
  Button,
  Card,
  Col,
  Empty,
  Grid,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  theme,
} from 'antd'
import {
  ClockCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
  FileTextOutlined,
  HistoryOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReadOutlined,
  RobotOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import appStyle from '@/style/appStyle.module.scss'
import { PageTitle } from '@/views/components/pageTitle/PageTitle'
import { useSelector } from '@/core/hooks'
import { firebaseAuthService } from '@/services/firebase/authService'
import {
  IReadingAttempt,
  IReadingTest,
  ReadingExamType,
} from '@/services/gemini/geminiReading.service'
import {
  deleteReadingAttemptLocalAndSync,
  deleteReadingTestLocalAndSync,
  loadReadingAttemptsLocal,
  loadReadingTestsLocal,
  saveReadingTestLocalAndSync,
} from './readingData'
import { syncService } from '@/services/localDb/syncService'
import { ReadingGeneratorModal } from './ReadingGeneratorModal'
import { ReadingDetail } from '../readingDetail/ReadingDetail'
import { ReadingResultPage } from '../readingResult/ReadingResult'

const { Title, Text, Paragraph } = Typography
const { useBreakpoint } = Grid

type ExamFilter = 'ALL' | ReadingExamType

export const Reading = () => {
  const { token } = theme.useToken()
  const screens = useBreakpoint()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const urlTestId = searchParams.get('id')
  const urlShowResult = searchParams.get('result') === 'true'
  const urlAttemptId = searchParams.get('attemptId') || undefined
  const { user } = useSelector((state) => state.auth)
  const uid = user?.uid || firebaseAuthService.getCurrentUser()?.uid || ''

  const [tests, setTests] = useState<IReadingTest[]>([])
  const [attempts, setAttempts] = useState<IReadingAttempt[]>([])
  const [isSyncing, setIsSyncing] = useState(false)
  const [examFilter, setExamFilter] = useState<ExamFilter>('ALL')
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false)

  const refreshFromLocal = useCallback(async () => {
    const [localTests, localAttempts] = await Promise.all([
      loadReadingTestsLocal(uid),
      loadReadingAttemptsLocal(uid),
    ])
    setTests(localTests)
    setAttempts(localAttempts)
  }, [uid])

  const handleSync = useCallback(
    async (silent = false) => {
      if (!uid) {
        if (!silent) message.warning('Vui lòng đăng nhập để đồng bộ dữ liệu')
        return
      }
      setIsSyncing(true)
      try {
        const res = await syncService.sync({ mode: 'sync', type: 'reading' })
        await refreshFromLocal()
        if (!silent) {
          if (res.unsyncedRecords.length > 0) {
            message.warning(res.unsyncedRecords[0].reason || 'Một số dữ liệu chưa đồng bộ được')
          } else {
            message.success('Đã đồng bộ bài đọc và lịch sử làm bài với Firestore')
          }
        }
      } catch (err: any) {
        if (!silent) {
          message.error(err?.message || 'Đồng bộ thất bại, vui lòng thử lại')
        }
      } finally {
        setIsSyncing(false)
      }
    },
    [uid, refreshFromLocal, message],
  )

  useEffect(() => {
    refreshFromLocal()
    if (uid) {
      handleSync(true)
    }
  }, [uid, refreshFromLocal, handleSync])

  useEffect(() => {
    const onUpdated = () => {
      refreshFromLocal()
    }
    window.addEventListener('enmory:reading-updated', onUpdated)
    return () => window.removeEventListener('enmory:reading-updated', onUpdated)
  }, [refreshFromLocal])

  const filteredTests = useMemo(() => {
    if (examFilter === 'ALL') return tests
    return tests.filter((t) => t.examType === examFilter)
  }, [tests, examFilter])

  const handleTestGenerated = async (newTest: IReadingTest) => {
    const { saved, synced, error } = await saveReadingTestLocalAndSync(newTest, uid)
    await refreshFromLocal()
    if (synced) {
      message.success('Đã lưu bài đọc và đồng bộ lên Firestore!')
    } else if (error) {
      message.warning(`Đã lưu bài đọc trên máy (${error})`)
    } else {
      message.success(`Đã lưu bài đọc "${saved.passage.title}" trên máy`)
    }
  }

  const handleDeleteTest = async (testId: string) => {
    try {
      await deleteReadingTestLocalAndSync(testId, uid)
      await refreshFromLocal()
      message.success('Đã xóa bài đọc')
    } catch (err: any) {
      message.error(err?.message || 'Không thể xóa bài đọc')
    }
  }

  const handleDeleteAttempt = async (attemptId: string) => {
    try {
      await deleteReadingAttemptLocalAndSync(attemptId, uid)
      await refreshFromLocal()
      message.success('Đã xóa lịch sử làm bài')
    } catch (err: any) {
      message.error(err?.message || 'Không thể xóa lịch sử làm bài')
    }
  }

  if (urlTestId && urlShowResult) {
    return <ReadingResultPage testId={urlTestId} attemptId={urlAttemptId} />
  }

  if (urlTestId) {
    return <ReadingDetail testId={urlTestId} />
  }

  return (
    <div className={appStyle.container}>
      <PageTitle content='Reading Practice' />

      <Space direction='vertical' size='large' style={{ width: '100%' }}>
        <Row justify='space-between' align='middle' gutter={[16, 16]}>
          <Col xs={24} md={14} lg={15}>
            <Text type='secondary'>
              Tạo bài đọc hiểu và bộ câu hỏi chuẩn TOEIC / IELTS bằng AI, làm bài và xem đánh giá
              chi tiết.
            </Text>
          </Col>
          <Col xs={24} md={10} lg={9} style={{ textAlign: screens.md ? 'right' : 'left' }}>
            <Space wrap>
              <Button
                icon={<SyncOutlined spin={isSyncing} />}
                loading={isSyncing}
                onClick={() => handleSync(false)}
              >
                Đồng bộ
              </Button>
              <Button
                type='primary'
                icon={<RobotOutlined />}
                onClick={() => setIsGeneratorOpen(true)}
              >
                Tạo bài đọc & Câu hỏi AI
              </Button>
            </Space>
          </Col>
        </Row>

        <Tabs
          defaultActiveKey='tests'
          items={[
            {
              key: 'tests',
              label: (
                <Space>
                  <ReadOutlined />
                  <span>Danh sách bài đọc ({tests.length})</span>
                </Space>
              ),
              children: (
                <Space direction='vertical' size='middle' style={{ width: '100%' }}>
                  <Row justify='space-between' align='middle'>
                    <Col xs={24} sm='auto'>
                      <Segmented
                        block={!screens.sm}
                        value={examFilter}
                        onChange={(val) => setExamFilter(val as ExamFilter)}
                        options={[
                          { label: `Tất cả (${tests.length})`, value: 'ALL' },
                          {
                            label: `TOEIC (${tests.filter((t) => t.examType === 'TOEIC').length})`,
                            value: 'TOEIC',
                          },
                          {
                            label: `IELTS (${tests.filter((t) => t.examType === 'IELTS').length})`,
                            value: 'IELTS',
                          },
                        ]}
                      />
                    </Col>
                  </Row>

                  {filteredTests.length === 0 ? (
                    <Card style={{ borderRadius: token.borderRadiusLG, textAlign: 'center' }}>
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description='Chưa có bài đọc nào. Hãy tạo bài đọc TOEIC hoặc IELTS đầu tiên bằng AI!'
                      >
                        <Button
                          type='primary'
                          icon={<PlusOutlined />}
                          onClick={() => setIsGeneratorOpen(true)}
                        >
                          Tạo bài đọc ngay
                        </Button>
                      </Empty>
                    </Card>
                  ) : (
                    <Row gutter={[16, 16]}>
                      {filteredTests.map((item) => {
                        const latestAttempt = attempts.find((a) => a.testId === item.id)
                        return (
                          <Col xs={24} md={12} xl={8} key={item.id}>
                            <Card
                              hoverable
                              style={{
                                borderRadius: token.borderRadiusLG,
                                height: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                              }}
                              bodyStyle={{
                                flex: 1,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                              }}
                            >
                              <div>
                                <Space wrap style={{ marginBottom: 8 }}>
                                  <Tag color={item.examType === 'IELTS' ? 'purple' : 'blue'}>
                                    {item.examType}
                                  </Tag>
                                  <Tag>{item.format}</Tag>
                                  <Tag color='geekblue'>{item.level}</Tag>
                                </Space>

                                <Title level={5} ellipsis={{ rows: 2 }} style={{ marginTop: 4 }}>
                                  {item.passage.title}
                                </Title>

                                <Paragraph
                                  type='secondary'
                                  ellipsis={{ rows: 3 }}
                                  style={{ fontSize: 13 }}
                                >
                                  {item.passage.content}
                                </Paragraph>

                                <Space wrap size='small' style={{ marginBottom: 12 }}>
                                  <Tag icon={<FileTextOutlined />}>
                                    {item.questions.length} câu hỏi
                                  </Tag>
                                  <Tag icon={<ClockCircleOutlined />}>
                                    ~{item.estimatedMinutes} phút
                                  </Tag>
                                  {latestAttempt && (
                                    <Tag color='green'>
                                      Gần nhất: {latestAttempt.correctCount}/
                                      {latestAttempt.totalQuestions} ({latestAttempt.accuracy}%)
                                    </Tag>
                                  )}
                                </Space>
                              </div>

                              <Space
                                wrap
                                style={{ width: '100%', justifyContent: 'space-between' }}
                              >
                                <Space>
                                  <Button
                                    type='primary'
                                    icon={<PlayCircleOutlined />}
                                    onClick={() => navigate(`/reading?id=${item.id}`)}
                                  >
                                    Làm bài
                                  </Button>
                                  {latestAttempt && (
                                    <Button
                                      icon={<EyeOutlined />}
                                      onClick={() =>
                                        navigate(
                                          `/reading?id=${item.id}&result=true&attemptId=${latestAttempt.id}`,
                                        )
                                      }
                                    >
                                      Kết quả
                                    </Button>
                                  )}
                                </Space>

                                <Popconfirm
                                  title='Xóa bài đọc này?'
                                  okText='Xóa'
                                  cancelText='Hủy'
                                  onConfirm={() => handleDeleteTest(item.id)}
                                >
                                  <Button danger type='text' icon={<DeleteOutlined />} />
                                </Popconfirm>
                              </Space>
                            </Card>
                          </Col>
                        )
                      })}
                    </Row>
                  )}
                </Space>
              ),
            },
            {
              key: 'history',
              label: (
                <Space>
                  <HistoryOutlined />
                  <span>Lịch sử & Đánh giá ({attempts.length})</span>
                </Space>
              ),
              children: (
                <Card style={{ borderRadius: token.borderRadiusLG }}>
                  {attempts.length === 0 ? (
                    <Empty description='Bạn chưa hoàn thành bài đọc nào' />
                  ) : (
                    <Table
                      rowKey='id'
                      dataSource={attempts}
                      pagination={{ pageSize: 10 }}
                      scroll={{ x: 1000 }}
                      columns={[
                        {
                          title: 'Dạng đề',
                          dataIndex: 'examType',
                          width: 100,
                          render: (val: ReadingExamType) => (
                            <Tag color={val === 'IELTS' ? 'purple' : 'blue'}>{val}</Tag>
                          ),
                        },
                        {
                          title: 'Bài đọc',
                          dataIndex: 'testTitle',
                          width: 300,
                          render: (title: string) => <Text strong>{title}</Text>,
                        },
                        {
                          title: 'Kết quả',
                          key: 'score',
                          width: 140,
                          render: (_, record) => (
                            <Tag color={record.accuracy >= 70 ? 'success' : 'warning'}>
                              {record.correctCount}/{record.totalQuestions} ({record.accuracy}%)
                            </Tag>
                          ),
                        },
                        {
                          title: 'Thời gian',
                          dataIndex: 'durationSeconds',
                          width: 110,
                          render: (sec: number) =>
                            `${Math.floor(sec / 60)}p ${String(sec % 60).padStart(2, '0')}s`,
                        },
                        {
                          title: 'Ngày làm',
                          dataIndex: 'createdAt',
                          width: 150,
                          render: (ts: number) => new Date(ts).toLocaleString('vi-VN'),
                        },
                        {
                          title: 'Thao tác',
                          key: 'actions',
                          width: 160,
                          render: (_, record) => (
                            <Space>
                              <Button
                                size='small'
                                type='primary'
                                ghost
                                icon={<EyeOutlined />}
                                onClick={() =>
                                  navigate(
                                    `/reading?id=${record.testId}&result=true&attemptId=${record.id}`,
                                  )
                                }
                              >
                                Xem & Đánh giá
                              </Button>
                              <Popconfirm
                                title='Xóa lượt làm này?'
                                okText='Xóa'
                                cancelText='Hủy'
                                onConfirm={() => handleDeleteAttempt(record.id)}
                              >
                                <Button size='small' danger type='text' icon={<DeleteOutlined />} />
                              </Popconfirm>
                            </Space>
                          ),
                        },
                      ]}
                    />
                  )}
                </Card>
              ),
            },
          ]}
        />
      </Space>

      <ReadingGeneratorModal
        open={isGeneratorOpen}
        onClose={() => setIsGeneratorOpen(false)}
        onGenerated={handleTestGenerated}
      />
    </div>
  )
}

export default Reading
