import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { initializeApp } from 'firebase/app'
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit as firestoreLimit,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import {
  ExamInputError,
  applyParts,
  assertDocSize,
  buildProgress,
  defaultDescription,
  defaultTitle,
  describeCollection,
  normalizeParts,
} from './exam-builder.mjs'
import {
  SCOPES,
  SUPPORTED_EXAMS,
  describeBlueprint,
  parseExamType,
  resolveBlueprint,
  resolveScope,
} from './exam-blueprints.mjs'
import {
  MAX_QUESTIONS,
  QUIZ_COLLECTION,
  QUIZ_TYPES,
  QuizInputError,
  TOPIC_MAX_LENGTH,
  buildQuizDoc,
} from './quiz-builder.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '../..')

// Load .env as fallback (e.g., UID), then override with .env.web
dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true })
dotenv.config({ path: path.join(ROOT_DIR, '.env.web'), override: true, quiet: true })

const CATEGORY_MAP = {
  ALL: 0,
  WORD: 1,
  PHRASE: 2,
  IDIOM: 3,
  SLANG: 4,
  COLLOCATION: 5,
  SENTENCE: 6,
}

const TYPE_MAP = {
  ALL: 0,
  NOUN: 1,
  VERB: 2,
  ADJECTIVE: 3,
  ADVERB: 4,
  PREPOSITION: 5,
  CONJUNCTION: 6,
  PRONOUN: 7,
  ARTICLE: 8,
  DETERMINER: 9,
  INTERJECTION: 10,
}

const DEFAULT_TAG_COLOR = '#1890ff'
const USER_TAGS_CACHE_TTL_MS = 5 * 60 * 1000
const SEARCH_CACHE_TTL_MS = 30 * 1000
const userTagsCache = new Map()
const searchCache = new Map()

function stripHtmlForSummary(html = '', maxLen = 160) {
  const clean = String(html || '')
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!maxLen || clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1)}…`
}

function getRequiredConfig() {
  const uid = (process.env.UID || process.env.ENMORY_UID || '').trim()
  const firebase = {
    apiKey: process.env.VITE_FIREBASE_API_KEY,
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.VITE_FIREBASE_APP_ID,
    measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID,
  }

  if (!uid) {
    throw new Error('Missing UID in .env (expected UID=...)')
  }
  if (!firebase.apiKey || !firebase.projectId || !firebase.appId) {
    throw new Error('Missing Firebase configuration in .env (VITE_FIREBASE_*)')
  }

  return { uid, firebase }
}

const { uid: DEFAULT_UID, firebase: FIREBASE_CONFIG } = getRequiredConfig()
const firebaseApp = initializeApp(FIREBASE_CONFIG)
const db = getFirestore(firebaseApp)

function removeUndefinedFields(obj) {
  if (obj === null || obj === undefined) return obj
  if (Array.isArray(obj)) {
    return obj.map(removeUndefinedFields)
  }
  if (typeof obj === 'object') {
    const result = {}
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        result[key] = removeUndefinedFields(value)
      }
    }
    return result
  }
  return obj
}

function normalizeTags(tags = []) {
  const cleanTags = tags.map((tag) => String(tag || '').trim()).filter(Boolean)
  return Array.from(new Set(cleanTags))
}

function normalizeLowercaseTags(tags = []) {
  return Array.from(
    new Set(
      normalizeTags(tags)
        .map((tag) => tag.replace(/^#+/, '').trim().toLowerCase())
        .filter(Boolean),
    ),
  )
}

function removeLineBreaks(str = '') {
  if (!str) return ''
  return String(str)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function sanitizePronunciation(val = '') {
  if (!val) return ''
  return String(val)
    .toLowerCase()
    .replace(/[/`_+=\[\]{}\\\d]/g, '')
    .trim()
}

function normalizePronunciation(pronunciation = {}) {
  const rawUk = String(pronunciation?.uk || '').trim()
  const rawUs = String(pronunciation?.us || '').trim()
  const rawCommon = String(pronunciation?.common || '').trim()

  const cleanIpa = (val) => val.replace(/^\/+|\/+$/g, '').trim().toLowerCase()
  const isSame = rawUk && rawUs && cleanIpa(rawUk) === cleanIpa(rawUs)

  const us = sanitizePronunciation(rawUs || rawUk)
  const uk = isSame ? '' : sanitizePronunciation(rawUk)
  const common = sanitizePronunciation(rawCommon || us)

  return { uk, us, common }
}

function filterWordsExcludingOrigin(words = [], originWord = '') {
  const originLower = String(originWord || '').trim().toLowerCase()
  const seen = new Set()
  const result = []
  for (const w of words) {
    const trimmed = String(w || '').trim()
    if (!trimmed) continue
    const lower = trimmed.toLowerCase()
    if (originLower && lower === originLower) continue
    if (!seen.has(lower)) {
      seen.add(lower)
      result.push(trimmed)
    }
  }
  return result
}

function formatTagValue(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
}

function resolveCategoryId(cat) {
  if (typeof cat === 'number') return cat
  if (typeof cat === 'string') {
    const key = cat.trim().toUpperCase()
    if (key in CATEGORY_MAP) return CATEGORY_MAP[key]
  }
  return CATEGORY_MAP.WORD
}

