import { addDoc, collection, getDocs, query, where, writeBatch } from 'firebase/firestore'
import { db } from '@/config/firebaseConfig'
import { firebaseAuthService } from '@/services/firebase/authService'
import { IQuizAnswer, IQuizQuestion, QuizQuestionType, QuizSource } from './quiz.model'

/** Firestore collection that keeps every quiz the AI generated. */
export const QUIZ_COLLECTION = 'InteractiveQuiz'

/** Firestore collection that keeps the history: one document per submitted answer. */
export const QUIZ_HISTORY_COLLECTION = 'InteractiveQuizHistory'

/** localStorage key of the history of the quiz on screen only (oldest first). */
export const QUIZ_HISTORY_KEY = 'enmory_interactive_quiz_history'

/** Key of the per-quiz results an older version kept on this device. It is removed on sight. */
const LEGACY_RESULTS_KEY = 'enmory_interactive_quiz_results'

/** localStorage key of the quiz in progress, so a reload continues where the learner was. */
export const QUIZ_PROGRESS_KEY = 'enmory_interactive_quiz_progress'

/** One submitted answer. */
export interface IQuizHistoryEntry {
  id: string
  /** Id of the quiz document in the `InteractiveQuiz` collection, null when it was not saved. */
  quizId: string | null
  topic: string
  questionId: string
  /** Position of the question in the quiz, starting at 0. */
  questionIndex: number
  type: QuizQuestionType
  prompt: string
  /** What the learner answered. */
  value: string
  correctAnswer: string
  isCorrect: boolean
  answeredAt: number
}

export interface IStoredQuizDoc {
  id: string
  topic: string
  questions: IQuizQuestion[]
  createdAt: number
  updatedAt: number
}

/**
 * Deletes any previous quiz documents for the user in `InteractiveQuiz`, saves the new generated
 * quiz to Firestore, and returns the id of the new document.
 */
export const saveQuizToFirebase = async (
  topic: string,
  questions: IQuizQuestion[],
): Promise<string | null> => {
  const user = firebaseAuthService.getCurrentUser()
  if (!user?.uid) return null

  try {
    const existingSnap = await getDocs(
      query(collection(db, QUIZ_COLLECTION), where('uid', '==', user.uid)),
    )
    const oldQuizRefs = existingSnap.docs.map((docSnap) => docSnap.ref)

    for (let i = 0; i < oldQuizRefs.length; i += 400) {
      const batch = writeBatch(db)
      oldQuizRefs.slice(i, i + 400).forEach((ref) => batch.delete(ref))
      await batch.commit()
    }

    const now = Date.now()
    // Firestore rejects `undefined`: a JSON round trip drops those keys.
    const payload = JSON.parse(
      JSON.stringify({
        uid: user.uid,
        topic,
        questions,
        questionCount: questions.length,
        createdAt: now,
        updatedAt: now,
      }),
    )
    const ref = await addDoc(collection(db, QUIZ_COLLECTION), payload)
    return ref.id
  } catch (err) {
    console.warn('[InteractiveQuiz] Could not save the quiz to Firestore:', err)
    return null
  }
}

/**
 * Loads the latest saved quiz list for the signed-in user from Firestore (`InteractiveQuiz`).
 */
export const fetchLatestQuizFromFirebase = async (): Promise<IStoredQuizDoc | null> => {
  const user = firebaseAuthService.getCurrentUser()
  if (!user?.uid) return null

  try {
    const snapshot = await getDocs(
      query(collection(db, QUIZ_COLLECTION), where('uid', '==', user.uid)),
    )

    const quizzes: IStoredQuizDoc[] = snapshot.docs
      .map((docSnap) => {
        const data = docSnap.data()
        if (!Array.isArray(data.questions)) return null
        const validQuestions = data.questions.filter(isStoredQuestion)
        if (validQuestions.length === 0) return null
        return {
          id: docSnap.id,
          topic: typeof data.topic === 'string' ? data.topic : '',
          questions: validQuestions,
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
        }
      })
      .filter((item): item is IStoredQuizDoc => Boolean(item))
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))

    return quizzes[0] || null
  } catch (err) {
    console.warn('[InteractiveQuiz] Could not load quiz from Firestore:', err)
    return null
  }
}

