import { generateContentWithFallback } from './geminiCore.service'

export type ReadingExamType = 'TOEIC' | 'IELTS'

export type ReadingQuestionType =
  | 'multiple_choice'
  | 'true_false_not_given'
  | 'yes_no_not_given'
  | 'short_answer'

export interface IReadingOption {
  key: string
  text: string
}

export interface IReadingQuestion {
  id: string
  index: number
  type: ReadingQuestionType
  question: string
  options?: IReadingOption[]
  correctAnswer: string
  acceptedAnswers?: string[]
  explanation: string
  evidence?: string
}

export interface IReadingPassage {
  id: string
  title: string
  subtitle?: string
  content: string
  /** Optional second passage for TOEIC Double Passage */
  secondContent?: string
  secondTitle?: string
}

export interface IReadingTest {
  id: string
  uid?: string
  examType: ReadingExamType
  format: string
  level: string
  topic: string
  createdAt: number
  updatedAt?: number
  is_deleted?: boolean
  passage: IReadingPassage
  questions: IReadingQuestion[]
  estimatedMinutes: number
  vocabularyHighlights?: Array<{
    word: string
    meaning: string
    context?: string
  }>
}

export interface IReadingAiEvaluation {
  overallComment: string
  estimatedBandOrScore: string
  strengths: string[]
  weaknesses: string[]
  studyRecommendations: string[]
}

export interface IReadingAttempt {
  id: string
  uid?: string
  testId: string
  examType: ReadingExamType
  testTitle: string
  createdAt: number
  durationSeconds: number
  answers: Record<string, string>
  correctCount: number
  totalQuestions: number
  accuracy: number
  aiEvaluation?: IReadingAiEvaluation
}

export interface IGenerateReadingTestParams {
  examType: ReadingExamType
  topic: string
  level: string
  format: string
  questionCount: number
  customPassage?: string
}

const uid = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`

const cleanJsonText = (raw: string): string => {
  let text = raw.trim()
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  }
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1)
  }
  return text
}

const normalizeQuestionType = (
  rawType: string | undefined,
  examType: ReadingExamType,
): ReadingQuestionType => {
  const t = String(rawType || '')
    .toLowerCase()
    .trim()
  if (examType === 'TOEIC') return 'multiple_choice'
  if (t.includes('true') || t.includes('tfng')) return 'true_false_not_given'
  if (t.includes('yes') || t.includes('ynng')) return 'yes_no_not_given'
  if (t.includes('short') || t.includes('fill') || t.includes('completion')) return 'short_answer'
  return 'multiple_choice'
}

export const isAnswerCorrect = (question: IReadingQuestion, userAnswer?: string): boolean => {
  if (!userAnswer || !userAnswer.trim()) return false
  const normalizedUser = userAnswer.trim().toLowerCase().replace(/\s+/g, ' ')
  const normalizedCorrect = question.correctAnswer.trim().toLowerCase().replace(/\s+/g, ' ')

  if (normalizedUser === normalizedCorrect) return true

  if (question.acceptedAnswers && question.acceptedAnswers.length > 0) {
    return question.acceptedAnswers.some(
      (ans) => ans.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedUser,
    )
  }
  return false
}

export async function generateReadingTest(
  params: IGenerateReadingTestParams,
): Promise<IReadingTest> {
  const { examType, topic, level, format, questionCount, customPassage } = params
  const hasCustomPassage = Boolean(customPassage && customPassage.trim().length > 30)

  const examGuidelines =
    examType === 'TOEIC'
      ? `
- Format: ${format} (TOEIC Reading standard, ETS style).
- Level target: ${level} TOEIC score.
- All ${questionCount} questions MUST be type "multiple_choice" with exactly 4 options: A, B, C, D.
- Include realistic TOEIC question types: main idea/purpose, detail, inference, NOT/EXCEPT, vocabulary in context (or fill-in-the-blank [1], [2]... if Part 6 Text Completion).
- If format is "Part 7 - Double Passage", provide BOTH passage.content + passage.title AND passage.secondContent + passage.secondTitle (e.g., an email and a reply, or an advertisement and a schedule), and include cross-passage questions.`
      : `