function resolveTypeId(type) {
  if (typeof type === 'number') return type
  if (typeof type === 'string') {
    const key = type.trim().toUpperCase()
    if (key in TYPE_MAP) return TYPE_MAP[key]
  }
  return TYPE_MAP.NOUN
}

function escapeHtmlAttr(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

async function fetchIllustrativeImage(origin = '') {
  const term = String(origin || '').trim()
  if (!term) return null
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(term)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(2500),
      },
    )
    if (!res.ok) return null
    const data = await res.json()
    if (data?.type === 'disambiguation') return null
    const src = data?.thumbnail?.source
    return typeof src === 'string' && src.startsWith('http') ? src : null
  } catch {
    return null
  }
}

function appendImageToDefinition(definition = '', imageUrl = '', altText = '') {
  const def = String(definition || '').trim()
  if (!imageUrl || /<img\b/i.test(def)) return def
  const imgHtml = `<p><img src="${escapeHtmlAttr(imageUrl)}" alt="${escapeHtmlAttr(altText)}" /></p>`
  if (!def) return imgHtml
  return /<[a-z][\s\S]*>/i.test(def) ? `${def}${imgHtml}` : `<p>${def}</p>${imgHtml}`
}

async function buildItemPayload(input, uid, resolvedTags, existingDoc = null, autoImage = true) {
  const now = Date.now()
  const origin = String(input.origin || '').trim()
  const normalizedTags = normalizeTags(resolvedTags ?? input.tags ?? [])
  const existingId = existingDoc?.id || ''

  const rawMeanings = input.meanings || []
  const needsAutoImage =
    autoImage &&
    rawMeanings.length > 0 &&
    !rawMeanings[0]?.imageUrl &&
    !/<img\b/i.test(String(rawMeanings[0]?.definition || ''))
  const autoImageUrl = needsAutoImage ? await fetchIllustrativeImage(origin) : null

  const firstCommonIdx = rawMeanings.findIndex((m) => m.common === true)
  const commonIndex = firstCommonIdx >= 0 ? firstCommonIdx : 0

  const meanings = rawMeanings
    .map((m, index) => {
      const meaningId = m.id || crypto.randomUUID()
      const examples = (m.examples || []).map((ex) => ({
        id: ex.id || crypto.randomUUID(),
        uid,
        origin: removeLineBreaks(ex.origin || ''),
        translation: removeLineBreaks(ex.translation || ''),
        note: String(ex.note || '').trim(),
        created_date: ex.created_date || now,
        last_update: now,
        randomIndex: ex.randomIndex ?? Math.random(),
      }))

      const imageUrl = m.imageUrl || (index === 0 ? autoImageUrl : '') || ''
      const definition = appendImageToDefinition(m.definition || '', imageUrl, origin)

      return {
        id: meaningId,
        itemId: existingId,
        uid,
        typeId: resolveTypeId(m.type ?? m.typeId),
        common: index === commonIndex,
        enable: m.enable ?? true,
        pronunciation: normalizePronunciation(m.pronunciation),
        note: String(m.note || ''),
        definition,
        translation: String(m.translation || ''),
        grammar: String(m.grammar || ''),
        collocations: String(m.collocations || ''),
        synonyms: filterWordsExcludingOrigin(m.synonyms || [], origin),
        antonyms: normalizeTags(m.antonyms || []),
        created_date: m.created_date || now,
        last_update: now,
        examples,
      }
    })
    .sort((a, b) => (b.common ? 1 : 0) - (a.common ? 1 : 0))

  return removeUndefinedFields({
    uid,
    catId: resolveCategoryId(input.cat ?? input.catId),
    origin,
    tags: normalizedTags,
    tags_lowercase: normalizeLowercaseTags(normalizedTags),
    favorite: input.favorite ?? false,
    archive: input.archive ?? false,
    level: input.level ?? 0,
    count: 0,
    deleted_date: 0,
    forms: filterWordsExcludingOrigin(input.forms || [], origin),
    collocations: normalizeTags(input.collocations || []),
    word_family: filterWordsExcludingOrigin(input.word_family || [], origin),
    relation: filterWordsExcludingOrigin(input.relation || [], origin),
    meanings,
    created_date: existingDoc?.created_date || now,
    last_update: now,
    randomIndex: Math.random(),
  })
}

async function getUserTags(uid, force = false) {
  if (!force) {
    const cached = userTagsCache.get(uid)
    if (cached && Date.now() - cached.timestamp < USER_TAGS_CACHE_TTL_MS) {
      return cached.tags
    }
  }
  const userDoc = await getDoc(doc(db, 'users', uid))
  if (!userDoc.exists()) {
    userTagsCache.set(uid, { tags: [], timestamp: Date.now() })
    return []
  }
  const data = userDoc.data()
  const itemTags = data?.configuration?.itemTags
  const tags = Array.isArray(itemTags) ? itemTags : []
  userTagsCache.set(uid, { tags, timestamp: Date.now() })
  return tags
}

