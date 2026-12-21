// Reference blueprints (official structure) for the exam types enmory-mcp can build.
// Pure data + resolvers: no Firebase, no I/O.
//
// Part spec fields:
//   key               id used in create_exam `parts[].key`
//   section           section the part belongs to (see blueprint.sections)
//   questions         expected total questions in the part (number or [min, max])
//   questionsPerItem  allowed questions per item (number or [min, max]) - enforced
//   options           required option count for MCQ questions (null = free)
//   types             allowed question types
//   stimulus          what every item must carry: audio | passage | audio+passage | audio+image | none
//   autoOptions       when options are omitted, fill "(A) <label> A" placeholders (TOEIC Part 1/2)
//   defaultPrompt     prompt used when a question omits it ({n} = question index inside the item)

export const SCOPES = ['full', 'section', 'part', 'custom']

export function rangeOf(value) {
  return Array.isArray(value) ? [value[0], value[1]] : [value, value]
}

export function inRange(n, value) {
  const [lo, hi] = rangeOf(value)
  return n >= lo && n <= hi
}

export function formatRange(value) {
  const [lo, hi] = rangeOf(value)
  return lo === hi ? String(lo) : `${lo}-${hi}`
}

const MCQ = ['MCQ']

function spec(key, name, section, fields) {
  const s = { key, name, section, options: null, types: MCQ, stimulus: 'none', ...fields }
  if (s.questions === undefined) {
    s.questions = s.items * (Array.isArray(s.questionsPerItem) ? 0 : s.questionsPerItem)
  }
  return s
}

// ---------------------------------------------------------------- TOEIC

function toeicBlueprint() {
  return {
    examType: 'TOEIC',
    variant: 'lr',
    label: 'TOEIC Listening & Reading',
    durationMinutes: 120,
    storage: 'toeic_exams',
    numbering: 'exam',
    levels: ['450-600', '600-750', '750-900+'],
    sections: [
      { key: 'listening', name: 'Listening', durationMinutes: 45 },
      { key: 'reading', name: 'Reading', durationMinutes: 75 },
    ],
    parts: [
      spec('1', 'Photographs', 'listening', {
        items: 6,
        questionsPerItem: 1,
        options: 4,
        stimulus: 'audio+image',
        autoOptions: 'Statement',
        defaultPrompt:
          'Look at the picture and listen to the four statements. Choose the best description.',
        format:
          'One item per photo. audioScript = four statements, one per line ("A: ...\\nB: ...\\nC: ...\\nD: ..."), exactly one accurate. Give the photo via imageUrl or an inline imageSvg illustration (no text in it). options may be omitted.',
      }),
      spec('2', 'Question-Response', 'listening', {
        items: 25,
        questionsPerItem: 1,
        options: 3,
        stimulus: 'audio',
        autoOptions: 'Response',
        defaultPrompt: 'Listen to the question and choose the best response.',
        format:
          'One item per question. audioScript = "<question or statement>\\nA: ...\\nB: ...\\nC: ...". Mix Wh-, Yes/No, tag questions and indirect answers. options may be omitted (3 choices A-C).',
      }),
      spec('3', 'Conversations', 'listening', {
        items: 13,
        questionsPerItem: 3,
        options: 4,
        stimulus: 'audio',
        format:
          'One item per conversation: audioScript = dialogue lines ("Woman: ...\\nMan: ..."), 4-6 turns, then exactly 3 questions with 4 options.',
      }),
      spec('4', 'Talks', 'listening', {
        items: 10,
        questionsPerItem: 3,
        options: 4,
        stimulus: 'audio',
        format:
          'One item per talk (announcement, voicemail, ad, tour, meeting excerpt): audioScript = monologue of 70-100 words, then exactly 3 questions with 4 options.',
      }),
      spec('5', 'Incomplete Sentences', 'reading', {
        items: 30,
        questionsPerItem: 1,
        options: 4,
        format:
          'One item per sentence. prompt = sentence containing "_______" for the blank. Mix grammar (word form, tense, preposition, conjunction) and business vocabulary.',
      }),
      spec('6', 'Text Completion', 'reading', {
        items: 4,
        questionsPerItem: 4,
        options: 4,
        stimulus: 'passage',
        defaultPrompt: 'Choose the best option for blank [{n}].',
        format:
          'One item per passage (email, memo, notice, article): passages = [text with blanks "[1] _______" ... "[4] _______"], then exactly 4 questions; one blank tests inserting a full sentence.',
      }),
      spec('7', 'Reading Comprehension', 'reading', {
        items: 15,
        questionsPerItem: [2, 5],
        questions: 54,
        options: 4,
        stimulus: 'passage',
        format:
          'Official mix: 10 single passages (2-4 questions each, 29 total), 2 double passages (5 each), 3 triple passages (5 each). passages = one string per document (1, 2 or 3 strings).',
      }),
    ],
    notes: [
      'Written to Firestore collection toeic_exams in the exact IToeicExam shape - the web app shows it immediately under "Bộ đề luyện thi".',
      'Question numbers are assigned automatically across the whole exam (Part 1 -> Part 7).',
    ],
  }
}

