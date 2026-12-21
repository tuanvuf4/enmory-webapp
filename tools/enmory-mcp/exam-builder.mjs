// Validation + document building for exam sets. Pure functions: no Firebase, no I/O.
import crypto from 'node:crypto'
import { formatRange, inRange, rangeOf } from './exam-blueprints.mjs'

export const TOEIC_COLLECTION = 'toeic_exams'
export const EXAM_SETS_COLLECTION = 'exam_sets'
// Used when the caller gives no durationMinutes and the exam has no official duration (custom exams).
export const DEFAULT_DURATION_MINUTES = 120

const OPTION_LETTERS = 'ABCDEFGHIJ'
const CIRCLED_DIGITS = '①②③④⑤⑥⑦⑧⑨⑩'
const TOEIC_GROUPED_PARTS = new Set([3, 4, 6, 7])
const MAX_REPORTED_ERRORS = 25
// Firestore hard limit is 1 MiB per document; keep a safety margin.
const MAX_DOC_BYTES = 950_000

const CHOICE_TYPES = new Set(['MCQ', 'MATCHING'])
const TEXT_ANSWER_TYPES = new Set(['FILL', 'SHORT'])
const FIXED_ANSWER_TYPES = {
  TF: ['TRUE', 'FALSE'],
  TFNG: ['TRUE', 'FALSE', 'NOT GIVEN'],
  YNNG: ['YES', 'NO', 'NOT GIVEN'],
}

export class ExamInputError extends Error {
  constructor(messages) {
    const list = [].concat(messages)
    const shown = list.slice(0, MAX_REPORTED_ERRORS)
    if (list.length > shown.length)
      shown.push(`... and ${list.length - shown.length} more error(s)`)
    super(shown.join('\n'))
    this.name = 'ExamInputError'
  }
}

