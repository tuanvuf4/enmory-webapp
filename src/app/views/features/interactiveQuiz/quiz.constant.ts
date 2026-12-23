import { QuizQuestionType } from './quiz.model'

export const QUIZ_SETTING = {
  /** Questions per quiz. */
  size: 20,
  /** Max characters of the Custom Topic request. */
  topicMaxLength: 200,
  /** Question types the AI is asked to mix. */
  types: ['multiple-choice', 'fill-blank', 'word-order'] as QuizQuestionType[],
}