- Format: ${format} (IELTS Reading standard).
- Target band: ${level}.
- Passage length: ~350-550 words, well-structured into clear paragraphs (labeled A, B, C, D... if appropriate).
- Mix authentic IELTS question types across the ${questionCount} questions:
  1. "multiple_choice" (4 options: A, B, C, D)
  2. "true_false_not_given" (options: TRUE, FALSE, NOT GIVEN)
  3. "short_answer" (fill-in-the-blank / short answer, NO MORE THAN THREE WORDS AND/OR A NUMBER, with "acceptedAnswers" array for valid casing/minor variants).`

  const passageInstruction = hasCustomPassage
    ? `Use the EXACT passage provided below (do not rewrite or shorten it). Create ${questionCount} high-quality ${examType} questions based strictly on this passage:\n"""\n${customPassage?.trim()}\n"""`
    : `Write an authentic, engaging ${examType} reading passage on the topic: "${topic}".`

  const prompt = `You are an expert ${examType} test creator and English educator.
${passageInstruction}

Requirements:
${examGuidelines}
- Provide "explanation" in Vietnamese (clear, concise, explaining why the correct answer is right and why distractors are wrong).
- Provide "evidence" as an exact short quote from the passage supporting the answer.
- Provide 5-8 key "vocabularyHighlights" from the passage with Vietnamese meanings.

Return ONLY valid JSON matching this exact structure (no markdown wrapper if possible):
{
  "title": "Passage Title",
  "subtitle": "Optional context e.g. Email / Academic Article",
  "content": "Full passage text...",
  "secondTitle": "Optional second passage title for TOEIC Double Passage, else empty string",
  "secondContent": "Optional second passage text for TOEIC Double Passage, else empty string",
  "estimatedMinutes": 10,
  "vocabularyHighlights": [
    { "word": "string", "meaning": "Nghĩa tiếng Việt", "context": "short phrase from passage" }
  ],
  "questions": [
    {
      "index": 1,
      "type": "multiple_choice",
      "question": "Question text...",
      "options": [
        { "key": "A", "text": "Option A" },
        { "key": "B", "text": "Option B" },
        { "key": "C", "text": "Option C" },
        { "key": "D", "text": "Option D" }
      ],
      "correctAnswer": "A",
      "acceptedAnswers": ["A"],
      "explanation": "Giải thích chi tiết bằng tiếng Việt...",
      "evidence": "Exact quote from passage..."
    }
  ]
}`

  const result = await generateContentWithFallback({
    serviceName: 'ReadingTestGenerator',
    category: 'general',
    requestParams: {
      contents: prompt,
      config: {
        temperature: 0.7,
        responseMimeType: 'application/json',
      },
    },
    validateResponse: (text) => {
      try {
        const parsed = JSON.parse(cleanJsonText(text))
        return Boolean(
          parsed &&
            typeof parsed.content === 'string' &&
            parsed.content.length > 20 &&
            Array.isArray(parsed.questions) &&
            parsed.questions.length > 0,
        )
      } catch {
        return false
      }
    },
  })

  const parsed = JSON.parse(cleanJsonText(result.text))

  const normalizedQuestions: IReadingQuestion[] = (parsed.questions || []).map(
    (q: any, idx: number) => {
      const qType = normalizeQuestionType(q.type, examType)
      let options: IReadingOption[] | undefined = undefined

      if (qType === 'multiple_choice') {
        options =
          Array.isArray(q.options) && q.options.length > 0
            ? q.options.map((opt: any, oIdx: number) => ({
                key: String(opt.key || ['A', 'B', 'C', 'D'][oIdx] || oIdx + 1).toUpperCase(),
                text: String(opt.text || ''),
              }))
            : [
                { key: 'A', text: '' },
                { key: 'B', text: '' },
                { key: 'C', text: '' },
                { key: 'D', text: '' },
              ]
      } else if (qType === 'true_false_not_given') {
        options = [
          { key: 'TRUE', text: 'TRUE' },
          { key: 'FALSE', text: 'FALSE' },
          { key: 'NOT GIVEN', text: 'NOT GIVEN' },
        ]
      } else if (qType === 'yes_no_not_given') {
        options = [
          { key: 'YES', text: 'YES' },
          { key: 'NO', text: 'NO' },
          { key: 'NOT GIVEN', text: 'NOT GIVEN' },
        ]
      }

      const correctAnswer = String(q.correctAnswer || '').trim()
      const acceptedAnswers = Array.isArray(q.acceptedAnswers)
        ? q.acceptedAnswers.map((a: any) => String(a).trim()).filter(Boolean)
        : [correctAnswer]

      return {
        id: uid('rq'),
        index: Number(q.index || idx + 1),
        type: qType,
        question: String(q.question || ''),
        options,
        correctAnswer,
        acceptedAnswers,
        explanation: String(q.explanation || ''),
        evidence: q.evidence ? String(q.evidence) : undefined,
      }
    },
  )

  return {
    id: uid('reading'),
    examType,
    format,
    level,
    topic: topic || 'General',
    createdAt: Date.now(),
    estimatedMinutes:
      Number(parsed.estimatedMinutes) || Math.max(5, normalizedQuestions.length * 2),
    passage: {
      id: uid('passage'),
      title: String(parsed.title || `${examType} Reading Practice`),
      subtitle: parsed.subtitle ? String(parsed.subtitle) : undefined,
      content: hasCustomPassage ? customPassage!.trim() : String(parsed.content || ''),
      secondTitle: parsed.secondTitle ? String(parsed.secondTitle).trim() || undefined : undefined,
      secondContent: parsed.secondContent
        ? String(parsed.secondContent).trim() || undefined
        : undefined,
    },
    questions: normalizedQuestions,
    vocabularyHighlights: Array.isArray(parsed.vocabularyHighlights)
      ? parsed.vocabularyHighlights.map((v: any) => ({
          word: String(v.word || ''),
          meaning: String(v.meaning || ''),
          context: v.context ? String(v.context) : undefined,
        }))
      : [],
  }
}

export async function evaluateReadingAttempt(
  test: IReadingTest,
  attempt: IReadingAttempt,
): Promise<IReadingAiEvaluation> {
  const questionSummary = test.questions.map((q) => {
    const userAns = attempt.answers[q.id] || '(Bỏ trống)'
    const correct = isAnswerCorrect(q, attempt.answers[q.id])
    return `Q${q.index} [${q.type}]: ${q.question}\n- User Answer: ${userAns}\n- Correct Answer: ${q.correctAnswer}\n- Result: ${correct ? 'CORRECT' : 'WRONG'}`
  })

  const prompt = `You are an experienced ${test.examType} Reading coach. Evaluate the student's performance on this reading test and respond in Vietnamese.

