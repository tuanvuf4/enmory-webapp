import { LoadingOutlined } from '@ant-design/icons'
import clsx from 'clsx'
import { FormEvent, useState } from 'react'
import { QUIZ_SETTING } from './quiz.constant'
import styles from './interactiveQuiz.module.scss'
import { useSelector } from '@/core/hooks'

interface IProps {
  loading: boolean
  /** Message from the last failed request. */
  error?: string
  /** Text the input starts with, e.g. the learner's last request. */
  initialTopic?: string
  /** Focus the input when the form shows up. Off when the form is there from the start. */
  autoFocus?: boolean
  onSubmit: (topic: string) => void
}

/** One input and one button. Used both below the quiz and on the result screen. */
export const CustomTopicForm: React.FC<IProps> = ({
  loading,
  error,
  initialTopic = '',
  autoFocus = true,
  onSubmit,
}) => {
  const [topic, setTopic] = useState(initialTopic)
  const [touched, setTouched] = useState(false)

  const configuration = useSelector((state) => state.auth.user?.configuration)

  const trimmed = topic.trim()
  const message = (touched && !trimmed ? 'Please describe the quiz you want.' : error) || undefined

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (loading) return
    setTouched(true)
    if (trimmed) onSubmit(trimmed)
  }

  return (
    <form className={styles.topicForm} onSubmit={submit} noValidate>
      <label htmlFor='emr-quiz-topic' className={styles.srOnly}>
        Describe the quiz you want to practise
      </label>

      <div className={styles.topicRow}>
        <input
          id='emr-quiz-topic'
          type='text'
          className={clsx(styles.input, styles.topicInput)}
          value={topic}
          disabled={loading}
          autoFocus={autoFocus}
          maxLength={QUIZ_SETTING.topicMaxLength}
          placeholder='e.g. tạo bộ câu hỏi mệnh đề quan hệ'
          autoComplete='off'
          aria-invalid={!!message}
          aria-describedby='emr-quiz-topic-msg'
          onChange={(e) => setTopic(e.target.value)}
        />

        <button
          type='submit'
          className={clsx(styles.primaryBtn, styles.topicBtn)}
          disabled={loading}
        >
          {loading ? (
            <>
              <LoadingOutlined spin /> Generating…
            </>
          ) : (
            'Generate'
          )}
        </button>
      </div>

      <p
        id='emr-quiz-topic-msg'
        role={message ? 'alert' : undefined}
        className={message ? styles.topicError : styles.topicHint}
      >
        {message ??
          (loading
            ? `The AI is writing your ${configuration?.numberOfInteractiveQuiz} questions, this can take up to a minute.`
            : 'Any topic works: grammar points, phrasal verbs, TOEIC vocabulary, a level such as B2…')}
      </p>
    </form>
  )
}
