import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons'
import clsx from 'clsx'
import { RefObject } from 'react'
import { getBlankLabel, getBlankWordLengths, QUIZ_GAP } from './quiz.helper'
import { IQuizQuestion } from './quiz.model'
import styles from './interactiveQuiz.module.scss'

interface IProps {
  question: IQuizQuestion
  /** Shuffled words of a word-order question. */
  tiles: string[]
  /** multiple-choice: selected option text, fill-blank: typed text. */
  value: string
  /** word-order: indexes into `tiles`, in the order the learner picked them. */
  picked: number[]
  submitted: boolean
  isCorrect: boolean
  inputRef: RefObject<HTMLInputElement>
  onChange: (value: string) => void
  onPick: (tileIndex: number) => void
  onUnpick: (position: number) => void
  onEnter: () => void
}

const promptId = 'emr-quiz-prompt'

export const QuestionView: React.FC<IProps> = ({
  question,
  tiles,
  value,
  picked,
  submitted,
  isCorrect,
  inputRef,
  onChange,
  onPick,
  onUnpick,
  onEnter,
}) => {
  if (question.type === 'multiple-choice') {
    const options = question.options ?? []

    return (
      <>
        <h3 id={promptId} className={styles.prompt}>
          {question.prompt}
        </h3>

        <div role='radiogroup' aria-labelledby={promptId} className={styles.options}>
          {options.map((option, i) => {
            const selected = value === option
            const isAnswer = submitted && i === question.answerIndex
            const isWrongPick = submitted && selected && !isAnswer

            return (
              <button
                key={option}
                type='button'
                role='radio'
                aria-checked={selected}
                disabled={submitted}
                className={clsx(
                  styles.option,
                  selected && !submitted && styles.optionSelected,
                  isAnswer && styles.optionCorrect,
                  isWrongPick && styles.optionWrong,
                  submitted && !isAnswer && !isWrongPick && styles.optionDim,
                )}
                onClick={() => onChange(option)}
              >
                <span className={styles.optionText}>
                  {String.fromCharCode(65 + i)}. {option}
                </span>
                {isAnswer && (
                  <CheckCircleFilled className={clsx(styles.optionMark, styles.markCorrect)} />
                )}
                {isWrongPick && (
                  <CloseCircleFilled className={clsx(styles.optionMark, styles.markWrong)} />
                )}
              </button>
            )
          })}
        </div>
      </>
    )
  }

  if (question.type === 'fill-blank') {
    const gapAt = question.prompt.indexOf(QUIZ_GAP)
    const before = gapAt >= 0 ? question.prompt.slice(0, gapAt) : question.prompt
    const after = gapAt >= 0 ? question.prompt.slice(gapAt + QUIZ_GAP.length) : ''
    const answer = question.answers?.[0] ?? ''
    // The dashes only tell how many letters the answer has: typing does not fill them in.
    const words = getBlankWordLengths(answer)

    return (
      <>
        <h3 id={promptId} className={styles.prompt}>
          {before}
          <span
            role='img'
            aria-label={getBlankLabel(answer)}
            className={clsx(
              styles.gap,
              submitted && (isCorrect ? styles.gapCorrect : styles.gapWrong),
            )}
          >
            {words.length === 0
              ? QUIZ_GAP
              : words.map((length, w) => (
                  <span key={w} className={styles.gapWord}>
                    {Array.from({ length }, (_, c) => (
                      <span key={c} className={styles.gapCell}>
                        _
                      </span>
                    ))}
                  </span>
                ))}
          </span>
          {after}
        </h3>

        <input
          ref={inputRef}
          type='text'
          className={clsx(
            styles.input,
            submitted && (isCorrect ? styles.inputCorrect : styles.inputWrong),
          )}
          value={value}
          disabled={submitted}
          placeholder='Type the missing word(s)'
          aria-labelledby={promptId}
          autoComplete='off'
          autoCapitalize='off'
          spellCheck={false}
          maxLength={80}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              onEnter()
            }
          }}
        />
      </>
    )
  }

  return (
    <>
      <h3 id={promptId} className={styles.prompt}>
        {question.prompt}
      </h3>
      {question.translationVi && <p className={styles.hint}>Nghĩa: {question.translationVi}</p>}

      <div
        className={clsx(
          styles.orderZone,
          submitted && (isCorrect ? styles.orderZoneCorrect : styles.orderZoneWrong),
        )}
        aria-label='Your sentence'
      >
        {picked.length === 0 && (
          <span className={styles.orderPlaceholder}>Tap the words below to build the sentence</span>
        )}
        {picked.map((tileIndex, position) => (
          <button
            key={tileIndex}
            type='button'
            disabled={submitted}
            className={clsx(styles.tile, styles.tilePicked)}
            onClick={() => onUnpick(position)}
          >
            {tiles[tileIndex]}
          </button>
        ))}
      </div>

      {!submitted && (
        <div className={styles.tilePool}>
          {tiles.map((tile, i) => {
            const used = picked.includes(i)
            return (
              <button
                key={i}
                type='button'
                disabled={used}
                className={clsx(styles.tile, used && styles.tileUsed)}
                onClick={() => onPick(i)}
              >
                {tile}
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}
