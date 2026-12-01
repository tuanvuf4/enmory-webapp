import React, { useEffect, useRef, useState } from 'react'
import {
  App,
  Button,
  Col,
  Input,
  InputNumber,
  Modal,
  Progress,
  Row,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
  theme,
} from 'antd'
import {
  CloseOutlined,
  ExpandAltOutlined,
  LoadingOutlined,
  MinusOutlined,
  RobotOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import {
  IReadingTest,
  ReadingExamType,
  generateReadingTest,
} from '@/services/gemini/geminiReading.service'

const { Text } = Typography
const { TextArea } = Input

interface ReadingGeneratorModalProps {
  open: boolean
  onClose: () => void
  onGenerated: (test: IReadingTest) => void
}

const TOEIC_FORMATS = [
  { label: 'Part 7 - Single Passage (Đoạn đơn)', value: 'Part 7 - Single Passage' },
  { label: 'Part 7 - Double Passage (Đoạn kép)', value: 'Part 7 - Double Passage' },
  { label: 'Part 6 - Text Completion (Điền vào đoạn văn)', value: 'Part 6 - Text Completion' },
]

const IELTS_FORMATS = [
  { label: 'Academic Reading (Học thuật)', value: 'Academic Reading' },
  { label: 'General Training Reading (Tổng quát)', value: 'General Training Reading' },
]

const TOEIC_LEVELS = [
  { label: '450 - 600 (Cơ bản)', value: '450-600' },
  { label: '600 - 750 (Trung cấp)', value: '600-750' },
  { label: '750 - 900+ (Nâng cao)', value: '750-900+' },
]

const IELTS_LEVELS = [
  { label: 'Band 5.5 - 6.5 (Trung cấp)', value: 'Band 5.5-6.5' },
  { label: 'Band 6.5 - 7.5 (Khá)', value: 'Band 6.5-7.5' },
  { label: 'Band 7.5 - 9.0 (Nâng cao)', value: 'Band 7.5-9.0' },
]

const QUICK_TOPICS: Record<ReadingExamType, string[]> = {
  TOEIC: [
    'Business Email & Office Memo',
    'Daily Communication & Social Conversations',
    'Asking & Giving Directions / Public Transit',
    'Healthy Lifestyle & Work-Life Balance',
    'Dining, Restaurants & Food Delivery',
    'Product Launch & Marketing',
    'Travel & Hotel Reservation',
    'Human Resources & Recruitment',
    'Customer Service & Order Policy',
    'Supply Chain & Logistics',
    'Finance, Budgeting & Invoicing',
    'IT Support & Software Update',
    'Corporate Events & Conferences',
    'Real Estate & Office Leasing',
    'Healthcare & Employee Benefits',
    'Manufacturing & Quality Control',
    'Retail Promotions & E-commerce',
    'Community Notices & Public Services',
    'Science & Technology in Daily Life',
    'Company Policy & Compliance',
  ],
  IELTS: [
    'Artificial Intelligence & Society',
    'Everyday Communication & Interpersonal Skills',
    'Urban Navigation, Maps & Public Transport',
    'Healthy Lifestyle, Nutrition & Fitness',
    'Modern Science & Breakthrough Discoveries',
    'Mental Health & Mindfulness',
    'Climate Change & Renewable Energy',
    'Urbanization & Architecture',
    'Psychology & Human Memory',
    'Marine Biology & Conservation',
    'Ancient History & Archaeology',
    'Public Health & Preventive Medicine',
    'Education & Language Acquisition',
    'Behavioral Economics & Consumer Habits',
    'Space Exploration & Astronomy',
    'Sustainable Agriculture & Food Security',
    'Neuroscience & Sleep Research',
    'Cultural Heritage & Globalization',
    'Hobbies, Leisure & Daily Routines',
    'Robotics & Future of Work',
  ],
}

export const ReadingGeneratorModal: React.FC<ReadingGeneratorModalProps> = ({
  open,
  onClose,
  onGenerated,
}) => {
  const { token } = theme.useToken()
  const { message } = App.useApp()
  const [examType, setExamType] = useState<ReadingExamType>('TOEIC')
  const [format, setFormat] = useState<string>(TOEIC_FORMATS[0].value)
  const [level, setLevel] = useState<string>('600-750')
  const [topic, setTopic] = useState<string>('Business Email & Office Memo')
  const [questionCount, setQuestionCount] = useState<number>(5)
  const [useCustomPassage, setUseCustomPassage] = useState<boolean>(false)
  const [customPassage, setCustomPassage] = useState<string>('')
  const [isGenerating, setIsGenerating] = useState<boolean>(false)
  const [isMinimized, setIsMinimized] = useState<boolean>(false)
  const abortControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (examType === 'TOEIC') {
      setFormat(TOEIC_FORMATS[0].value)
      setLevel('600-750')
      setTopic(QUICK_TOPICS.TOEIC[0])
      setQuestionCount(5)
    } else {
      setFormat(IELTS_FORMATS[0].value)
      setLevel('Band 6.5-7.5')
      setTopic(QUICK_TOPICS.IELTS[0])
      setQuestionCount(6)
    }
  }, [examType])

  const handleGenerate = async () => {
    if (!useCustomPassage && !topic.trim()) {
      message.warning('Vui lòng nhập chủ đề bài đọc')
      return
    }
    if (useCustomPassage && customPassage.trim().length < 40) {
      message.warning('Vui lòng nhập đoạn văn dài ít nhất 40 ký tự')
      return
    }

    const controller = new AbortController()
    abortControllerRef.current = controller
    setIsGenerating(true)

    try {
      const test = await generateReadingTest({
        examType,
        topic: topic.trim() || 'Custom Passage',
        level,
        format,
        questionCount,
        customPassage: useCustomPassage ? customPassage : undefined,
      })
      if (controller.signal.aborted) return
      message.success(`Đã tạo bài đọc ${examType} với ${test.questions.length} câu hỏi!`)
      onGenerated(test)
      onClose()
    } catch (err: any) {
      if (!controller.signal.aborted) {
        message.error(err?.message || 'Không thể tạo bài đọc, vui lòng thử lại')
      }
    } finally {
      setIsGenerating(false)
      setIsMinimized(false)
      abortControllerRef.current = null
    }
  }

  const handleAbortGeneration = () => {
    abortControllerRef.current?.abort()
    setIsGenerating(false)
    setIsMinimized(false)
    abortControllerRef.current = null
    message.info('Đã hủy quá trình tạo bài đọc AI')
  }

  const handleCancelModal = () => {
    if (isGenerating) {
      setIsMinimized(true)
      return
    }
    onClose()
  }

  return (
    <>
      <Modal
        open={open && !isMinimized}
        onCancel={handleCancelModal}
        width={680}
        title={
          <div className='flex items-center justify-between pr-8'>
            <Space>
              <RobotOutlined style={{ color: token.colorPrimary }} />
              <span>Tạo bài đọc & Bộ câu hỏi bằng AI</span>
            </Space>
            {isGenerating && (
              <Button
                size='small'
                type='text'
                icon={<MinusOutlined />}
                onClick={() => setIsMinimized(true)}
              >
                Thu nhỏ
              </Button>
            )}
          </div>
        }
        footer={[
          isGenerating ? (
            <Button key='minimize' icon={<MinusOutlined />} onClick={() => setIsMinimized(true)}>
              Thu nhỏ
            </Button>
          ) : null,
          <Button
            key='cancel'
            danger={isGenerating}
            onClick={isGenerating ? handleAbortGeneration : onClose}
          >
            {isGenerating ? 'Hủy tạo đề' : 'Đóng'}
          </Button>,
          <Button
            key='submit'
            type='primary'
            icon={<ThunderboltOutlined />}
            loading={isGenerating}
            onClick={handleGenerate}
          >
            {isGenerating ? 'Đang tạo bài đọc & câu hỏi...' : 'Tạo đề ngay'}
          </Button>,
        ]}
      >
        <Space direction='vertical' size='middle' style={{ width: '100%' }}>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>
              Dạng đề thi
            </Text>
            <Segmented
              block
              size='large'
              disabled={isGenerating}
              value={examType}
              onChange={(val) => setExamType(val as ReadingExamType)}
              options={[
                { label: 'TOEIC Reading (Part 6 + 7)', value: 'TOEIC' },
                { label: 'IELTS Reading', value: 'IELTS' },
              ]}
            />
          </div>

          <Row gutter={[12, 12]}>
            <Col xs={24} sm={10}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>
                Cấu trúc bài đọc
              </Text>
              <Select
                disabled={isGenerating}
                style={{ width: '100%' }}
                value={format}
                onChange={setFormat}
                options={examType === 'TOEIC' ? TOEIC_FORMATS : IELTS_FORMATS}
              />
            </Col>

            <Col xs={16} sm={9}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>
                Trình độ mục tiêu
              </Text>
              <Select
                disabled={isGenerating}
                style={{ width: '100%' }}
                value={level}
                onChange={setLevel}
                options={examType === 'TOEIC' ? TOEIC_LEVELS : IELTS_LEVELS}
              />
            </Col>

            <Col xs={8} sm={5}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>
                Số câu hỏi
              </Text>
              <InputNumber
                disabled={isGenerating}
                min={3}
                max={12}
                value={questionCount}
                onChange={(val) => setQuestionCount(Number(val) || 5)}
                style={{ width: '100%' }}
              />
            </Col>
          </Row>

          <div>
            <Space style={{ marginBottom: 6 }}>
              <Switch
                disabled={isGenerating}
                checked={useCustomPassage}
                onChange={setUseCustomPassage}
                size='small'
              />
              <Text strong>Tự nhập bài đọc có sẵn (AI chỉ tạo bộ câu hỏi)</Text>
            </Space>

            {useCustomPassage ? (
              <TextArea
                disabled={isGenerating}
                rows={6}
                value={customPassage}
                onChange={(e) => setCustomPassage(e.target.value)}
                placeholder='Dán đoạn văn tiếng Anh bạn muốn luyện tập vào đây...'
              />
            ) : (
              <Space direction='vertical' size='small' style={{ width: '100%' }}>
                <Input
                  disabled={isGenerating}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder='Nhập chủ đề bài đọc (VD: Remote work trends, E-commerce...)'
                />
                <Space wrap size={[4, 6]}>
                  <Text type='secondary' style={{ fontSize: 12 }}>
                    Gợi ý:
                  </Text>
                  {QUICK_TOPICS[examType].map((t) => (
                    <Tag
                      key={t}
                      color={topic === t ? 'blue' : 'default'}
                      style={{ cursor: isGenerating ? 'not-allowed' : 'pointer' }}
                      onClick={() => !isGenerating && setTopic(t)}
                    >
                      {t}
                    </Tag>
                  ))}
                </Space>
              </Space>
            )}
          </div>
        </Space>
      </Modal>

      {isGenerating && isMinimized && (
        <div
          style={{
            position: 'fixed',
            right: 24,
            bottom: 24,
            width: 340,
            maxWidth: 'calc(100vw - 32px)',
            zIndex: 1050,
            background: token.colorBgElevated,
            border: `1px solid ${token.colorPrimaryBorder}`,
            borderRadius: token.borderRadiusLG,
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.18)',
            padding: '12px 16px',
          }}
        >
          <div className='flex items-center justify-between gap-2 mb-1.5'>
            <Space size={8}>
              <LoadingOutlined style={{ color: token.colorPrimary }} />
              <Text strong style={{ fontSize: 13 }}>
                Đang tạo bài đọc {examType} AI...
              </Text>
            </Space>
            <Space size={4}>
              <Button
                size='small'
                type='text'
                icon={<ExpandAltOutlined />}
                title='Mở rộng modal'
                onClick={() => setIsMinimized(false)}
              />
              <Button
                size='small'
                type='text'
                danger
                icon={<CloseOutlined />}
                title='Hủy tạo đề'
                onClick={handleAbortGeneration}
              />
            </Space>
          </div>
          <Text
            type='secondary'
            ellipsis
            style={{ fontSize: 12, display: 'block', marginBottom: 6 }}
          >
            {format} · {questionCount} câu ({useCustomPassage ? 'Đoạn văn tự nhập' : topic})
          </Text>
          <Progress percent={70} size='small' status='active' showInfo={false} />
        </div>
      )}
    </>
  )
}
