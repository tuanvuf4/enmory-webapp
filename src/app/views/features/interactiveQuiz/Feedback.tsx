import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons'
import clsx from 'clsx'
import { fillGap, getCorrectAnswerText } from './quiz.helper'
import { IQuizAnswer, IQuizQuestion } from './quiz.model'
import styles from './interactiveQuiz.module.scss'

interface IProps {
  question: IQuizQuestion
  answer: IQuizAnswer
}

/** Shown right after the learner submits: the answer, why, and the Vietnamese translation. */
export const Feedback: React.FC<IProps> = ({ question, answer }) => {
  const correctText = getCorrectAnswerText(question)
  const fullAnswer =
    question.type === 'fill-blank' ? fillGap(question.prompt, correctText) : correctText
  const alsoAccepted = question.type === 'multiple-choice' ? [] : (question.answers ?? []).slice(1)

  return (
    <div
      role='status'
      aria-live='polite'
      className={clsx(
        styles.feedback,
        answer.isCorrect ? styles.feedbackCorrect : styles.feedbackWrong,
      )}
    >
      <h4
        className={clsx(
          styles.feedbackTitle,
          answer.isCorrect ? styles.feedbackTitleCorrect : styles.feedbackTitleWrong,
        )}
      >
        {answer.isCorrect ? <CheckCircleFilled /> : <CloseCircleFilled />}{' '}
        {answer.isCorrect ? 'Correct!' : 'Not quite'}
      </h4>

      <p className={styles.feedbackRow}>
        <span className={styles.feedbackLabel}>Answer</span>
        {fullAnswer}
        {alsoAccepted.length > 0 && (
          <span className={styles.feedbackMuted}> (also accepted: {alsoAccepted.join(', ')})</span>
        )}
      </p>

      {(question.explanation || question.explanationVi) && (
        <p className={styles.feedbackRow}>
          <span className={styles.feedbackLabel}>Explanation / Giải thích</span>
          {question.explanation}
          {question.explanation && question.explanationVi && <br />}
          {question.explanationVi}
        </p>
      )}

      {question.translationVi && (
        <p className={styles.feedbackRow}>
          <span className={styles.feedbackLabel}>Dịch nghĩa</span>
          {question.translationVi}
        </p>
      )}
    </div>
  )
}