// ---------------------------------------------------------------- IELTS

const IELTS_READING_TYPES = ['MCQ', 'TFNG', 'YNNG', 'FILL', 'SHORT', 'MATCHING']
const IELTS_LISTENING_TYPES = ['MCQ', 'FILL', 'SHORT', 'MATCHING']

function ieltsBlueprint(variant) {
  const general = variant === 'general'
  const readingCounts = general ? [14, 13, 13] : [13, 13, 14]
  const readingNames = general
    ? [
        'Section 1 - Everyday texts',
        'Section 2 - Work-related texts',
        'Section 3 - Long general-interest text',
      ]
    : ['Passage 1', 'Passage 2', 'Passage 3']
  return {
    examType: 'IELTS',
    variant,
    label: general ? 'IELTS General Training' : 'IELTS Academic',
    durationMinutes: 164,
    storage: 'exam_sets',
    numbering: 'section',
    levels: ['5.0-5.5', '6.0-6.5', '7.0-7.5', '8.0+'],
    sections: [
      { key: 'listening', name: 'Listening', durationMinutes: 30 },
      { key: 'reading', name: 'Reading', durationMinutes: 60 },
      { key: 'writing', name: 'Writing', durationMinutes: 60 },
      { key: 'speaking', name: 'Speaking', durationMinutes: 14 },
    ],
    parts: [
      spec('L1', 'Listening Section 1 - Social conversation (2 speakers)', 'listening', {
        items: 1,
        questionsPerItem: 10,
        types: IELTS_LISTENING_TYPES,
        stimulus: 'audio',
        format:
          'One item: audioScript = full transcript, 10 questions (form/note completion, MCQ). Put the question-type instruction in each prompt.',
      }),
      spec('L2', 'Listening Section 2 - Social monologue', 'listening', {
        items: 1,
        questionsPerItem: 10,
        types: IELTS_LISTENING_TYPES,
        stimulus: 'audio',
        format:
          'One item: monologue transcript (e.g. guided tour, facility talk), 10 questions (MCQ, matching, map labelling as text).',
      }),
      spec('L3', 'Listening Section 3 - Academic discussion (2-4 speakers)', 'listening', {
        items: 1,
        questionsPerItem: 10,
        types: IELTS_LISTENING_TYPES,
        stimulus: 'audio',
        format: 'One item: discussion between students/tutor, 10 questions.',
      }),
      spec('L4', 'Listening Section 4 - Academic lecture', 'listening', {
        items: 1,
        questionsPerItem: 10,
        types: IELTS_LISTENING_TYPES,
        stimulus: 'audio',
        format: 'One item: single-speaker lecture, 10 questions (mostly note/summary completion).',
      }),
      ...readingCounts.map((count, i) =>
        spec(`R${i + 1}`, `Reading ${readingNames[i]}`, 'reading', {
          items: 1,
          questionsPerItem: count,
          types: IELTS_READING_TYPES,
          stimulus: 'passage',
          format: `One item: passages = [full text, ~700-1000 words], ${count} questions mixing the official types (MCQ, TFNG/YNNG, matching headings/information, completion, short answer). For MATCHING use sharedOptions for the shared list.`,
        }),
      ),
      spec(
        'W1',
        general ? 'Writing Task 1 - Letter' : 'Writing Task 1 - Describe visual data',
        'writing',
        {
          items: 1,
          questionsPerItem: 1,
          types: ['WRITING'],
          format: general
            ? 'One item, one WRITING question: situation + 3 bullet points for a letter (>=150 words, 20 min). Add sampleAnswer and rubric.'
            : 'One item, one WRITING question (>=150 words, 20 min). Supply the chart/table/process/map via imageSvg or as a text table in passages. Add sampleAnswer and rubric.',
        },
      ),
      spec('W2', 'Writing Task 2 - Essay', 'writing', {
        items: 1,
        questionsPerItem: 1,
        types: ['WRITING'],
        format:
          'One item, one WRITING question: essay prompt (>=250 words, 40 min). Add sampleAnswer and rubric.',
      }),
      spec('S1', 'Speaking Part 1 - Introduction & interview', 'speaking', {
        items: [1, 4],
        questionsPerItem: [1, 15],
        questions: [9, 15],
        types: ['SPEAKING'],
        format:
          '2-3 familiar topics, 4-5 SPEAKING questions each (put each topic in its own item or all in one).',
      }),
      spec('S2', 'Speaking Part 2 - Long turn (cue card)', 'speaking', {
        items: 1,
        questionsPerItem: 1,
        types: ['SPEAKING'],
        format:
          'One item, one SPEAKING question: the cue card ("Describe ... You should say: ...") + sampleAnswer.',
      }),
      spec('S3', 'Speaking Part 3 - Discussion', 'speaking', {
        items: [1, 2],
        questionsPerItem: [1, 8],
        questions: [4, 8],
        types: ['SPEAKING'],
        format: 'Abstract follow-up questions related to the Part 2 topic.',
      }),
    ],
    notes: [
      'Stored in Firestore collection exam_sets (generic format). The web app has no IELTS viewer yet.',
      'Listening has no real audio: audioScript is the transcript (the web TTS can read it).',
      'Questions are numbered per section (Listening 1-40, Reading 1-40, ...).',
    ],
  }
}