async function ensureTagsExist(uid, tagNames) {
  const cleanNames = normalizeTags(tagNames)
  if (cleanNames.length === 0) return []

  const currentTags = await getUserTags(uid)
  const existingMap = new Map(
    currentTags.map((t) => [String(t.name || '').toLowerCase(), String(t.name || '')]),
  )
  let maxOrder = currentTags.length > 0 ? Math.max(...currentTags.map((t) => t.order ?? 1)) : 0
  const now = Date.now()
  const tagsToAdd = []

  for (const name of cleanNames) {
    const lower = name.toLowerCase()
    if (!existingMap.has(lower)) {
      maxOrder += 1
      tagsToAdd.push({
        value: formatTagValue(name),
        name,
        color: DEFAULT_TAG_COLOR,
        order: maxOrder,
        created_date: now,
        last_update: now,
      })
      existingMap.set(lower, name)
    }
  }

  if (tagsToAdd.length > 0) {
    const updatedTags = [...currentTags, ...tagsToAdd]
    await setDoc(
      doc(db, 'users', uid),
      {
        configuration: { itemTags: updatedTags },
        updatedAt: now,
      },
      { merge: true },
    )
    userTagsCache.set(uid, { tags: updatedTags, timestamp: Date.now() })
  }

  return Array.from(new Set(cleanNames.map((t) => existingMap.get(t.toLowerCase()) || t)))
}

function getOriginVariants(origin) {
  const trimmed = String(origin || '').trim()
  if (!trimmed) return []
  const lower = trimmed.toLowerCase()
  const capitalized = lower.charAt(0).toUpperCase() + lower.slice(1)
  return Array.from(new Set([trimmed, lower, capitalized]))
}

async function findExistingByOrigin(uid, origin) {
  const variants = getOriginVariants(origin)
  if (variants.length === 0) return []
  const normalizedTarget = variants[0].toLowerCase()
  const snap = await getDocs(query(collection(db, 'items'), where('origin', 'in', variants)))
  const matches = []
  snap.forEach((docSnap) => {
    const data = docSnap.data()
    if (
      data.uid === uid &&
      String(data.origin || '').trim().toLowerCase() === normalizedTarget
    ) {
      matches.push({ id: docSnap.id, ...data })
    }
  })
  return matches
}

const ExampleSchema = z.object({
  origin: z.string().min(1).describe('Example sentence in English'),
  translation: z.string().optional().default('').describe('Vietnamese translation of the example'),
  note: z.string().optional().default('').describe('Optional note for the example'),
})

const MeaningSchema = z.object({
  type: z
    .union([
      z.enum([
        'ALL',
        'NOUN',
        'VERB',
        'ADJECTIVE',
        'ADVERB',
        'PREPOSITION',
        'CONJUNCTION',
        'PRONOUN',
        'ARTICLE',
        'DETERMINER',
        'INTERJECTION',
      ]),
      z.number().int().min(0).max(10),
    ])
    .optional()
    .default('NOUN')
    .describe('Part of speech (NOUN, VERB, ADJECTIVE, ADVERB, etc.)'),
  definition: z
    .string()
    .optional()
    .default('')
    .describe('English definition (supports HTML, including <img src="..." alt="..." /> for illustrative images)'),
  imageUrl: z
    .string()
    .optional()
    .default('')
    .describe('Optional illustrative image URL to embed into definition HTML if available'),
  translation: z.string().optional().default('').describe('Vietnamese meaning/translation'),
  pronunciation: z
    .object({
      us: z.string().optional().default(''),
      uk: z.string().optional().default(''),
      common: z.string().optional().default(''),
    })
    .optional()
    .describe('IPA pronunciations (us, uk, common)'),
  note: z
    .string()
    .optional()
    .default('')
    .describe('Usage notes, explanations, caveats, or common mistakes (e.g., "Usually not used in progressive tenses...").'),
  grammar: z
    .string()
    .optional()
    .default('')
    .describe('Grammar structures/patterns. When there are multiple structures, format as an HTML <ul><li>...</li></ul> list.'),
  collocations: z
    .string()
    .optional()
    .default('')
    .describe('Common collocations (format as <ul><li>...</li></ul> when multiple).'),
  synonyms: z.array(z.string()).optional().default([]),
  antonyms: z.array(z.string()).optional().default([]),
  common: z
    .boolean()
    .optional()
    .describe(
      'Set true for the single primary/most common meaning (only 1 meaning per item will be marked common).',
    ),
  enable: z.boolean().optional().default(true),
  examples: z.array(ExampleSchema).optional().default([]),
})

