import { BulbFilled } from '@ant-design/icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { QUIZ_SETTING } from './quiz.constant'
import { buildOrderTiles, checkQuizAnswer, getCorrectAnswerText, prepareQuiz } from './quiz.helper'
import { IQuizAnswer, IQuizQuestion, QuizSource } from './quiz.model'
import { generateQuiz } from './quiz.service'
import {
  clearQuizHistory,
  fetchLatestQuizFromFirebase,
  loadQuizProgress,
  saveQuizHistoryEntry,
  saveQuizProgress,
  saveQuizToFirebase,
} from './quiz.storage'
import { CustomTopicForm } from './CustomTopicForm'
import { Feedback } from './Feedback'
import { QuestionView } from './QuestionView'
import { QuizResult } from './QuizResult'
import styles from './interactiveQuiz.module.scss'
import { useSelector } from '@/core/hooks'

const FALLBACK_ERROR = 'Could not generate the quiz. Please try again in a moment.'

/**
 * The AI core throws readable messages (missing key, rate limit...). A raw SDK error body
 * (JSON) or a very long text is not something to show to a learner.
 */
const getErrorMessage = (err: unknown) => {
  const message = err instanceof Error ? err.message.trim() : ''
  if (!message || message.length > 300 || /^[{[]/.test(message)) return FALLBACK_ERROR
  return message
}

/** The tiles a submitted word-order answer was built from, so it can be drawn again. */
const toPickedTiles = (tiles: string[], sentence: string): number[] => {
  const used = new Set<number>()
  const picked: number[] = []
  for (const word of sentence.split(' ')) {
    const tileIndex = tiles.findIndex((tile, i) => tile === word && !used.has(i))
    if (tileIndex < 0) continue
    used.add(tileIndex)
    picked.push(tileIndex)
  }
  return picked
}

export const InteractiveQuiz: React.FC = () => {
  // The quiz that was in progress on this device, read once: a reload continues from there.
  const [restored] = useState(loadQuizProgress)
  const uid = useSelector((state) => state.auth.user?.uid)
  const configuration = useSelector((state) => state.auth.user?.configuration)

  const [questions, setQuestions] = useState<IQuizQuestion[]>(() => restored?.questions ?? [])
  const [source, setSource] = useState<QuizSource>(restored?.source ?? { kind: 'quick' })
  const [index, setIndex] = useState(restored?.index ?? 0)
  const [answers, setAnswers] = useState<Record<string, IQuizAnswer>>(restored?.answers ?? {})
  const [value, setValue] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [finished, setFinished] = useState(restored?.finished ?? false)

  const [topicOpen, setTopicOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [loadingInitial, setLoadingInitial] = useState(false)
  const [error, setError] = useState('')
  // The last request the learner sent, offered again by "New Quiz" on the result screen.
  const [lastTopic, setLastTopic] = useState(restored?.lastTopic ?? '')
  // Firestore id of the quiz on screen (null: not saved).
  const [quizId, setQuizId] = useState<string | null>(restored?.quizId ?? null)

  // `generateQuiz` cannot be aborted: a result only counts while its request id is the latest one.
  const requestId = useRef(0)
  const quizVersion = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const actionRef = useRef<HTMLButtonElement>(null)
  const hasInteracted = useRef(false)

  const question = questions[index]
  const answer = question ? answers[question.id] : undefined
  const submitted = !!answer

  const tiles = useMemo(
    () =>
      Object.fromEntries(
        questions.filter((q) => q.type === 'word-order').map((q) => [q.id, buildOrderTiles(q)]),
      ),
    [questions],
  )
  const questionTiles = (question && tiles[question.id]) || []

  // A submitted question shows the answer that was given, also after a reload.
  const shownValue = answer ? answer.value : value
  const shownPicked =
    answer && question?.type === 'word-order' ? toPickedTiles(questionTiles, answer.value) : picked

  // Ignore a pending AI request when the component goes away.
  useEffect(() => {
    return () => {
      requestId.current += 1
    }
  }, [])

  // Load the saved quiz list from Firestore on initialization when there is no local quiz yet.
  useEffect(() => {
    if (!uid || questions.length > 0) return

    let cancelled = false
    setLoadingInitial(true)
    fetchLatestQuizFromFirebase()
      .then((remoteQuiz) => {
        if (cancelled || !remoteQuiz || remoteQuiz.questions.length === 0) return
        setQuestions(prepareQuiz(remoteQuiz.questions))
        setSource(
          remoteQuiz.topic ? { kind: 'custom', topic: remoteQuiz.topic } : { kind: 'quick' },
        )
        setLastTopic(remoteQuiz.topic || '')
        setQuizId(remoteQuiz.id)
        setIndex(0)
        setAnswers({})
        setValue('')
        setPicked([])
        setFinished(false)
      })
      .finally(() => {
        if (!cancelled) setLoadingInitial(false)
      })

    return () => {
      cancelled = true
    }
  }, [uid])

  // Remember where the learner is after every submit and every move, on this device only.
  useEffect(() => {
    saveQuizProgress({ questions, source, index, answers, finished, quizId, lastTopic })
  }, [questions, source, index, answers, finished, quizId, lastTopic])

  // Keep the keyboard flow going: type -> Enter -> Enter for the next question -> type...
  useEffect(() => {
    if (submitted) actionRef.current?.focus()
  }, [submitted])

  useEffect(() => {
    if (hasInteracted.current && !finished) inputRef.current?.focus()
  }, [index, finished])

  const canSubmit = (() => {
    if (!question || submitted) return false
    if (question.type === 'multiple-choice') return value !== ''
    if (question.type === 'fill-blank') return value.trim() !== ''
    return picked.length === questionTiles.length && questionTiles.length > 0
  })()

  const startQuiz = (next: IQuizQuestion[], nextSource: QuizSource) => {
    setQuestions(next)
    setSource(nextSource)
    setIndex(0)
    setAnswers({})
    setValue('')
    setPicked([])
    setFinished(false)
    setTopicOpen(false)
    setError('')
  }

  const submit = () => {
    if (!canSubmit) return

    const given =
      question.type === 'word-order' ? picked.map((i) => questionTiles[i]).join(' ') : value

    const isCorrect = checkQuizAnswer(question, given)

    hasInteracted.current = true
    setAnswers((prev) => ({
      ...prev,
      [question.id]: { questionId: question.id, value: given, isCorrect },
    }))

    // Every submitted answer is one history record, on this device and in Firestore.
    saveQuizHistoryEntry({
      quizId,
      topic: source.kind === 'custom' ? source.topic : '',
      questionId: question.id,
      questionIndex: index,
      type: question.type,
      prompt: question.prompt,
      value: given,
      correctAnswer: getCorrectAnswerText(question),
      isCorrect,
    })
  }

  const next = () => {
    if (index >= questions.length - 1) {
      setFinished(true)
      return
    }
    setIndex(index + 1)
    setValue('')
    setPicked([])
  }

  const retry = () => {
    // The form is closed by a new quiz: a request that is still running must not replace it later.
    requestId.current += 1
    setGenerating(false)
    startQuiz(prepareQuiz(questions), source)
  }

  const generate = async (topic: string) => {
    const id = ++requestId.current

    setGenerating(true)
    setError('')
    setLastTopic(topic)

    try {
      const generated = await generateQuiz({
        topic,
        count: configuration?.numberOfInteractiveQuiz,
        types: QUIZ_SETTING.types,
      })
      if (id !== requestId.current) return

      const valid = generated.slice(0, configuration?.numberOfInteractiveQuiz)
      if (!valid.length) {
        setError('The AI could not build a usable quiz from that. Try rephrasing your request.')
        return
      }

      // A new quiz starts a new history on this device.
      clearQuizHistory()
      startQuiz(prepareQuiz(valid), { kind: 'custom', topic })

      // Keep the generated quiz in Firestore. The quiz does not wait for it.
      const version = ++quizVersion.current
      setQuizId(null)
      saveQuizToFirebase(topic, valid).then((savedId) => {
        if (version === quizVersion.current) setQuizId(savedId)
      })
    } catch (err) {
      if (id !== requestId.current) return
      setError(getErrorMessage(err))
    } finally {
      if (id === requestId.current) setGenerating(false)
    }
  }

  const progressDone = finished ? questions.length : index + (submitted ? 1 : 0)
  const progressPercent = questions.length ? (progressDone / questions.length) * 100 : 0

  const topicForm = topicOpen && (
    <CustomTopicForm
      loading={generating}
      error={error}
      initialTopic={finished ? lastTopic : ''}
      onSubmit={generate}
    />
  )

  return (
    <section className={styles.quiz} aria-label='Interactive Quiz'>
      {questions.length > 0 && (
        <div
          className={styles.progress}
          role='progressbar'
          aria-label='Quiz progress'
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={progressDone}
        >
          <div className={styles.progressBar} style={{ width: `${progressPercent}%` }} />
        </div>
      )}

      {!finished && !question && !loadingInitial && (
        <>
          <div className={styles.result}>
            <h3 className={styles.resultTitle}>No quiz yet</h3>
            <p className={styles.resultText}>
              Describe what you want to practise and the AI will write{' '}
              {configuration?.numberOfInteractiveQuiz} questions for you.
            </p>
          </div>
          <CustomTopicForm
            loading={generating}
            error={error}
            initialTopic={lastTopic}
            autoFocus={false}
            onSubmit={generate}
          />
        </>
      )}

      {!finished && !question && loadingInitial && (
        <div className={styles.result}>
          <p className={styles.resultText}>Loading your saved quiz...</p>
        </div>
      )}

      {finished ? (
        <>
          <QuizResult
            questions={questions}
            answers={answers}
            onRetry={retry}
            onNew={() => setTopicOpen(true)}
          />
          {topicForm}
        </>
      ) : (
        question && (
          <>
            <div className={styles.meta}>
              <span className={styles.metaCount}>
                Question {index + 1} of {questions.length}
              </span>
            </div>

            <div className={styles.body} key={question.id}>
              <QuestionView
                question={question}
                tiles={questionTiles}
                value={shownValue}
                picked={shownPicked}
                submitted={submitted}
                isCorrect={!!answer?.isCorrect}
                inputRef={inputRef}
                onChange={setValue}
                onPick={(tileIndex) => setPicked((prev) => [...prev, tileIndex])}
                onUnpick={(position) => setPicked((prev) => prev.filter((_, i) => i !== position))}
                onEnter={submit}
              />
            </div>

            {answer && <Feedback question={question} answer={answer} />}

            <div className={styles.footer}>
              <button
                type='button'
                className={styles.topicToggle}
                aria-expanded={topicOpen}
                disabled={generating}
                onClick={() => setTopicOpen((open) => !open)}
              >
                <BulbFilled className={styles.bulb} />
                Custom Topic
              </button>

              <button
                ref={actionRef}
                type='button'
                className={styles.primaryBtn}
                disabled={submitted ? false : !canSubmit}
                onClick={submitted ? next : submit}
              >
                {!submitted
                  ? 'Submit Answer'
                  : index >= questions.length - 1
                    ? 'See Results'
                    : 'Next Question'}
              </button>
            </div>

            {topicForm}
          </>
        )
      )}
    </section>
  )
}
