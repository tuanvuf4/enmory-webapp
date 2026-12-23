import clsx from 'clsx'
import { IQuizAnswer, IQuizQuestion } from './quiz.model'
import styles from './interactiveQuiz.module.scss'

interface IProps {
  questions: IQuizQuestion[]
  answers: Record<string, IQuizAnswer>
  onRetry: () => void
  onNew: () => void
}

const RING_RADIUS = 58
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

const getMessage = (percent: number) => {
  if (percent >= 90) return 'Excellent work!'
  if (percent >= 70) return 'Great job!'
  if (percent >= 50) return 'Good effort, keep going!'
  return 'Keep practising, you will get there!'
}

export const QuizResult: React.FC<IProps> = ({ questions, answers, onRetry, onNew }) => {
  const total = questions.length
  const correct = questions.filter((q) => answers[q.id]?.isCorrect).length
  const percent = total ? Math.round((correct / total) * 100) : 0

  return (
    <div className={styles.result}>
      <div className={styles.scoreRing} role='img' aria-label={`Score: ${correct} out of ${total}`}>
        <svg className={styles.scoreSvg} viewBox='0 0 132 132' aria-hidden='true'>
          <circle className={styles.scoreTrack} cx='66' cy='66' r={RING_RADIUS} />
          <circle
            className={styles.scoreArc}
            cx='66'
            cy='66'
            r={RING_RADIUS}
            strokeDasharray={`${(percent / 100) * RING_LENGTH} ${RING_LENGTH}`}
          />
        </svg>
        <div className={styles.scoreInner}>
          <span className={styles.scoreValue}>
            {correct}/{total}
          </span>
          <span className={styles.scoreLabel}>{percent}%</span>
        </div>
      </div>

      <h3 className={styles.resultTitle}>{getMessage(percent)}</h3>
      <p className={styles.resultText}>What would you like to do next?</p>

      <div className={styles.dots} aria-hidden='true'>
        {questions.map((q, i) => (
          <span
            key={q.id}
            className={clsx(
              styles.dot,
              answers[q.id]?.isCorrect ? styles.dotCorrect : styles.dotWrong,
            )}
          >
            {i + 1}
          </span>
        ))}
      </div>

      <div className={styles.actions}>
        <button type='button' className={styles.secondaryBtn} onClick={onRetry}>
          Try Again
        </button>
        <button type='button' className={styles.primaryBtn} onClick={onNew}>
          New Quiz
        </button>
      </div>
    </div>
  )
}