// ---------------------------------------------------------------- TOEFL

function toeflBlueprint() {
  return {
    examType: 'TOEFL',
    variant: 'ibt',
    label: 'TOEFL iBT (classic 2023-2025 structure)',
    durationMinutes: 116,
    storage: 'exam_sets',
    numbering: 'section',
    levels: ['60-79', '80-99', '100-110', '110+'],
    sections: [
      { key: 'reading', name: 'Reading', durationMinutes: 35 },
      { key: 'listening', name: 'Listening', durationMinutes: 36 },
      { key: 'speaking', name: 'Speaking', durationMinutes: 16 },
      { key: 'writing', name: 'Writing', durationMinutes: 29 },
    ],
    parts: [
      spec('R1', 'Reading Passage 1', 'reading', {
        items: 1,
        questionsPerItem: 10,
        types: ['MCQ'],
        stimulus: 'passage',
        format:
          'One item: passages = [academic text ~700 words], 10 questions (vocabulary, inference, rhetorical purpose, summary).',
      }),
      spec('R2', 'Reading Passage 2', 'reading', {
        items: 1,
        questionsPerItem: 10,
        types: ['MCQ'],
        stimulus: 'passage',
        format: 'One item: passages = [academic text ~700 words], 10 questions.',
      }),
      spec('LC', 'Listening Conversations', 'listening', {
        items: 2,
        questionsPerItem: 5,
        types: ['MCQ'],
        stimulus: 'audio',
        format:
          'Two items: campus conversation transcripts (student + staff/professor), 5 questions each.',
      }),
      spec('LL', 'Listening Lectures', 'listening', {
        items: 3,
        questionsPerItem: 6,
        types: ['MCQ'],
        stimulus: 'audio',
        format: 'Three items: academic lecture transcripts (different subjects), 6 questions each.',
      }),
      spec('S1', 'Speaking Task 1 - Independent', 'speaking', {
        items: 1,
        questionsPerItem: 1,
        types: ['SPEAKING'],
        format:
          'One SPEAKING question: familiar-topic opinion/preference (15 s prep, 45 s answer). Add sampleAnswer.',
      }),
      spec('S2', 'Speaking Task 2 - Integrated (campus)', 'speaking', {
        items: 1,
        questionsPerItem: 1,
        types: ['SPEAKING'],
        stimulus: 'audio+passage',
        format:
          'passages = [campus announcement], audioScript = student conversation reacting to it; question asks to summarise the opinion.',
      }),
      spec('S3', 'Speaking Task 3 - Integrated (academic)', 'speaking', {
        items: 1,
        questionsPerItem: 1,
        types: ['SPEAKING'],
        stimulus: 'audio+passage',
        format:
          'passages = [short academic reading], audioScript = lecture illustrating the concept.',
      }),
      spec('S4', 'Speaking Task 4 - Lecture summary', 'speaking', {
        items: 1,
        questionsPerItem: 1,
        types: ['SPEAKING'],
        stimulus: 'audio',
        format: 'audioScript = academic lecture; question asks to summarise the main points.',
      }),
      spec('W1', 'Writing Task 1 - Integrated', 'writing', {
        items: 1,
        questionsPerItem: 1,
        types: ['WRITING'],
        stimulus: 'audio+passage',
        format:
          'passages = [reading ~250 words], audioScript = lecture that challenges it; WRITING question (20 min, 150-225 words). Add sampleAnswer.',
      }),
      spec('W2', 'Writing Task 2 - Academic Discussion', 'writing', {
        items: 1,
        questionsPerItem: 1,
        types: ['WRITING'],
        stimulus: 'passage',
        format:
          'passages = [professor question, student post 1, student post 2]; WRITING question: contribute to the discussion (10 min, >=100 words). Add sampleAnswer.',
      }),
    ],
    notes: [
      'Stored in Firestore collection exam_sets (generic format). The web app has no TOEFL viewer yet.',
      'This preset is the classic 2023-2025 iBT layout. For the newer task formats use scope "custom" with your own part keys.',
    ],
  }
}

