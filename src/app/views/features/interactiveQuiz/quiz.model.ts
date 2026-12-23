export type QuizQuestionType = 'multiple-choice' | 'fill-blank' | 'word-order'

export interface IQuizQuestion {
  id: string
  type: QuizQuestionType
  /**
   * The question text.
   * - multiple-choice: the question itself
   * - fill-blank: a sentence that contains the gap "____"
   * - word-order: the instruction (the Vietnamese hint lives in `translationVi`)
   */
  prompt: string
  /** multiple-choice only. */
  options?: string[]
  /** multiple-choice only: index of the correct entry in `options`. */
  answerIndex?: number
  /**
   * fill-blank: every accepted answer, the first one is the canonical answer.
   * word-order: every accepted sentence, the first one is the canonical sentence.
   */
  answers?: string[]
  /** Why the answer is correct (English). */
  explanation: string
  /** Why the answer is correct (Vietnamese). */
  explanationVi: string
  /** Vietnamese translation of the question / the completed sentence. */
  translationVi: string
}

export interface IQuizAnswer {
  questionId: string
  /** multiple-choice: option text, fill-blank: typed text, word-order: the built sentence. */
  value: string
  isCorrect: boolean
}

export type QuizSource = { kind: 'quick' } | { kind: 'custom'; topic: string }