Test Info:
- Exam Type: ${test.examType} (${test.format}, Level: ${test.level})
- Topic: ${test.topic}
- Score: ${attempt.correctCount}/${attempt.totalQuestions} (${attempt.accuracy}%)
- Time spent: ${attempt.durationSeconds} seconds

Passage Title: ${test.passage.title}

Questions & Student Answers:
${questionSummary.join('\n\n')}

Return ONLY valid JSON:
{
  "overallComment": "Nhận xét tổng quan về bài làm (2-3 câu, khích lệ và thực tế).",
  "estimatedBandOrScore": "Ví dụ: Band 6.5 - 7.0 (hoặc TOEIC Reading ~350-400/495) dựa trên độ khó và tỷ lệ đúng",
  "strengths": ["Điểm mạnh 1", "Điểm mạnh 2"],
  "weaknesses": ["Điểm yếu / dạng câu hỏi hay sai 1", "Điểm yếu 2"],
  "studyRecommendations": ["Gợi ý luyện tập cụ thể 1", "Gợi ý 2", "Gợi ý 3"]
}`

  const result = await generateContentWithFallback({
    serviceName: 'ReadingAttemptEvaluator',
    category: 'general',
    requestParams: {
      contents: prompt,
      config: {
        temperature: 0.5,
        responseMimeType: 'application/json',
      },
    },
    validateResponse: (text) => {
      try {
        const parsed = JSON.parse(cleanJsonText(text))
        return Boolean(parsed && typeof parsed.overallComment === 'string')
      } catch {
        return false
      }
    },
  })

  const parsed = JSON.parse(cleanJsonText(result.text))
  return {
    overallComment: String(parsed.overallComment || ''),
    estimatedBandOrScore: String(parsed.estimatedBandOrScore || ''),
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
    weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses.map(String) : [],
    studyRecommendations: Array.isArray(parsed.studyRecommendations)
      ? parsed.studyRecommendations.map(String)
      : [],
  }
}
