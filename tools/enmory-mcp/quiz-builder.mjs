// Validation for the `create_interactive_quiz` tool. It mirrors `normalizeQuizQuestions` in
// src/app/views/features/interactiveQuiz/quiz.helper.ts, so a quiz written here has exactly the
// shape the webapp stores in the `InteractiveQuiz` collection. Unlike the webapp, which silently
// drops a bad question from an AI answer, this rejects the whole call and says what is wrong.

export const QUIZ_COLLECTION = 'InteractiveQuiz'
export const QUIZ_TYPES = ['multiple-choice', 'fill-blank', 'word-order']
export const QUIZ_GAP = '____'
export const TOPIC_MAX_LENGTH = 200
export const MAX_QUESTIONS = 50

const MAX_OPTIONS = 6
const MIN_ORDER_WORDS = 3
const MAX_ORDER_WORDS = 16

export class QuizInputError extends Error {}

const text = (value) => (typeof value === 'string' ? value.trim() : '')
const textList = (value) => (Array.isArray(value) ? value.map(text).filter(Boolean) : [])
const newId = (index) => `q${index + 1}-${Math.random().toString(36).slice(2, 7)}`

function buildQuestion(raw, index, problems) {
  const label = `questions[${index}]`
  const fail = (message) => {
    problems.push(`${label}: ${message}`)
    return null
  }

  if (!raw || typeof raw !== 'object') return fail('must be an object')
  if (!QUIZ_TYPES.includes(raw.type)) return fail(`type must be one of ${QUIZ_TYPES.join(', ')}`)

  const prompt = text(raw.prompt)
  if (!prompt) return fail('prompt is required')

  const base = {
    id: newId(index),
    type: raw.type,
    prompt,
    explanation: text(raw.explanation),
    explanationVi: text(raw.explanationVi),
    translationVi: text(raw.translationVi),
  }
  const missing = ['explanation', 'explanationVi', 'translationVi'].filter((key) => !base[key])
  if (missing.length) return fail(`${missing.join(', ')} must not be empty`)

  if (raw.type === 'multiple-choice') {
    const options = textList(raw.options)
    if (options.length < 2 || options.length > MAX_OPTIONS) {
      return fail(`options needs 2 to ${MAX_OPTIONS} non-empty strings`)
    }
    if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
      return fail('options must be distinct')
    }
    const { answerIndex } = raw
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) {
      return fail(`answerIndex must be an integer from 0 to ${options.length - 1}`)
    }
    return { ...base, options, answerIndex }
  }

  const answers = textList(raw.answers)
  if (!answers.length) return fail('answers needs at least one non-empty string')

  if (raw.type === 'fill-blank') {
    const gaps = prompt.match(/_{2,}/g) || []
    if (gaps.length !== 1) return fail('prompt must contain exactly one gap written as "____"')
    return { ...base, prompt: prompt.replace(/_{2,}/, QUIZ_GAP), answers }
  }

  const wordCount = answers[0].split(/\s+/).length
  if (wordCount < MIN_ORDER_WORDS || wordCount > MAX_ORDER_WORDS) {
    return fail(`answers[0] must be a sentence of ${MIN_ORDER_WORDS} to ${MAX_ORDER_WORDS} words`)
  }
  return { ...base, answers }
}

/**
 * Builds the Firestore document of a quiz, or throws a QuizInputError that lists every problem.
 */
export function buildQuizDoc({ topic, questions, uid, now }) {
  const problems = []

  const cleanTopic = text(topic).replace(/\s+/g, ' ')
  if (!cleanTopic) problems.push('topic is required')
  else if (cleanTopic.length > TOPIC_MAX_LENGTH) {
    problems.push(`topic must be at most ${TOPIC_MAX_LENGTH} characters`)
  }

  if (!Array.isArray(questions) || !questions.length) {
    problems.push('questions needs at least one question')
  } else if (questions.length > MAX_QUESTIONS) {
    problems.push(`questions holds ${questions.length} questions, the limit is ${MAX_QUESTIONS}`)
  }

  const built = Array.isArray(questions)
    ? questions.slice(0, MAX_QUESTIONS).map((raw, index) => buildQuestion(raw, index, problems))
    : []

  const seen = new Map()
  built.forEach((question, index) => {
    if (!question) return
    const key = `${question.type}|${question.prompt.toLowerCase()}|${(question.answers || question.options).join('|').toLowerCase()}`
    if (seen.has(key))
      problems.push(`questions[${index}]: duplicate of questions[${seen.get(key)}]`)
    else seen.set(key, index)
  })

  if (problems.length) throw new QuizInputError(problems.join('\n'))

  const countByType = Object.fromEntries(QUIZ_TYPES.map((type) => [type, 0]))
  built.forEach((question) => {
    countByType[question.type] += 1
  })

  return {
    doc: {
      uid,
      topic: cleanTopic,
      questions: built,
      questionCount: built.length,
      source: 'mcp',
      createdAt: now,
      updatedAt: now,
    },
    countByType,
  }
}