// ---------------------------------------------------------------- TOPIK

function topikBlueprint(variant) {
  const one = variant === 'I'
  const sections = one
    ? [
        { key: 'listening', name: '듣기 (Listening)', durationMinutes: 40 },
        { key: 'reading', name: '읽기 (Reading)', durationMinutes: 60 },
      ]
    : [
        { key: 'listening', name: '듣기 (Listening)', durationMinutes: 60 },
        { key: 'writing', name: '쓰기 (Writing)', durationMinutes: 50, numberFrom: 51 },
        { key: 'reading', name: '읽기 (Reading)', durationMinutes: 70 },
      ]
  const parts = one
    ? [
        spec('L', 'Listening', 'listening', {
          questionsPerItem: [1, 2],
          questions: 30,
          options: 4,
          stimulus: 'audio',
          format:
            '30 questions. Each item: audioScript in Korean (short dialogue/announcement) + 1-2 MCQ with 4 options (use A-D for (1)-(4)). Answer-from-picture questions: describe the picture in the prompt.',
        }),
        spec('R', 'Reading', 'reading', {
          questionsPerItem: [1, 3],
          questions: 40,
          options: 4,
          format:
            '40 questions in Korean: topic/sentence completion, notices, short articles (put the text in passages), 4 options each.',
        }),
      ]
    : [
        spec('L', 'Listening', 'listening', {
          questionsPerItem: [1, 2],
          questions: 50,
          options: 4,
          stimulus: 'audio',
          format:
            '50 questions: dialogues, talks, lectures, interviews in Korean (audioScript) + MCQ with 4 options.',
        }),
        spec('W', 'Writing', 'writing', {
          questionsPerItem: 1,
          questions: 4,
          types: ['SHORT', 'WRITING'],
          format:
            '4 questions numbered 51-54: Q51-52 SHORT (fill blanks ㉠/㉡; put both answers in one string separated by " | "), Q53 WRITING (describe a chart, 200-300 characters; chart as imageSvg or text in passages), Q54 WRITING (essay, 600-700 characters). Add sampleAnswer.',
        }),
        spec('R', 'Reading', 'reading', {
          questionsPerItem: [1, 3],
          questions: 50,
          options: 4,
          format:
            '50 questions in Korean: grammar/vocabulary, ordering sentences, passages (put the text in passages), 4 options each.',
        }),
      ]
  return {
    examType: 'TOPIK',
    variant,
    label: one ? 'TOPIK I (Level 1-2)' : 'TOPIK II (Level 3-6)',
    durationMinutes: sections.reduce((sum, s) => sum + s.durationMinutes, 0),
    storage: 'exam_sets',
    numbering: 'section',
    levels: one ? ['Level 1', 'Level 2'] : ['Level 3', 'Level 4', 'Level 5', 'Level 6'],
    sections,
    parts,
    notes: [
      'Stored in Firestore collection exam_sets (generic format). The web app has no TOPIK viewer yet.',
      'Write prompts/passages in Korean; explanations in Vietnamese.',
    ],
  }
}