const shortId = (prefix) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`
const clean = (value) => String(value ?? '').trim()
const orUndefined = (value) => (value ? value : undefined)

// ------------------------------------------------------------ answers & options

function stripOptionPrefixes(options) {
  const prefixed = options.every((text, i) => {
    const m = text.match(/^\(?([A-Za-z])[).:]\s+/)
    return m && m[1].toUpperCase() === OPTION_LETTERS[i]
  })
  return prefixed ? options.map((text) => text.replace(/^\(?[A-Za-z][).:]\s+/, '')) : options
}

/** "B", "(b)", "2", "②" or the exact option text -> option letter, or null. */
function resolveChoiceAnswer(raw, options) {
  const text = clean(Array.isArray(raw) ? raw[0] : raw)
  if (!text) return null

  const letter = text.match(/^\(?([A-Za-z])\)?[.:]?$/)
  if (letter) {
    const idx = OPTION_LETTERS.indexOf(letter[1].toUpperCase())
    if (idx >= 0 && idx < options.length) return OPTION_LETTERS[idx]
  }

  const byText = options.findIndex((o) => o.toLowerCase() === text.toLowerCase())
  if (byText >= 0) return OPTION_LETTERS[byText]

  // Options that carry their own label, e.g. IELTS headings "ii. Causes of ..." answered as "ii"
  const lower = text.toLowerCase()
  const byLabel = options.findIndex(
    (o) => o.toLowerCase().startsWith(lower) && /^[.):\s-]/.test(o.slice(text.length)),
  )
  if (byLabel >= 0) return OPTION_LETTERS[byLabel]

  let idx = -1
  if (/^\d{1,2}$/.test(text)) idx = Number(text) - 1
  else if (text.length === 1 && CIRCLED_DIGITS.includes(text)) idx = CIRCLED_DIGITS.indexOf(text)
  return idx >= 0 && idx < options.length ? OPTION_LETTERS[idx] : null
}

function resolveFixedAnswer(raw, type) {
  const text = clean(Array.isArray(raw) ? raw[0] : raw)
    .toUpperCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
  const aliases = {
    T: 'TRUE',
    Y: 'YES',
    F: 'FALSE',
    N: 'NO',
    NG: 'NOT GIVEN',
    NOTGIVEN: 'NOT GIVEN',
    '√': 'TRUE',
    '✓': 'TRUE',
    '×': 'FALSE',
    '✗': 'FALSE',
    对: 'TRUE',
    错: 'FALSE',
  }
  let value = aliases[text] || text
  // T/F style types use TRUE/FALSE; Yes/No style types use YES/NO
  if (type === 'YNNG') value = { TRUE: 'YES', FALSE: 'NO' }[value] || value
  else value = { YES: 'TRUE', NO: 'FALSE' }[value] || value
  return FIXED_ANSWER_TYPES[type].includes(value) ? value : null
}

// ------------------------------------------------------------ normalisation

function normalizeQuestion(raw, ctx) {
  const { path, index, spec, sharedOptions, errors } = ctx
  const type = raw.type || 'MCQ'

  if (spec && !spec.types.includes(type)) {
    errors.push(`${path}: type ${type} is not allowed here (allowed: ${spec.types.join(', ')})`)
  }

  let prompt = clean(raw.prompt)
  if (!prompt && spec?.defaultPrompt) prompt = spec.defaultPrompt.replace('{n}', String(index))
  if (!prompt) errors.push(`${path}: prompt is required`)

  const question = {
    type,
    prompt,
    explanation: clean(raw.explanation),
    sampleAnswer: orUndefined(clean(raw.sampleAnswer)),
    rubric: orUndefined(clean(raw.rubric)),
  }

  if (CHOICE_TYPES.has(type)) {
    let options = (raw.options?.length ? raw.options : sharedOptions || [])
      .map(clean)
      .filter(Boolean)
    if (options.length === 0 && spec?.autoOptions) {
      options = Array.from(
        { length: spec.options },
        (_, i) => `(${OPTION_LETTERS[i]}) ${spec.autoOptions} ${OPTION_LETTERS[i]}`,
      )
    } else {
      options = stripOptionPrefixes(options)
    }
    if (options.length < 2) {
      errors.push(`${path}: ${type} needs at least 2 options (or sharedOptions on the item)`)
    } else if (spec?.options && options.length !== spec.options) {
      errors.push(`${path}: this part needs exactly ${spec.options} options, got ${options.length}`)
    }
    question.options = options
    const answer = resolveChoiceAnswer(raw.answer, options)
    if (!answer) {
      errors.push(
        `${path}: answer ${JSON.stringify(raw.answer)} does not match any option (use a letter A-${OPTION_LETTERS[Math.max(options.length, 1) - 1]})`,
      )
    }
    question.answer = answer
  } else if (FIXED_ANSWER_TYPES[type]) {
    const answer = resolveFixedAnswer(raw.answer, type)
    if (!answer)
      errors.push(`${path}: answer must be one of ${FIXED_ANSWER_TYPES[type].join(' / ')}`)
    question.answer = answer
  } else if (TEXT_ANSWER_TYPES.has(type)) {
    const answers = []
      .concat(raw.answer ?? [])
      .map(clean)
      .filter(Boolean)
    if (answers.length === 0)
      errors.push(`${path}: answer is required (string or list of accepted answers)`)
    question.answer = answers
  }
  // WRITING / SPEAKING have no fixed answer

  return question
}

function svgToDataUrl(svg) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

function normalizeItem(raw, ctx) {
  const { path, spec, errors, counters } = ctx
  const passages = (raw.passages || []).map(clean).filter(Boolean)
  const audioScript = clean(raw.audioScript)
  const audioUrl = clean(raw.audioUrl)
  let imageUrl = clean(raw.imageUrl)

  if (!imageUrl && raw.imageSvg) {
    const svg = clean(raw.imageSvg)
    if (/<svg[\s>]/i.test(svg) && /<\/svg>\s*$/i.test(svg)) imageUrl = svgToDataUrl(svg)
    else errors.push(`${path}: imageSvg must be complete <svg ...>...</svg> markup`)
  }

  const stimulus = spec?.stimulus || 'none'
  if (stimulus.includes('audio') && !audioScript && !audioUrl) {
    errors.push(`${path}: audioScript (transcript) or audioUrl is required for listening items`)
  }
  if (stimulus.includes('passage') && passages.length === 0) {
    errors.push(`${path}: passages is required for reading items`)
  }
  if (stimulus.includes('image') && !imageUrl) counters.missingImage += 1

  const rawQuestions = raw.questions || []
  if (
    spec?.questionsPerItem !== undefined &&
    !inRange(rawQuestions.length, spec.questionsPerItem)
  ) {
    errors.push(
      `${path}: expected ${formatRange(spec.questionsPerItem)} question(s) per item, got ${rawQuestions.length}`,
    )
  }

  const sharedOptions = (raw.sharedOptions || []).map(clean).filter(Boolean)
  const questions = rawQuestions.map((q, i) =>
    normalizeQuestion(q, {
      path: `${path} > Q${i + 1}`,
      index: i + 1,
      spec,
      sharedOptions,
      errors,
    }),
  )

  return {
    title: orUndefined(clean(raw.title)),
    instructions: orUndefined(clean(raw.instructions)),
    passages: passages.length > 0 ? passages : undefined,
    audioScript: orUndefined(audioScript),
    audioUrl: orUndefined(audioUrl),
    imageUrl: orUndefined(imageUrl),
    sharedOptions: sharedOptions.length > 0 ? sharedOptions : undefined,
    questions,
  }
}

/**
 * Validate create_exam `parts` against the blueprint specs allowed by the scope.
 * Throws ExamInputError listing every problem (nothing is written when it throws).
 */
export function normalizeParts(partsInput, allowedSpecs) {
  const errors = []
  const warnings = []
  const seen = new Set()
  const parts = []

  partsInput.forEach((rawPart, pIdx) => {
    const keyRaw = clean(rawPart.key).replace(/^part\s*/i, '')
    const label = `parts[${pIdx}] "${keyRaw}"`
    let spec = null
    if (allowedSpecs) {
      spec = allowedSpecs.find((s) => s.key.toLowerCase() === keyRaw.toLowerCase()) || null
      if (!spec) {
        errors.push(
          `${label}: unknown part key for this exam/scope. Valid keys: ${allowedSpecs.map((s) => s.key).join(', ')}`,
        )
        return
      }
    }
    const key = spec ? spec.key : keyRaw
    if (seen.has(key)) {
      errors.push(`${label}: duplicate part key in the same call`)
      return
    }
    seen.add(key)

    const counters = { missingImage: 0 }
    const items = rawPart.items.map((rawItem, iIdx) =>
      normalizeItem(rawItem, { path: `Part ${key} > item ${iIdx + 1}`, spec, errors, counters }),
    )
    if (counters.missingImage > 0) {
      warnings.push(
        `Part ${key}: ${counters.missingImage} item(s) have no image (imageUrl / imageSvg) and will show without a picture.`,
      )
    }
    parts.push({
      key,
      name: spec?.name || clean(rawPart.name) || `Part ${key}`,
      section: spec?.section || clean(rawPart.section) || 'main',
      items,
    })
  })

  if (errors.length > 0) throw new ExamInputError(errors)
  return { parts, warnings }
}

// ------------------------------------------------------------ TOEIC (IToeicExam shape)

// Single questions (Part 1, 2, 5) carry their own media; grouped questions keep it on the group.
function toToeicQuestion(partNumber, item, q, grouped) {
  return {
    id: shortId(`p${partNumber}q`),
    part: partNumber,
    questionNumber: 0,
    prompt: q.prompt,
    imageUrl: grouped ? undefined : item.imageUrl,
    audioUrl: grouped ? undefined : item.audioUrl,
    audioScript: grouped ? undefined : item.audioScript,
    options: q.options.map((text, i) => ({ key: OPTION_LETTERS[i], text })),
    correctAnswer: q.answer,
    explanation: q.explanation,
  }
}

function toToeicGroup(partNumber, item) {
  const listening = partNumber === 3 || partNumber === 4
  return {
    id: shortId(`p${partNumber}g`),
    part: partNumber,
    title: item.title,
    passages: listening ? undefined : item.passages,
    imageUrl: item.imageUrl,
    audioUrl: listening ? item.audioUrl : undefined,
    audioScript: listening ? item.audioScript : undefined,
    questions: item.questions.map((q) => toToeicQuestion(partNumber, item, q, true)),
  }
}

function applyToeic({ existing, parts, meta, uid, now, blueprint, scopeInfo }) {
  const replaced = new Set(parts.map((p) => Number(p.key)))
  const singles = (existing?.questions || []).filter((q) => !replaced.has(q.part))
  const groups = (existing?.passageGroups || []).filter((g) => !replaced.has(g.part))

  for (const part of parts) {
    const n = Number(part.key)
    if (TOEIC_GROUPED_PARTS.has(n)) {
      groups.push(...part.items.map((item) => toToeicGroup(n, item)))
    } else {
      for (const item of part.items)
        singles.push(...item.questions.map((q) => toToeicQuestion(n, item, q, false)))
    }
  }

  // Number Part 1 -> Part 7 exactly like ToeicExamBuilder.handleSaveExam
  let counter = 1
  const numberedSingles = []
  const numberedGroups = []
  for (let n = 1; n <= 7; n++) {
    if (TOEIC_GROUPED_PARTS.has(n)) {
      for (const g of groups.filter((x) => x.part === n)) {
        numberedGroups.push({
          ...g,
          questions: g.questions.map((q) => ({ ...q, questionNumber: counter++ })),
        })
      }
    } else {
      for (const q of singles.filter((x) => x.part === n))
        numberedSingles.push({ ...q, questionNumber: counter++ })
    }
  }

  const counts = new Map()
  for (const q of numberedSingles) counts.set(String(q.part), (counts.get(String(q.part)) || 0) + 1)
  for (const g of numberedGroups)
    counts.set(String(g.part), (counts.get(String(g.part)) || 0) + g.questions.length)

  const doc = {
    ...(existing || {}),
    uid,
    title: meta.title || existing?.title,
    description: meta.description ?? existing?.description ?? '',
    targetScore: meta.level || existing?.targetScore,
    durationMinutes: meta.durationMinutes || existing?.durationMinutes || blueprint.durationMinutes,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    is_deleted: false,
    examType: 'TOEIC',
    variant: blueprint.variant,
    scope: scopeInfo.scope,
    include: scopeInfo.include,
    questions: numberedSingles,
    passageGroups: numberedGroups,
  }
  return { doc, counts, totalQuestions: counter - 1 }
}

// ------------------------------------------------------------ generic exam_sets shape

function toGenericQuestion(q) {
  return {
    id: shortId('q'),
    number: 0,
    type: q.type,
    prompt: q.prompt,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation,
    sampleAnswer: q.sampleAnswer,
    rubric: q.rubric,
  }
}

function toGenericPart(part) {
  return {
    key: part.key,
    name: part.name,
    section: part.section,
    items: part.items.map((item) => ({
      id: shortId('i'),
      title: item.title,
      instructions: item.instructions,
      passages: item.passages,
      audioScript: item.audioScript,
      audioUrl: item.audioUrl,
      imageUrl: item.imageUrl,
      sharedOptions: item.sharedOptions,
      questions: item.questions.map(toGenericQuestion),
    })),
  }
}

function applyGeneric({ existing, parts, meta, uid, now, type, blueprint, scopeInfo }) {
  const replaced = new Map(parts.map((p) => [p.key, toGenericPart(p)]))
  const merged = []
  for (const old of existing?.parts || []) merged.push(replaced.get(old.key) || old)
  for (const [key, part] of replaced) if (!merged.some((p) => p.key === key)) merged.push(part)

  const order = (key) => {
    const idx = blueprint ? blueprint.parts.findIndex((p) => p.key === key) : -1
    return idx >= 0 ? idx : Number.MAX_SAFE_INTEGER
  }
  const sorted = merged
    .map((part, i) => ({ part, i }))
    .sort((a, b) => order(a.part.key) - order(b.part.key) || a.i - b.i)
    .map(({ part }) => part)

  const sections = blueprint
    ? blueprint.sections
    : Array.from(new Set(sorted.map((p) => p.section))).map((key) => ({ key, name: key }))

  // Number questions per section (restarts at each section, like the real papers)
  const next = new Map(sections.map((s) => [s.key, s.numberFrom || 1]))
  const counts = new Map()
  let totalQuestions = 0
  const numbered = sorted.map((part) => ({
    ...part,
    items: part.items.map((item) => ({
      ...item,
      questions: item.questions.map((q) => {
        const number = next.get(part.section) ?? 1
        next.set(part.section, number + 1)
        counts.set(part.key, (counts.get(part.key) || 0) + 1)
        totalQuestions += 1
        return { ...q, number }
      }),
    })),
  }))

  const doc = {
    ...(existing || {}),
    uid,
    examType: type,
    variant: blueprint?.variant || meta.variant || '',
    title: meta.title || existing?.title,
    description: meta.description ?? existing?.description ?? '',
    level: meta.level || existing?.level,
    topic: meta.topic || existing?.topic,
    durationMinutes:
      meta.durationMinutes ||
      existing?.durationMinutes ||
      blueprint?.durationMinutes ||
      DEFAULT_DURATION_MINUTES,
    scope: scopeInfo.scope,
    include: scopeInfo.include,
    sections,
    parts: numbered,
    totalQuestions,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    is_deleted: false,
  }
  return { doc, counts, totalQuestions }
}

// ------------------------------------------------------------ public API

export function describeCollection(type) {
  return type === 'TOEIC' ? TOEIC_COLLECTION : EXAM_SETS_COLLECTION
}

export function defaultTitle(blueprint, type, scopeInfo) {
  const base = blueprint?.label || type
  if (scopeInfo.scope === 'full') return `${base} - Full Test`
  if (scopeInfo.include.length > 0) return `${base} - ${scopeInfo.include.join(', ')}`
  return `${base} - Practice`
}

export function defaultDescription({ topic, level }) {
  const bits = ['Đề thi tạo bằng Claude']
  if (topic) bits.push(`Chủ đề: ${topic}`)
  if (level) bits.push(`Mục tiêu: ${level}`)
  return bits.join(' • ')
}

/**
 * Merge validated parts into an exam document (new or existing). Parts with the same key are replaced.
 * @returns {{ doc: object, counts: Map<string, number>, totalQuestions: number }}
 */
export function applyParts(args) {
  return args.type === 'TOEIC' ? applyToeic(args) : applyGeneric(args)
}

/** Compare per-part question counts with the blueprint (only for enforced scopes). */
export function buildProgress({ scopeInfo, counts, totalQuestions }) {
  if (!scopeInfo.enforce) {
    return {
      complete: null,
      totalQuestions,
      parts: Array.from(counts, ([key, have]) => ({ key, have, status: 'not enforced' })),
      remainingParts: [],
    }
  }
  let expectedMin = 0
  let expectedMax = 0
  const parts = scopeInfo.specs.map((spec) => {
    const have = counts.get(spec.key) || 0
    const [lo, hi] = rangeOf(spec.questions)
    expectedMin += lo
    expectedMax += hi
    const status = have === 0 ? 'missing' : have < lo ? 'short' : have > hi ? 'over' : 'ok'
    return { key: spec.key, name: spec.name, have, expected: formatRange(spec.questions), status }
  })
  return {
    complete: parts.every((p) => p.status === 'ok'),
    totalQuestions,
    expectedQuestions: expectedMin === expectedMax ? expectedMin : `${expectedMin}-${expectedMax}`,
    parts,
    remainingParts: parts.filter((p) => p.status !== 'ok').map((p) => p.key),
  }
}

export function assertDocSize(doc) {
  const bytes = Buffer.byteLength(JSON.stringify(doc), 'utf8')
  if (bytes > MAX_DOC_BYTES) {
    throw new ExamInputError(
      `Exam document is ${Math.round(bytes / 1024)} KB, above the Firestore ~1 MB limit. Drop large imageSvg/audio data URLs or split the exam.`,
    )
  }
  return bytes
}