const VocabItemSchema = z.object({
  origin: z.string().min(1).describe('The word, phrase, idiom, slang, collocation, or sentence'),
  cat: z
    .union([
      z.enum(['WORD', 'PHRASE', 'IDIOM', 'SLANG', 'COLLOCATION', 'SENTENCE']),
      z.number().int().min(1).max(6),
    ])
    .optional()
    .default('WORD')
    .describe('Category: WORD (1), PHRASE (2), IDIOM (3), SLANG (4), COLLOCATION (5), SENTENCE (6)'),
  tags: z.array(z.string()).optional().default([]).describe('Tags to attach to this item'),
  favorite: z.boolean().optional().default(false),
  archive: z.boolean().optional().default(false),
  level: z.number().int().min(0).optional().default(0),
  forms: z
    .array(z.string())
    .optional()
    .default([])
    .describe(
      'Only irregular word forms (e.g., went, gone, children, better, best). Omit regular inflections (-s, -es, -ed, -ing, -er, -est).',
    ),
  collocations: z.array(z.string()).optional().default([]),
  word_family: z.array(z.string()).optional().default([]),
  relation: z.array(z.string()).optional().default([]),
  meanings: z.array(MeaningSchema).optional().default([]).describe('Meanings, IPA, and examples'),
})

const ExamQuestionSchema = z.object({
  type: z
    .enum(['MCQ', 'TF', 'TFNG', 'YNNG', 'FILL', 'SHORT', 'MATCHING', 'WRITING', 'SPEAKING'])
    .optional()
    .default('MCQ')
    .describe(
      'MCQ (single choice, answer = option letter), TF (TRUE/FALSE), TFNG (TRUE/FALSE/NOT GIVEN), YNNG (YES/NO/NOT GIVEN), FILL/SHORT (typed answer), MATCHING (pick from shared options), WRITING/SPEAKING (open task, no fixed answer)',
    ),
  prompt: z
    .string()
    .optional()
    .default('')
    .describe('Question text. May be omitted only where the blueprint defines a default (TOEIC Part 1, 2, 6).'),
  options: z
    .array(z.string())
    .optional()
    .describe('Choices in order A, B, C... WITHOUT the "(A)" prefix. MCQ/MATCHING only; TOEIC Part 1/2 may omit them.'),
  answer: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .describe(
      'MCQ/MATCHING: option letter ("B"). TF/TFNG/YNNG: TRUE/FALSE/NOT GIVEN or YES/NO/NOT GIVEN. FILL/SHORT: the answer, or a list of accepted alternatives. Not used for WRITING/SPEAKING.',
    ),
  explanation: z
    .string()
    .optional()
    .default('')
    .describe('Explanation in Vietnamese: why the answer is right and why the distractors are wrong.'),
  sampleAnswer: z.string().optional().describe('Model answer (WRITING/SPEAKING, optional elsewhere)'),
  rubric: z.string().optional().describe('Scoring notes/criteria (WRITING/SPEAKING)'),
})

const ExamItemSchema = z.object({
  title: z.string().optional().describe('Short title of the conversation / talk / passage'),
  instructions: z.string().optional().describe('Directions shown above the questions'),
  passages: z
    .array(z.string())
    .optional()
    .describe('Reading text(s): one string per document (TOEIC Part 7 double/triple = 2/3 strings)'),
  audioScript: z
    .string()
    .optional()
    .describe('Listening transcript, one speaker turn per line. The web TTS reads it when there is no audioUrl.'),
  audioUrl: z.string().optional().describe('Optional URL of a real audio file'),
  imageUrl: z.string().optional().describe('Optional image URL (or data URL)'),
  imageSvg: z
    .string()
    .optional()
    .describe('Optional inline <svg>...</svg> illustration (no text inside for photo questions); converted to a data URL'),
  sharedOptions: z
    .array(z.string())
    .optional()
    .describe('Option list shared by all questions of this item (e.g. IELTS matching headings); used by questions without own options'),
  questions: z.array(ExamQuestionSchema).min(1).describe('Questions that share this stimulus'),
})

const ExamPartSchema = z.object({
  key: z
    .string()
    .min(1)
    .describe('Part key from get_exam_blueprint (TOEIC "1".."7", IELTS "L1"/"R2"/"W1"/"S3", TOPIK/HSK "L"/"R"/"W", ...)'),
  name: z.string().optional().describe('Only for exam types without a preset blueprint'),
  section: z.string().optional().describe('Only for exam types without a preset blueprint (e.g. listening)'),
  items: z.array(ExamItemSchema).min(1),
})

const TOEIC_EXAMS_COLLECTION = describeCollection('TOEIC')
const EXAM_ITEM_SHAPE =
  '{"parts":[{"key":"3","items":[{"title":"Booking a venue","audioScript":"Woman: ...\\nMan: ...","questions":[{"prompt":"Why is the woman calling?","options":["...","...","...","..."],"answer":"B","explanation":"..."}]}]}]}'

// create_exam does read-modify-write on one document; serialise calls so parallel tool calls
// (e.g. two parts of the same exam) cannot overwrite each other.
let examWriteQueue = Promise.resolve()
function runExamExclusive(task) {
  const run = examWriteQueue.then(task, task)
  examWriteQueue = run.catch(() => {})
  return run
}

const server = new McpServer({
  name: 'enmory-mcp',
  version: '1.1.0',
})