/** The answers submitted in the quiz on screen, oldest first. */
export const getQuizHistory = (): IQuizHistoryEntry[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(QUIZ_HISTORY_KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Forgets the history kept on this device. Called when a new quiz is created. */
export const clearQuizHistory = (): void => {
  try {
    localStorage.removeItem(QUIZ_HISTORY_KEY)
    localStorage.removeItem(LEGACY_RESULTS_KEY)
  } catch {
    // Nothing to forget when the storage is not available.
  }
}

/**
 * Records one submitted answer: on this device (history of the quiz on screen) and as one
 * document in the `InteractiveQuizHistory` collection. The Firestore write is best effort and the
 * quiz does not wait for it.
 */
export const saveQuizHistoryEntry = (
  entry: Omit<IQuizHistoryEntry, 'id' | 'answeredAt'>,
): IQuizHistoryEntry => {
  const answeredAt = Date.now()
  const record: IQuizHistoryEntry = {
    ...entry,
    id: `qh_${answeredAt}_${Math.random().toString(36).slice(2, 7)}`,
    answeredAt,
  }

  try {
    localStorage.setItem(QUIZ_HISTORY_KEY, JSON.stringify([...getQuizHistory(), record]))
  } catch (err) {
    console.warn('[InteractiveQuiz] Could not save the history on this device:', err)
  }

  const user = firebaseAuthService.getCurrentUser()
  if (user?.uid) {
    // Firestore rejects `undefined`: a JSON round trip drops those keys.
    const payload = JSON.parse(
      JSON.stringify({
        ...record,
        uid: user.uid,
        createdAt: answeredAt,
      }),
    )
    addDoc(collection(db, QUIZ_HISTORY_COLLECTION), payload).catch((err) => {
      console.warn('[InteractiveQuiz] Could not save the history to Firestore:', err)
    })
  }

  return record
}

/**
 * Every answer the signed-in learner submitted, read from Firestore, newest first. Without a
 * signed-in user there is nothing to read. Sorting happens here, so the query needs no
 * composite index.
 */
export const fetchQuizHistory = async (): Promise<IQuizHistoryEntry[]> => {
  const user = firebaseAuthService.getCurrentUser()
  if (!user?.uid) return []

  const snapshot = await getDocs(
    query(collection(db, QUIZ_HISTORY_COLLECTION), where('uid', '==', user.uid)),
  )

  return snapshot.docs
    .map((docSnap) => {
      const data = docSnap.data() as Partial<IQuizHistoryEntry>
      return {
        id: docSnap.id,
        quizId: typeof data.quizId === 'string' ? data.quizId : null,
        topic: typeof data.topic === 'string' ? data.topic : '',
        questionId: typeof data.questionId === 'string' ? data.questionId : '',
        questionIndex: Number.isInteger(data.questionIndex) ? (data.questionIndex as number) : 0,
        type: data.type as QuizQuestionType,
        prompt: typeof data.prompt === 'string' ? data.prompt : '',
        value: typeof data.value === 'string' ? data.value : '',
        correctAnswer: typeof data.correctAnswer === 'string' ? data.correctAnswer : '',
        isCorrect: data.isCorrect === true,
        answeredAt: typeof data.answeredAt === 'number' ? data.answeredAt : 0,
      }
    })
    .filter((entry) => entry.prompt !== '')
    .sort((a, b) => b.answeredAt - a.answeredAt)
}

export interface IQuizProgress {
  questions: IQuizQuestion[]
  source: QuizSource
  /** Position of the question on screen. */
  index: number
  /** The answers submitted so far, by question id. */
  answers: Record<string, IQuizAnswer>
  /** True once the result screen is showing. */
  finished: boolean
  quizId: string | null
  /** The last Custom Topic request, offered again by "New Quiz". */
  lastTopic: string
  savedAt: number
}

/** Remembers the quiz in progress on this device. Called after every submit and every move. */
export const saveQuizProgress = (progress: Omit<IQuizProgress, 'savedAt'>): void => {
  try {
    localStorage.setItem(QUIZ_PROGRESS_KEY, JSON.stringify({ ...progress, savedAt: Date.now() }))
  } catch (err) {
    console.warn('[InteractiveQuiz] Could not save the progress on this device:', err)
  }
}

const isStoredQuestion = (value: unknown): value is IQuizQuestion => {
  if (!value || typeof value !== 'object') return false
  const q = value as Partial<IQuizQuestion>
  if (typeof q.id !== 'string' || !q.id || typeof q.prompt !== 'string') return false

  if (q.type === 'multiple-choice') {
    return (
      Array.isArray(q.options) &&
      Number.isInteger(q.answerIndex) &&
      (q.answerIndex as number) >= 0 &&
      (q.answerIndex as number) < q.options.length
    )
  }
  return (
    (q.type === 'fill-blank' || q.type === 'word-order') &&
    Array.isArray(q.answers) &&
    q.answers.length > 0
  )
}

/**
 * The quiz that was in progress, or null when there is none or the stored data cannot be trusted
 * (edited by hand, or written by an older version).
 */
export const loadQuizProgress = (): IQuizProgress | null => {
  try {
    const data = JSON.parse(localStorage.getItem(QUIZ_PROGRESS_KEY) || 'null')
    if (!data || typeof data !== 'object') return null

    const questions: unknown = data.questions
    if (!Array.isArray(questions) || !questions.length || !questions.every(isStoredQuestion)) {
      return null
    }

    const answers: Record<string, IQuizAnswer> = {}
    for (const q of questions) {
      const stored = data.answers?.[q.id]
      if (stored && typeof stored.value === 'string' && typeof stored.isCorrect === 'boolean') {
        answers[q.id] = { questionId: q.id, value: stored.value, isCorrect: stored.isCorrect }
      }
    }

    // Every quiz comes from a Custom Topic request: anything else is not a quiz to continue.
    const topic = data.source?.kind === 'custom' ? data.source.topic : undefined
    if (typeof topic !== 'string') return null
    const index = Number.isInteger(data.index) ? data.index : 0

    return {
      questions,
      source: { kind: 'custom', topic },
      index: Math.min(Math.max(index, 0), questions.length - 1),
      answers,
      finished: data.finished === true,
      quizId: typeof data.quizId === 'string' ? data.quizId : null,
      lastTopic: typeof data.lastTopic === 'string' ? data.lastTopic : '',
      savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0,
    }
  } catch {
    return null
  }
}