// ---------------------------------------------------------------- HSK (HSK 2.0, levels 1-6)

const HSK_LEVELS = {
  1: { total: 40, sections: { listening: [20, 15], reading: [20, 17] } },
  2: { total: 55, sections: { listening: [35, 25], reading: [25, 22] } },
  3: { total: 90, sections: { listening: [40, 35], reading: [30, 30], writing: [10, 15] } },
  4: { total: 105, sections: { listening: [45, 30], reading: [40, 40], writing: [15, 25] } },
  5: { total: 125, sections: { listening: [45, 30], reading: [45, 45], writing: [10, 40] } },
  6: { total: 140, sections: { listening: [50, 35], reading: [50, 50], writing: [1, 45] } },
}

function hskBlueprint(level) {
  const cfg = HSK_LEVELS[level]
  const keyOf = { listening: 'L', reading: 'R', writing: 'W' }
  const nameOf = {
    listening: '听力 (Listening)',
    reading: '阅读 (Reading)',
    writing: '书写 (Writing)',
  }
  const sections = []
  const parts = []
  for (const [section, [count, minutes]] of Object.entries(cfg.sections)) {
    sections.push({ key: section, name: nameOf[section], durationMinutes: minutes })
    if (section === 'listening') {
      parts.push(
        spec(keyOf[section], nameOf[section], section, {
          questionsPerItem: [1, 2],
          questions: count,
          types: ['MCQ', 'TF'],
          stimulus: 'audio',
          format: `${count} questions. Each item: audioScript in Chinese (sentence/dialogue/passage) + 1-2 questions (TF = 对/错 -> TRUE/FALSE, or MCQ).`,
        }),
      )
    } else if (section === 'reading') {
      parts.push(
        spec(keyOf[section], nameOf[section], section, {
          questionsPerItem: [1, 5],
          questions: count,
          types: ['MCQ', 'TF', 'MATCHING'],
          format: `${count} questions in Chinese: matching, fill-in, ordering, comprehension passages (text in passages). For MATCHING use sharedOptions.`,
        }),
      )
    } else {
      parts.push(
        spec(keyOf[section], nameOf[section], section, {
          questionsPerItem: 1,
          questions: count,
          types: level >= 6 ? ['WRITING'] : ['SHORT', 'WRITING'],
          format:
            level >= 6
              ? 'One WRITING question: a ~1000-character story in passages to be summarised in 400 characters. Add sampleAnswer.'
              : `${count} questions: sentence ordering / write the sentence from given words. SHORT answer = the correct full sentence; WRITING = open task with sampleAnswer.`,
        }),
      )
    }
  }
  return {
    examType: 'HSK',
    variant: String(level),
    label: `HSK ${level}`,
    durationMinutes: cfg.total,
    storage: 'exam_sets',
    numbering: 'section',
    levels: [`HSK ${level}`],
    sections,
    parts,
    notes: [
      'Stored in Firestore collection exam_sets (generic format). The web app has no HSK viewer yet.',
      'Based on the HSK 2.0 (levels 1-6) structure. Write prompts in Chinese (pinyin optional); explanations in Vietnamese.',
    ],
  }
}