server.tool(
  'add_vocabulary',
  'Add a single vocabulary item (word, phrase, idiom, slang, collocation, or sentence) to Enmory Firestore for the configured UID. Replaces the existing item if the same origin already exists.',
  {
    item: VocabItemSchema,
    ensureTags: z
      .boolean()
      .optional()
      .default(true)
      .describe('Automatically add any new tags to user configuration'),
    skipDuplicateCheck: z
      .boolean()
      .optional()
      .default(false)
      .describe('Set true to force creating a new document instead of replacing an existing one with the same origin'),
    autoImage: z
      .boolean()
      .optional()
      .default(true)
      .describe('Automatically fetch an illustrative image from Wikipedia into definition if no imageUrl/<img> is provided'),
  },
  async ({ item, ensureTags, skipDuplicateCheck, autoImage }) => {
    try {
      const trimmedOrigin = String(item.origin || '').trim()
      if (!trimmedOrigin) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Origin is required and cannot be empty.' }],
        }
      }

      const existing = !skipDuplicateCheck
        ? await findExistingByOrigin(DEFAULT_UID, trimmedOrigin)
        : []
      const existingDoc = existing.length > 0 ? existing[0] : null

      const resolvedTags =
        ensureTags && (item.tags || []).length > 0
          ? await ensureTagsExist(DEFAULT_UID, item.tags)
          : normalizeTags(item.tags || [])

      const payload = await buildItemPayload(item, DEFAULT_UID, resolvedTags, existingDoc, autoImage)

      let docId
      let action
      if (existingDoc) {
        await setDoc(doc(db, 'items', existingDoc.id), payload)
        docId = existingDoc.id
        action = 'replaced'
      } else {
        const docRef = await addDoc(collection(db, 'items'), payload)
        docId = docRef.id
        action = 'created'
      }
      searchCache.clear()

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              isSuccess: true,
              action,
              id: docId,
              uid: DEFAULT_UID,
              origin: payload.origin,
              catId: payload.catId,
              tags: payload.tags,
              meaningsCount: payload.meanings.length,
            }),
          },
        ],
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Failed to add vocabulary "${item.origin}": ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  },
)

server.tool(
  'add_vocabularies',
  'Batch add multiple vocabulary items to Enmory Firestore for the configured UID. Replaces existing items when the same origin already exists.',
  {
    items: z.array(VocabItemSchema).min(1).describe('List of vocabulary items to add or replace'),
    ensureTags: z
      .boolean()
      .optional()
      .default(true)
      .describe('Automatically add any new tags to user configuration'),
    skipDuplicateCheck: z
      .boolean()
      .optional()
      .default(false)
      .describe('Set true to force creating new documents instead of replacing existing ones'),
    autoImage: z
      .boolean()
      .optional()
      .default(true)
      .describe('Automatically fetch an illustrative image from Wikipedia into definition if no imageUrl/<img> is provided'),
  },
  async ({ items, ensureTags, skipDuplicateCheck, autoImage }) => {
    try {
      const existingMap = new Map()
      if (!skipDuplicateCheck) {
        const allVariants = Array.from(
          new Set(items.flatMap((it) => getOriginVariants(it.origin))),
        )
        const BATCH_LIMIT = 30
        for (let i = 0; i < allVariants.length; i += BATCH_LIMIT) {
          const chunk = allVariants.slice(i, i + BATCH_LIMIT)
          const snap = await getDocs(query(collection(db, 'items'), where('origin', 'in', chunk)))
          snap.forEach((docSnap) => {
            const data = docSnap.data()
            if (data.uid !== DEFAULT_UID) return
            const orig = String(data.origin || '')
              .trim()
              .toLowerCase()
            if (orig && !existingMap.has(orig)) {
              existingMap.set(orig, { id: docSnap.id, created_date: data.created_date })
            }
          })
        }
      }

      const allInputTags = Array.from(
        new Set(items.flatMap((it) => normalizeTags(it.tags || []))),
      )
      const canonicalTagList =
        ensureTags && allInputTags.length > 0
          ? await ensureTagsExist(DEFAULT_UID, allInputTags)
          : allInputTags
      const tagLookup = new Map(canonicalTagList.map((t) => [t.toLowerCase(), t]))

      const created = []
      const replaced = []
      const skipped = []

      const validEntries = []
      for (const item of items) {
        const trimmedOrigin = String(item.origin || '').trim()
        if (!trimmedOrigin) {
          skipped.push('(empty origin)')
          continue
        }
        const key = trimmedOrigin.toLowerCase()
        const resolvedTags = normalizeTags(item.tags || []).map(
          (t) => tagLookup.get(t.toLowerCase()) || t,
        )
        const existingDoc = !skipDuplicateCheck ? existingMap.get(key) || null : null
        validEntries.push({ item, key, resolvedTags, existingDoc })
      }

      // Build payloads in parallel chunks of 5 (speeds up Wikipedia image lookups)
      const payloads = []
      for (let i = 0; i < validEntries.length; i += 5) {
        const chunk = validEntries.slice(i, i + 5)
        const built = await Promise.all(
          chunk.map(({ item, resolvedTags, existingDoc }) =>
            buildItemPayload(item, DEFAULT_UID, resolvedTags, existingDoc, autoImage),
          ),
        )
        payloads.push(...built)
      }

      // Write to Firestore in batches (up to 400 per batch)
      const WRITE_BATCH_LIMIT = 400
      for (let i = 0; i < validEntries.length; i += WRITE_BATCH_LIMIT) {
        const batch = writeBatch(db)
        const end = Math.min(i + WRITE_BATCH_LIMIT, validEntries.length)
        for (let j = i; j < end; j++) {
          const { key, existingDoc } = validEntries[j]
          const payload = payloads[j]
          if (existingDoc) {
            batch.set(doc(db, 'items', existingDoc.id), payload)
            replaced.push({ id: existingDoc.id, origin: payload.origin, catId: payload.catId })
          } else {
            const newDocRef = doc(collection(db, 'items'))
            batch.set(newDocRef, payload)
            created.push({ id: newDocRef.id, origin: payload.origin, catId: payload.catId })
            existingMap.set(key, { id: newDocRef.id, created_date: payload.created_date })
          }
        }
        await batch.commit()
      }
      searchCache.clear()

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              isSuccess: true,
              uid: DEFAULT_UID,
              createdCount: created.length,
              replacedCount: replaced.length,
              skippedCount: skipped.length,
              created,
              replaced,
              skipped,
            }),
          },
        ],
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Failed to batch add vocabularies: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  },
)

