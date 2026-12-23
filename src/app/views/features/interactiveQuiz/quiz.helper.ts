import { IQuizQuestion, QuizQuestionType } from './quiz.model'

export const QUIZ_GAP = '____'

const MAX_OPTIONS = 6
const MIN_ORDER_WORDS = 3
const MAX_ORDER_WORDS = 16

/** Fisher-Yates, returns a new array. */
export const shuffle = <T>(list: readonly T[]): T[] => {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Lower-case, unify quotes, drop punctuation at the edges and collapse white space. */
export const normalizeAnswer = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export const checkQuizAnswer = (question: IQuizQuestion, value: string): boolean => {
  if (question.type === 'multiple-choice') {
    const correct = question.options?.[question.answerIndex ?? -1]
    return correct !== undefined && value === correct
  }

  const given = normalizeAnswer(value)
  if (!given) return false
  return (question.answers ?? []).some((answer) => normalizeAnswer(answer) === given)
}

/** What to show as "the right answer" once the learner has submitted. */
export const getCorrectAnswerText = (question: IQuizQuestion): string => {
  if (question.type === 'multiple-choice') {
    return question.options?.[question.answerIndex ?? -1] ?? ''
  }
  return question.answers?.[0] ?? ''
}

/** Puts the canonical answer into the gap so the whole sentence can be read back. */
export const fillGap = (prompt: string, answer: string) => prompt.replace(/_{2,}/, answer)

const isBlankChar = (char: string) => /[\p{L}\p{N}]/u.test(char)

/** Letters and digits per word of the answer. Spaces and punctuation are not counted. */
export const getBlankWordLengths = (answer: string): number[] =>
  answer
    .split(/\s+/)
    .map((word) => Array.from(word).filter(isBlankChar).length)
    .filter((length) => length > 0)

/** Short description of the blank for screen readers, because the dashes are only visual. */
export const getBlankLabel = (answer: string): string => {
  const lengths = getBlankWordLengths(answer)
  const letters = lengths.reduce((sum, length) => sum + length, 0)
  if (!letters) return 'blank'

  const count = `${letters} ${letters === 1 ? 'letter' : 'letters'}`
  return lengths.length > 1 ? `blank, ${count} in ${lengths.length} words` : `blank, ${count}`
}

/** Words for the word-order tiles, shuffled so they are never already in the right order. */
export const buildOrderTiles = (question: IQuizQuestion): string[] => {
  const words = (question.answers?.[0] ?? '').split(/\s+/).filter(Boolean)
  if (words.length < 2) return words

  const solved = words.join(' ')
  let tiles = shuffle(words)
  for (let attempt = 0; attempt < 5 && tiles.join(' ') === solved; attempt++) {
    tiles = shuffle(words)
  }
  return tiles
}

/**
 * Shuffles the question order and the option order, so the right answer is not always in the
 * same place, and keeps `answerIndex` pointing at the right option.
 */
export const prepareQuiz = (questions: IQuizQuestion[]): IQuizQuestion[] =>
  shuffle(questions).map((question) => {
    if (question.type !== 'multiple-choice' || !question.options) return question

    const correct = question.options[question.answerIndex ?? -1]
    const options = shuffle(question.options)
    return { ...question, options, answerIndex: options.indexOf(correct) }
  })

const asText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const asTextList = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(asText).filter(Boolean) : []

const isQuestionType = (value: unknown): value is QuizQuestionType =>
  value === 'multiple-choice' || value === 'fill-blank' || value === 'word-order'

/**
 * The AI response is untrusted JSON. Keep only the questions that are complete and answerable,
 * and drop the rest instead of crashing the quiz half way through.
 */
export const normalizeQuizQuestions = (raw: unknown, max?: number): IQuizQuestion[] => {
  if (!Array.isArray(raw)) return []

  const result: IQuizQuestion[] = []

  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return
    const data = item as Record<string, unknown>

    const type = data.type
    const prompt = asText(data.prompt)
    if (!isQuestionType(type) || !prompt) return

    const base = {
      id: `q${index + 1}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      prompt,
      explanation: asText(data.explanation),
      explanationVi: asText(data.explanationVi),
      translationVi: asText(data.translationVi),
    }

    if (type === 'multiple-choice') {
      const options = asTextList(data.options)
      const answerIndex = data.answerIndex
      const unique = new Set(options.map((option) => option.toLowerCase()))

      const valid =
        options.length >= 2 &&
        options.length <= MAX_OPTIONS &&
        unique.size === options.length &&
        Number.isInteger(answerIndex) &&
        (answerIndex as number) >= 0 &&
        (answerIndex as number) < options.length

      if (valid) result.push({ ...base, options, answerIndex: answerIndex as number })
      return
    }

    const answers = asTextList(data.answers)
    if (typeof data.answer === 'string' && data.answer.trim()) answers.unshift(data.answer.trim())
    if (!answers.length) return

    if (type === 'fill-blank') {
      if (!/_{2,}/.test(prompt)) return
      result.push({ ...base, prompt: prompt.replace(/_{2,}/, QUIZ_GAP), answers })
      return
    }

    const wordCount = answers[0].split(/\s+/).length
    if (wordCount < MIN_ORDER_WORDS || wordCount > MAX_ORDER_WORDS) return
    result.push({ ...base, answers })
  })

  return typeof max === 'number' ? result.slice(0, max) : result
}