// ---------------------------------------------------------------- resolvers

export const SUPPORTED_EXAMS = {
  TOEIC: { variants: ['lr'], default: 'lr', hint: 'Listening & Reading, 200 questions' },
  IELTS: {
    variants: ['academic', 'general'],
    default: 'academic',
    hint: 'Listening, Reading, Writing, Speaking',
  },
  TOEFL: { variants: ['ibt'], default: 'ibt', hint: 'Reading, Listening, Speaking, Writing' },
  TOPIK: {
    variants: ['I', 'II'],
    default: 'II',
    hint: 'TOPIK I (level 1-2) / TOPIK II (level 3-6)',
  },
  HSK: {
    variants: ['1', '2', '3', '4', '5', '6'],
    default: null,
    hint: 'variant = HSK level 1-6 (required)',
  },
}

/**
 * Normalise free-form user input: "hks" -> HSK, "HSK4" -> HSK + variant 4, "TOPIK II" -> TOPIK + II, ...
 */
export function parseExamType(rawType, rawVariant) {
  let type = String(rawType || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
  let variant = String(rawVariant || '').trim()

  const hsk = type.match(/^(?:HSK|HKS)\s*-?\s*([1-6])$/)
  if (hsk) {
    type = 'HSK'
    variant = variant || hsk[1]
  } else if (type === 'HKS') {
    type = 'HSK'
  }

  const topik = type.match(/^TOPIK\s*-?\s*(II|I|1|2)$/)
  if (topik) {
    type = 'TOPIK'
    variant = variant || topik[1]
  }

  const ielts = type.match(/^IELTS\s+(ACADEMIC|GENERAL)(?:\s+TRAINING)?$/)
  if (ielts) {
    type = 'IELTS'
    variant = variant || ielts[1]
  }

  if (/^TOEFL\b/.test(type)) type = 'TOEFL'
  if (/^TOEIC\b/.test(type)) type = 'TOEIC'

  return { type, variant }
}

/**
 * @returns {{ type: string, blueprint: object | null }} blueprint is null for exam types without a preset.
 * @throws Error with a helpful message when the variant is missing/invalid.
 */
export function resolveBlueprint(rawType, rawVariant) {
  const { type, variant } = parseExamType(rawType, rawVariant)
  const info = SUPPORTED_EXAMS[type]
  if (!info) return { type, blueprint: null }

  const v = variant || info.default
  if (!v) {
    throw new Error(
      `${type} needs a variant: ${info.variants.join(', ')} (${info.hint}). Ask the user which one.`,
    )
  }

  switch (type) {
    case 'TOEIC':
      return { type, blueprint: toeicBlueprint() }
    case 'IELTS': {
      const key = v.toLowerCase()
      if (!['academic', 'general'].includes(key))
        throw new Error(`IELTS variant must be academic or general, got "${v}"`)
      return { type, blueprint: ieltsBlueprint(key) }
    }
    case 'TOEFL':
      return { type, blueprint: toeflBlueprint() }
    case 'TOPIK': {
      const key = { 1: 'I', I: 'I', 2: 'II', II: 'II' }[v.toUpperCase()]
      if (!key) throw new Error(`TOPIK variant must be I or II, got "${v}"`)
      return { type, blueprint: topikBlueprint(key) }
    }
    case 'HSK': {
      const level = Number(v.replace(/^HSK\s*/i, ''))
      if (!HSK_LEVELS[level]) throw new Error(`HSK variant must be a level 1-6, got "${v}"`)
      return { type, blueprint: hskBlueprint(level) }
    }
    default:
      return { type, blueprint: null }
  }
}

/**
 * Decide which parts a request covers.
 * - full    : every part of the blueprint (default)
 * - section : parts of the sections listed in `include` (e.g. ["listening"])
 * - part    : the parts listed in `include` (e.g. ["5", "6"])
 * - custom  : any blueprint part, counts not enforced (also used for exam types without a preset)
 *
 * @returns {{ scope: string, include: string[], specs: object[] | null, enforce: boolean, warnings: string[] }}
 */
export function resolveScope(blueprint, scope = 'full', include = []) {
  const inc = include
    .map((s) =>
      String(s)
        .trim()
        .toLowerCase()
        .replace(/^part\s*/, ''),
    )
    .filter(Boolean)
  const warnings = []

  if (!blueprint) {
    if (scope !== 'custom') {
      warnings.push(
        'No preset blueprint for this exam type: saved with scope "custom" (no count checks, free part keys).',
      )
    }
    return { scope: 'custom', include: inc, specs: null, enforce: false, warnings }
  }

  if (scope === 'section' || scope === 'part') {
    if (inc.length === 0) {
      throw new Error(
        `scope "${scope}" needs "include" (${scope === 'section' ? 'section keys' : 'part keys'})`,
      )
    }
    const field = scope === 'section' ? 'section' : 'key'
    const specs = blueprint.parts.filter((p) => inc.includes(p[field].toLowerCase()))
    const valid = Array.from(new Set(blueprint.parts.map((p) => p[field])))
    const unknown = inc.filter((i) => !valid.some((v) => v.toLowerCase() === i))
    if (unknown.length > 0) {
      throw new Error(
        `Unknown ${field} in include: ${unknown.join(', ')}. Valid: ${valid.join(', ')}`,
      )
    }
    return { scope, include: inc, specs, enforce: true, warnings }
  }

  if (scope === 'custom') {
    return { scope, include: inc, specs: blueprint.parts, enforce: false, warnings }
  }

  return { scope: 'full', include: [], specs: blueprint.parts, enforce: true, warnings }
}

export function describeBlueprint(blueprint, scopeInfo) {
  const specs = scopeInfo.specs || []
  const [minTotal, maxTotal] = specs.reduce(
    ([lo, hi], p) => {
      const [a, b] = rangeOf(p.questions)
      return [lo + a, hi + b]
    },
    [0, 0],
  )
  const sectionKeys = new Set(specs.map((p) => p.section))
  return {
    examType: blueprint.examType,
    variant: blueprint.variant,
    label: blueprint.label,
    scope: scopeInfo.scope,
    include: scopeInfo.include,
    durationMinutes:
      scopeInfo.scope === 'full'
        ? blueprint.durationMinutes
        : blueprint.sections
            .filter((s) => sectionKeys.has(s.key))
            .reduce((sum, s) => sum + s.durationMinutes, 0),
    storage: blueprint.storage,
    numbering: blueprint.numbering,
    levels: blueprint.levels,
    sections: blueprint.sections.filter((s) => sectionKeys.has(s.key)),
    expectedQuestions: minTotal === maxTotal ? minTotal : `${minTotal}-${maxTotal}`,
    parts: specs.map((p) => ({
      key: p.key,
      name: p.name,
      section: p.section,
      expectedQuestions: formatRange(p.questions),
      questionsPerItem: formatRange(p.questionsPerItem ?? [1, 99]),
      questionTypes: p.types,
      options: p.options,
      stimulus: p.stimulus,
      format: p.format,
    })),
    notes: blueprint.notes,
  }
}
