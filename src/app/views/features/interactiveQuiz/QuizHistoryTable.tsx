import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Empty, Flex, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import moment from 'moment'
import { useCallback, useEffect, useRef, useState } from 'react'
import { appSetting } from '@/config/appConfig'
import { Widget } from '@/views/features/widget/Widget'
import { QuizQuestionType } from './quiz.model'
import { fetchQuizHistory, IQuizHistoryEntry } from './quiz.storage'

const PAGE_SIZE = 10

const typeLabels: Record<QuizQuestionType, string> = {
  'multiple-choice': 'Multiple choice',
  'fill-blank': 'Fill in the blank',
  'word-order': 'Word order',
}

const columns: ColumnsType<IQuizHistoryEntry> = [
  {
    title: 'Time',
    dataIndex: 'answeredAt',
    width: 140,
    render: (answeredAt: number) =>
      answeredAt ? moment(answeredAt).format(appSetting.dateTimeFormat) : '-',
  },
  {
    title: 'Topic',
    dataIndex: 'topic',
    width: 160,
    ellipsis: true,
    render: (topic: string) => topic || '-',
  },
  {
    title: 'Type',
    dataIndex: 'type',
    width: 130,
    render: (type: QuizQuestionType) => typeLabels[type] ?? type,
  },
  {
    title: 'Question',
    dataIndex: 'prompt',
    width: 320,
    render: (prompt: string, record) => (
      <>
        <Typography.Text type='secondary'>{record.questionIndex + 1}. </Typography.Text>
        {prompt}
      </>
    ),
  },
  { title: 'Your answer', dataIndex: 'value', width: 150, render: (value: string) => value || '-' },
  { title: 'Correct answer', dataIndex: 'correctAnswer', width: 150 },
  {
    title: 'Result',
    dataIndex: 'isCorrect',
    width: 90,
    filters: [
      { text: 'Correct', value: true },
      { text: 'Wrong', value: false },
    ],
    onFilter: (value, record) => record.isCorrect === value,
    render: (isCorrect: boolean) => (
      <Tag color={isCorrect ? 'success' : 'error'}>{isCorrect ? 'Correct' : 'Wrong'}</Tag>
    ),
  },
]

/** Every answer the learner submitted in the Interactive Quiz, newest first. */
export const QuizHistoryTable: React.FC = () => {
  const [entries, setEntries] = useState<IQuizHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Only the latest request may update the table.
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError('')

    try {
      const history = await fetchQuizHistory()
      if (id === requestId.current) setEntries(history)
    } catch (err) {
      if (id !== requestId.current) return
      console.warn('[InteractiveQuiz] Could not load the history:', err)
      setError('Could not load the quiz history. Please try again.')
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    return () => {
      requestId.current += 1
    }
  }, [load])

  const correct = entries.filter((entry) => entry.isCorrect).length

  return (
    <Widget title='Interactive Quiz History'>
      <Flex align='center' justify='space-between' wrap='wrap' gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type='secondary'>
          {entries.length
            ? `${entries.length} answers, ${correct} correct (${Math.round((correct / entries.length) * 100)}%)`
            : 'Answers you submit in the Interactive Quiz show up here.'}
        </Typography.Text>

        <Button size='small' icon={<ReloadOutlined />} loading={loading} onClick={load}>
          Reload
        </Button>
      </Flex>

      {error && <Alert type='error' showIcon message={error} style={{ marginBottom: 12 }} />}

      <Table<IQuizHistoryEntry>
        rowKey='id'
        size='small'
        loading={loading}
        columns={columns}
        dataSource={entries}
        scroll={{ x: 1140 }}
        pagination={{ pageSize: PAGE_SIZE, hideOnSinglePage: true, showSizeChanger: false }}
        locale={{
          emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No answers yet' />,
        }}
      />
    </Widget>
  )
}