server.tool(
  'search_vocabulary',
  'Search existing vocabulary items in Enmory Firestore for the configured UID.',
  {
    keyword: z.string().optional().default('').describe('Optional keyword to filter by origin'),
    limit: z.number().int().min(1).max(50).optional().default(10),
  },
  async ({ keyword, limit }) => {
    try {
      const kwRaw = keyword.trim()
      const kw = kwRaw.toLowerCase()
      const cacheKey = `${DEFAULT_UID}:${kw}:${limit}`
      const cached = searchCache.get(cacheKey)
      if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL_MS) {
        return { content: [{ type: 'text', text: cached.text }] }
      }

      const resultsMap = new Map()

      const collectDoc = (docSnap) => {
        const data = docSnap.data()
        if (data.uid !== DEFAULT_UID || resultsMap.has(docSnap.id)) return
        resultsMap.set(docSnap.id, {
          id: docSnap.id,
          origin: data.origin,
          catId: data.catId,
          tags: data.tags || [],
          meanings: (data.meanings || []).map((m) => ({
            typeId: m.typeId,
            definition: stripHtmlForSummary(m.definition, 160),
            translation: stripHtmlForSummary(m.translation, 160),
          })),
          created_date: data.created_date,
        })
      }

      if (!kw) {
        const snap = await getDocs(
          query(collection(db, 'items'), where('uid', '==', DEFAULT_UID), firestoreLimit(limit)),
        )
        snap.forEach(collectDoc)
      } else {
        const variants = getOriginVariants(kwRaw)
        const exactSnap = await getDocs(
          query(collection(db, 'items'), where('origin', 'in', variants)),
        )
        exactSnap.forEach(collectDoc)

        if (resultsMap.size < limit) {
          const prefixSnap = await getDocs(
            query(
              collection(db, 'items'),
              where('origin', '>=', kwRaw),
              where('origin', '<=', `${kwRaw}\uf8ff`),
              firestoreLimit(limit),
            ),
          )
          prefixSnap.forEach(collectDoc)
        }
      }

      const results = Array.from(resultsMap.values())
      results.sort((a, b) => (b.created_date || 0) - (a.created_date || 0))

      const text = JSON.stringify({
        uid: DEFAULT_UID,
        totalMatched: results.length,
        items: results.slice(0, limit),
      })
      searchCache.set(cacheKey, { text, timestamp: Date.now() })

      return {
        content: [{ type: 'text', text }],
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Failed to search vocabulary: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  },
)

server.tool(
  'list_tags',
  'List all vocabulary tags configured for the current UID in Enmory.',
  {},
  async () => {
    try {
      const tags = await getUserTags(DEFAULT_UID)
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              uid: DEFAULT_UID,
              count: tags.length,
              tags: tags.map((t) => ({ name: t.name, value: t.value, color: t.color })),
            }),
          },
        ],
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Failed to list tags: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  },
)

server.tool(
  'get_exam_blueprint',
  'Get the official structure (sections, parts, question counts, option counts, timing, authoring format) of an exam type so you can build a complete test with create_exam. Presets: TOEIC, IELTS (academic|general), TOEFL, TOPIK (I|II), HSK (level 1-6; "HKS" is accepted as a typo). Call it with no examType to list presets. Default scope is "full" (the whole test).',
  {
    examType: z.string().optional().describe('TOEIC, IELTS, TOEFL, TOPIK, HSK, ... Omit to list the supported exams.'),
    variant: z
      .string()
      .optional()
      .describe('IELTS: academic|general. TOPIK: I|II. HSK: 1-6 (required). TOEIC/TOEFL: not needed.'),
    scope: z
      .enum(SCOPES)
      .optional()
      .default('full')
      .describe('full = whole test (default); section = only the sections in include; part = only the parts in include; custom = free counts'),
    include: z
      .array(z.string())
      .optional()
      .default([])
      .describe('Section keys (scope=section, e.g. ["listening"]) or part keys (scope=part, e.g. ["5","6"])'),
  },
  async ({ examType, variant, scope, include }) => {
    try {
      if (!examType) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                supported: Object.entries(SUPPORTED_EXAMS).map(([type, info]) => ({ examType: type, ...info })),
                note: 'Other exam types are accepted by create_exam with scope "custom" (you define the part keys).',
              }),
            },
          ],
        }
      }
      const { type, blueprint } = resolveBlueprint(examType, variant)
      if (!blueprint) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                examType: type,
                preset: false,
                note: `No preset for ${type}. Use create_exam with scope "custom" and your own parts (key, name, section, items).`,
                supported: Object.keys(SUPPORTED_EXAMS),
              }),
            },
          ],
        }
      }
      const scopeInfo = resolveScope(blueprint, scope, include)
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              ...describeBlueprint(blueprint, scopeInfo),
              howToBuild:
                'Call create_exam once per part (or a few parts) - a full test is too big for one call. First call returns examId; pass it back for the remaining parts. Re-sending a part key replaces that part.',
              partsShape: EXAM_ITEM_SHAPE,
            }),
          },
        ],
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Failed to get blueprint: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  },
)

server.tool(
  'create_exam',
  `Create (or extend) a practice exam set for the configured UID from questions YOU have written, validated against the official structure of the exam. Default scope is "full" = the complete test. Call get_exam_blueprint first to see the parts and counts. A full test is large: send it part by part - the first call creates the exam and returns examId, later calls pass examId to add parts (re-sending a part key replaces it). The response reports per-part progress and which parts are still missing, so keep calling until complete=true. TOEIC is saved to Firestore "${TOEIC_EXAMS_COLLECTION}" (the web app shows it under "Bộ đề luyện thi"); every other exam goes to "exam_sets" (no web viewer yet). Write prompts/passages in the exam's language and explanations in Vietnamese. Real audio/photos are not produced: give listening items an audioScript transcript, and Part 1 style photos via imageUrl or an inline imageSvg. Parts shape example: ${EXAM_ITEM_SHAPE}`,
  {
    examType: z.string().min(1).describe('TOEIC, IELTS, TOEFL, TOPIK, HSK (or "HKS"), ... Free text for other exams (needs scope "custom").'),
    variant: z
      .string()
      .optional()
      .describe('IELTS: academic|general. TOPIK: I|II. HSK: 1-6 (required). Ignored for TOEIC/TOEFL. Omit when appending (taken from the exam).'),
    parts: z.array(ExamPartSchema).min(1).describe('Parts to add or replace in this call'),
    title: z.string().optional().describe('Exam title (default: "<exam> - Full Test")'),
    level: z.string().optional().describe('Target level/score, e.g. TOEIC "600-750", IELTS "6.5", TOPIK "Level 4"'),
    topic: z.string().optional().describe('Theme of the test, e.g. "Business & finance"'),
    description: z.string().optional().describe('Optional description (default is generated)'),
    durationMinutes: z.number().int().min(1).max(600).optional().describe('Minutes allowed. Default: the official duration of the exam, or 120 for exams without a preset'),
    scope: z
      .enum(SCOPES)
      .optional()
      .describe('full (default when creating) | section | part | custom. When appending it defaults to the exam\'s stored scope.'),
    include: z
      .array(z.string())
      .optional()
      .describe('Section keys (scope=section) or part keys (scope=part)'),
    examId: z
      .string()
      .optional()
      .describe('Id returned by an earlier create_exam call: add/replace parts of that exam instead of creating a new one'),
    dryRun: z
      .boolean()
      .optional()
      .default(false)
      .describe('Validate and report progress without writing to Firestore'),
  },
  (args) =>
    runExamExclusive(async () => {
      try {
        const { type: parsedType } = parseExamType(args.examType, args.variant)
        const collectionName = describeCollection(parsedType)

        let existing = null
        if (args.examId) {
          const snap = await getDoc(doc(db, collectionName, args.examId))
          if (!snap.exists() || snap.data().is_deleted) {
            throw new ExamInputError(`Exam "${args.examId}" was not found in ${collectionName}.`)
          }
          existing = snap.data()
          if (existing.uid !== DEFAULT_UID) {
            throw new ExamInputError(`Exam "${args.examId}" belongs to another user and cannot be modified here.`)
          }
        }

        const { type, blueprint } = resolveBlueprint(args.examType, args.variant || existing?.variant)
        if (existing?.variant && blueprint && existing.variant !== blueprint.variant) {
          throw new ExamInputError(
            `Exam "${args.examId}" is ${type} ${existing.variant}, not ${blueprint.variant}.`,
          )
        }

        const scopeInfo = resolveScope(blueprint, args.scope ?? existing?.scope ?? 'full', args.include ?? existing?.include ?? [])
        const { parts, warnings: partWarnings } = normalizeParts(args.parts, scopeInfo.specs)

        const level = args.level?.trim() || undefined
        const topic = args.topic?.trim() || undefined
        const meta = {
          title: args.title?.trim() || (existing ? undefined : defaultTitle(blueprint, type, scopeInfo)),
          description: args.description?.trim() ?? (existing ? undefined : defaultDescription({ topic, level })),
          level,
          topic,
          durationMinutes: args.durationMinutes,
          variant: blueprint ? undefined : args.variant?.trim(),
        }

        const built = applyParts({
          type,
          blueprint,
          scopeInfo,
          existing,
          parts,
          meta,
          uid: DEFAULT_UID,
          now: Date.now(),
        })
        const payload = removeUndefinedFields(built.doc)
        const sizeBytes = assertDocSize(payload)
        const progress = buildProgress({ scopeInfo, counts: built.counts, totalQuestions: built.totalQuestions })

        let examId = args.examId
        let action = existing ? 'updated' : 'created'
        if (args.dryRun) {
          action = 'validated (dry run, nothing written)'
        } else if (existing) {
          await setDoc(doc(db, collectionName, args.examId), payload)
        } else {
          const docRef = await addDoc(collection(db, collectionName), payload)
          examId = docRef.id
        }

        let nextStep
        if (args.dryRun) nextStep = 'Dry run only. Repeat the call without dryRun to save.'
        else if (progress.complete === false) {
          nextStep = `Incomplete. Call create_exam again with examId="${examId}" and parts for: ${progress.remainingParts.join(', ')}.`
        } else if (progress.complete === true) nextStep = 'Exam is complete.'

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                isSuccess: true,
                action,
                examId: args.dryRun ? undefined : examId,
                collection: collectionName,
                uid: DEFAULT_UID,
                examType: type,
                variant: payload.variant,
                title: payload.title,
                scope: scopeInfo.scope,
                include: scopeInfo.include,
                viewableInWebapp: type === 'TOEIC',
                sizeKB: Math.round(sizeBytes / 1024),
                progress,
                warnings: [...scopeInfo.warnings, ...partWarnings],
                nextStep,
              }),
            },
          ],
        }
      } catch (error) {
        const isInput = error instanceof ExamInputError
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: isInput
                ? `Invalid exam input (nothing was written):\n${error.message}`
                : `Failed to create exam: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        }
      }
    }),
)

server.tool(
  'create_interactive_quiz',
  `Create an Interactive Quiz set (short practice quiz) for the configured UID in the Firestore collection "${QUIZ_COLLECTION}", in the same shape the webapp's Interactive Quiz stores. Question types: "multiple-choice" (prompt, 2-6 distinct options without "A." prefixes, answerIndex 0-based), "fill-blank" (prompt with exactly one gap "____", answers = every accepted answer, first is canonical; the dashes shown to the learner follow the letter count of answers[0]) and "word-order" (prompt "Put the words in the correct order.", answers[0] = the correct sentence of 3-16 words). Every question needs explanation (English), explanationVi (Vietnamese) and translationVi (Vietnamese translation of the full sentence). The webapp default is 20 questions. Any invalid question rejects the whole call and nothing is written. Use dryRun to validate only.`,
  {
    topic: z
      .string()
      .describe(`What the quiz is about, shown as its label (max ${TOPIC_MAX_LENGTH} characters).`),
    questions: z
      .array(
        z.object({
          type: z.enum(QUIZ_TYPES).describe('multiple-choice | fill-blank | word-order'),
          prompt: z.string().describe('Question text. fill-blank: a sentence with exactly one "____".'),
          options: z.array(z.string()).optional().describe('multiple-choice only: 2-6 distinct options.'),
          answerIndex: z
            .number()
            .int()
            .optional()
            .describe('multiple-choice only: 0-based index of the correct option.'),
          answers: z
            .array(z.string())
            .optional()
            .describe('fill-blank / word-order: accepted answers, the first one is canonical.'),
          explanation: z.string().describe('Why the answer is right, in English.'),
          explanationVi: z.string().describe('The explanation in Vietnamese.'),
          translationVi: z.string().describe('Vietnamese translation of the complete sentence.'),
        }),
      )
      .describe(`1 to ${MAX_QUESTIONS} questions.`),
    dryRun: z.boolean().optional().describe('Validate only, write nothing. Default false.'),
  },
  async (args) => {
    try {
      const { doc: quizDoc, countByType } = buildQuizDoc({
        topic: args.topic,
        questions: args.questions,
        uid: DEFAULT_UID,
        now: Date.now(),
      })
      const payload = removeUndefinedFields(quizDoc)

      let quizId
      if (!args.dryRun) {
        const docRef = await addDoc(collection(db, QUIZ_COLLECTION), payload)
        quizId = docRef.id
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              isSuccess: true,
              action: args.dryRun ? 'validated (dry run, nothing written)' : 'created',
              quizId,
              collection: QUIZ_COLLECTION,
              uid: DEFAULT_UID,
              topic: payload.topic,
              questionCount: payload.questionCount,
              countByType,
            }),
          },
        ],
      }
    } catch (error) {
      const isInput = error instanceof QuizInputError
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: isInput
              ? `Invalid quiz input (nothing was written):\n${error.message}`
              : `Failed to create interactive quiz: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  },
)

const transport = new StdioServerTransport()
await server.connect(transport)
console.error(`enmory-mcp server started (UID: ${DEFAULT_UID}, project: ${FIREBASE_CONFIG.projectId})`)
