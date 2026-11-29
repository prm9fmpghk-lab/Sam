import type {
  Chapter,
  Hadith,
  TrainingDifficulty,
  TrainingQuestion,
  TrainingQuestionType,
} from '../types';
import { getTakhrijPublisher, normalizeArabic, stripTashkeel, toArabicDigits } from '../data/constants';

export const TRAINING_QUESTION_COUNT = 10;

const ARABIC_STOPWORDS = new Set([
  'في',
  'من',
  'على',
  'علي',
  'عن',
  'الي',
  'إلى',
  'ان',
  'أن',
  'إن',
  'الذي',
  'التي',
  'الذين',
  'هذا',
  'هذه',
  'هو',
  'هي',
  'هم',
  'ثم',
  'او',
  'أو',
  'و',
  'ما',
  'لا',
  'لم',
  'لن',
  'قد',
  'كان',
  'يكون',
  'مع',
  'بين',
  'كل',
  'بها',
  'به',
  'له',
  'لها',
  'منها',
  'عليه',
  'رضي',
  'الله',
  'تعالى',
  'عنه',
  'عنها',
  'عنهما',
  'حديث',
  'النبي',
  'صلى',
  'وسلم',
  'قال',
  'انما',
  'ذلك',
  'تلك',
]);

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function stemArabicToken(token: string): string {
  let w = normalizeArabic(token);
  if (w.length > 4 && (w.startsWith('وال') || w.startsWith('بال') || w.startsWith('كال') || w.startsWith('فال') || w.startsWith('لل'))) {
    w = w.slice(3);
  } else if (w.length > 4 && w.startsWith('ال')) {
    w = w.slice(2);
  } else if (w.length > 4 && (w.startsWith('و') || w.startsWith('ب') || w.startsWith('ل') || w.startsWith('ف'))) {
    w = w.slice(1);
  }
  if (w.length > 4 && (w.endsWith('ات') || w.endsWith('ون') || w.endsWith('ين') || w.endsWith('ها') || w.endsWith('هم'))) {
    w = w.slice(0, -2);
  }
  return w;
}

function extractMeaningTokens(text: string): string[] {
  const norm = normalizeArabic(text);
  return norm
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !ARABIC_STOPWORDS.has(w))
    .map(stemArabicToken)
    .filter((w) => w.length >= 2);
}

/**
 * Evaluates an Arabic essay response semantically, allowing alternative phrasing
 * while checking core doctrinal concepts and keywords.
 */
export function evaluateArabicEssayAnswer(
  studentAnswer: string,
  modelAnswer: string,
  acceptedKeywords: string[] = []
): { isCorrect: boolean; matchRatio: number } {
  const cleanStudent = normalizeArabic(studentAnswer);
  if (!cleanStudent || cleanStudent.length < 2) {
    return { isCorrect: false, matchRatio: 0 };
  }

  const cleanModel = normalizeArabic(modelAnswer);
  if (cleanStudent === cleanModel || cleanModel.includes(cleanStudent) && cleanStudent.length >= 10) {
    return { isCorrect: true, matchRatio: 1 };
  }
  if (cleanStudent.includes(cleanModel) && cleanModel.length >= 4) {
    return { isCorrect: true, matchRatio: 1 };
  }

  const studentStems = new Set(extractMeaningTokens(studentAnswer));
  if (studentStems.size === 0) {
    return { isCorrect: false, matchRatio: 0 };
  }

  const targetTokens = Array.from(
    new Set([
      ...extractMeaningTokens(modelAnswer),
      ...acceptedKeywords.flatMap((kw) => extractMeaningTokens(kw)),
    ])
  );

  if (targetTokens.length === 0) {
    return { isCorrect: cleanStudent.length >= 4, matchRatio: 1 };
  }

  let matched = 0;
  for (const target of targetTokens) {
    if (studentStems.has(target)) {
      matched++;
      continue;
    }
    const partial = Array.from(studentStems).some(
      (st) => st.length >= 3 && target.length >= 3 && (st.includes(target) || target.includes(st))
    );
    if (partial) matched++;
  }

  const matchRatio = matched / targetTokens.length;
  // Accept paraphrased answers when core concepts overlap (>= 40% or >= 2 key stems)
  const isCorrect =
    (targetTokens.length <= 2 && matched >= 1) ||
    matchRatio >= 0.4 ||
    matched >= 3;

  return { isCorrect, matchRatio };
}

function getHadithDisplayNum(h: Hadith): number {
  return h.displayNumber ?? h.id;
}

function buildQuestionBankForHadiths(
  scopedHadiths: Hadith[],
  allHadiths: Hadith[],
  chapters: Chapter[]
): TrainingQuestion[] {
  const bank: TrainingQuestion[] = [];
  const chapterMap = new Map(chapters.map((c) => [c.id, c]));

  const allNarrators = Array.from(new Set(allHadiths.map((h) => h.narrator).filter(Boolean)));
  const allPublishers = Array.from(
    new Set([
      'متفق عليه',
      'البخاري',
      'مسلم',
      ...allHadiths.map((h) => getTakhrijPublisher(h.source)).filter(Boolean),
    ])
  );
  const allBenefits = Array.from(new Set(allHadiths.map((h) => h.benefit).filter(Boolean)));
  const allTitles = Array.from(new Set(allHadiths.map((h) => h.title).filter(Boolean)));

  const matnKeywordPool = Array.from(
    new Set(
      allHadiths.flatMap((h) =>
        (h.blankKeywords || []).map((k) => k.trim()).filter((k) => k.length >= 3)
      )
    )
  );

  for (const h of scopedHadiths) {
    const num = getHadithDisplayNum(h);
    const chTitle = chapterMap.get(h.chapterId)?.title || 'أبواب العقيدة';
    const publisher = getTakhrijPublisher(h.source);
    const shortMatn =
      h.matn.length > 130 ? `${h.matn.slice(0, 130).trim()} ...»` : h.matn;

    // 1. EASY MCQ: Narrator of the Hadith
    const wrongNarrators = shuffleArray(
      allNarrators.filter((n) => normalizeArabic(n) !== normalizeArabic(h.narrator))
    ).slice(0, 3);
    if (wrongNarrators.length >= 2) {
      const opts = shuffleArray([h.narrator, ...wrongNarrators]);
      bank.push({
        id: `q-${h.id}-mcq-narrator`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'mcq',
        difficulty: 'easy',
        prompt: `من الصحابي الجليل راوي حديث «${h.title}» (رقم ${toArabicDigits(num)})؟`,
        options: opts,
        correctOptionIndex: opts.indexOf(h.narrator),
      });
    }

    // 2. MEDIUM MCQ: Hadith Takhrij / Source
    const wrongSources = shuffleArray(
      allPublishers.filter((s) => normalizeArabic(s) !== normalizeArabic(publisher))
    ).slice(0, 3);
    if (wrongSources.length >= 2) {
      const opts = shuffleArray([publisher, ...wrongSources]);
      bank.push({
        id: `q-${h.id}-mcq-source`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'mcq',
        difficulty: 'medium',
        prompt: `من أخرج حديث «${h.title}»؟`,
        options: opts,
        correctOptionIndex: opts.indexOf(publisher),
      });
    }

    // 3. MEDIUM MCQ: Benefit matching
    const wrongBenefits = shuffleArray(
      allBenefits.filter((b) => normalizeArabic(b) !== normalizeArabic(h.benefit))
    ).slice(0, 3);
    if (wrongBenefits.length >= 2 && h.benefit.trim()) {
      const opts = shuffleArray([h.benefit, ...wrongBenefits]);
      bank.push({
        id: `q-${h.id}-mcq-benefit`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'mcq',
        difficulty: 'medium',
        prompt: `ما الفائدة العقدية الصحيحة المستنبطة من حديث «${h.title}»؟`,
        options: opts,
        correctOptionIndex: opts.indexOf(h.benefit),
      });
    }

    // 4. HARD MCQ: Complete missing keyword inside Hadith Matn
    const cleanWords = h.matn.split(/\s+/).filter(Boolean);
    const candidateKeywords = (h.blankKeywords || []).filter((kw) =>
      cleanWords.some((w) => w.replace(/[«».,،؛:!؟]/g, '') === kw)
    );
    for (let kIdx = 0; kIdx < candidateKeywords.slice(0, 2).length; kIdx++) {
      const kw = candidateKeywords[kIdx];
      let replaced = false;
      const masked = cleanWords
        .map((w) => {
          const strippedPunct = w.replace(/[«».,،؛:!؟]/g, '');
          if (!replaced && strippedPunct === kw) {
            replaced = true;
            return ' [ ........ ] ';
          }
          return w;
        })
        .join(' ');
      const snippet = masked.length > 180 ? `${masked.slice(0, 180)} ...»` : masked;
      const distractors = shuffleArray(
        matnKeywordPool.filter((d) => stripTashkeel(d) !== stripTashkeel(kw))
      ).slice(0, 3);
      if (distractors.length >= 2) {
        const opts = shuffleArray([kw, ...distractors]);
        bank.push({
          id: `q-${h.id}-mcq-blank-${kIdx}`,
          hadithId: h.id,
          hadithNumber: num,
          hadithTitle: h.title,
          type: 'mcq',
          difficulty: 'hard',
          prompt: `اختر اللفظ النبوي الدقيق لإكمال المتن النبوي في الحديث رقم ${toArabicDigits(
            num
          )}: ${snippet}`,
          options: opts,
          correctOptionIndex: opts.indexOf(kw),
        });
      }
    }

    // 5. HARD MCQ: Link quote to Hadith title
    const wrongTitles = shuffleArray(allTitles.filter((t) => t !== h.title)).slice(0, 3);
    if (wrongTitles.length >= 2) {
      const opts = shuffleArray([h.title, ...wrongTitles]);
      bank.push({
        id: `q-${h.id}-mcq-quote-title`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'mcq',
        difficulty: 'hard',
        prompt: `أيّ الأحاديث الآتية يتضمن قوله ﷺ: ${shortMatn}`,
        options: opts,
        correctOptionIndex: opts.indexOf(h.title),
      });
    }

    // 6. EASY TRUE/FALSE: Narrator statement (both true and false variants)
    bank.push({
      id: `q-${h.id}-tf-narrator-true`,
      hadithId: h.id,
      hadithNumber: num,
      hadithTitle: h.title,
      type: 'true_false',
      difficulty: 'easy',
      prompt: `الصحابي الذي روى حديث «${h.title}» هو ${h.narrator}.`,
      correctBoolean: true,
    });
    if (wrongNarrators.length > 0) {
      bank.push({
        id: `q-${h.id}-tf-narrator-false`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'true_false',
        difficulty: 'easy',
        prompt: `الصحابي الذي روى حديث «${h.title}» هو ${wrongNarrators[0]}.`,
        correctBoolean: false,
      });
    }

    // 7. MEDIUM TRUE/FALSE: Source / Chapter statement
    bank.push({
      id: `q-${h.id}-tf-chapter-true`,
      hadithId: h.id,
      hadithNumber: num,
      hadithTitle: h.title,
      type: 'true_false',
      difficulty: 'medium',
      prompt: `يندرج حديث «${h.title}» ضمن ${chTitle}، وتخريجه المعتمد: ${h.source}.`,
      correctBoolean: true,
    });
    if (wrongSources.length > 0) {
      bank.push({
        id: `q-${h.id}-tf-source-false`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'true_false',
        difficulty: 'hard',
        prompt: `أخرج حديث «${h.title}»: ${wrongSources[0]}.`,
        correctBoolean: false,
      });
    }

    // 8. MEDIUM TRUE/FALSE: Benefit correctness
    if (wrongBenefits.length > 0 && h.benefit.trim()) {
      bank.push({
        id: `q-${h.id}-tf-benefit-false`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'true_false',
        difficulty: 'medium',
        prompt: `من الفوائد المستنبطة من حديث «${h.title}»: ${wrongBenefits[0]}`,
        correctBoolean: false,
      });
    }

    // 9. EASY ESSAY: Recall Narrator
    bank.push({
      id: `q-${h.id}-essay-narrator`,
      hadithId: h.id,
      hadithNumber: num,
      hadithTitle: h.title,
      type: 'essay',
      difficulty: 'easy',
      prompt: `اذكر اسم الصحابي راوي حديث «${h.title}» (رقم ${toArabicDigits(num)}).`,
      modelAnswer: h.narrator,
      acceptedKeywords: h.narrator.split(/\s+/),
    });

    // 10. MEDIUM ESSAY: Explain doctrinal benefit (evaluates meaning)
    if (h.benefit.trim()) {
      bank.push({
        id: `q-${h.id}-essay-benefit`,
        hadithId: h.id,
        hadithNumber: num,
        hadithTitle: h.title,
        type: 'essay',
        difficulty: 'medium',
        prompt: `ما الفائدة العقدية والمعنى الإيماني المستنبط من حديث «${h.title}»؟ (عبّر بأسلوبك العلمي)`,
        modelAnswer: h.benefit,
        acceptedKeywords: [...(h.blankKeywords || []), ...h.title.split(/\s+/)],
      });
    }

    // 11. HARD ESSAY: Complete/write key wording or source + meaning
    bank.push({
      id: `q-${h.id}-essay-matn-core`,
      hadithId: h.id,
      hadithNumber: num,
      hadithTitle: h.title,
      type: 'essay',
      difficulty: 'hard',
      prompt: `اكتب أبرز ما ورد في متن حديث «${h.title}» أو أكمله من حفظك مع بيان موضوعه.`,
      modelAnswer: `${stripTashkeel(h.matn)} — ${h.benefit}`,
      acceptedKeywords: [...(h.blankKeywords || []), ...cleanWords.slice(0, 8)],
    });
  }

  return bank;
}

/**
 * Generates EXACTLY 10 randomized questions from the chosen Hadith range,
 * mixing all 3 types (essay, true_false, mcq) and all 3 difficulty levels internally
 * without repeating seen questions until exhausted.
 */
export function generateTrainingSession(
  allHadiths: Hadith[],
  chapters: Chapter[],
  fromNumber: number,
  toNumber: number,
  previouslySeenIds: Set<string>
): {
  questions: TrainingQuestion[];
  updatedSeenIds: Set<string>;
  poolExhaustedReset: boolean;
} {
  const minNum = Math.min(fromNumber, toNumber);
  const maxNum = Math.max(fromNumber, toNumber);

  const scopedHadiths = allHadiths.filter((h) => {
    const n = getHadithDisplayNum(h);
    return n >= minNum && n <= maxNum;
  });

  if (scopedHadiths.length === 0) {
    return { questions: [], updatedSeenIds: previouslySeenIds, poolExhaustedReset: false };
  }

  const fullBank = buildQuestionBankForHadiths(scopedHadiths, allHadiths, chapters);
  let workingSeen = new Set(previouslySeenIds);
  let poolExhaustedReset = false;

  let unseen = fullBank.filter((q) => !workingSeen.has(q.id));
  if (unseen.length < TRAINING_QUESTION_COUNT) {
    // Exhausted unseen questions in this range; reset only IDs belonging to fullBank
    const fullIds = new Set(fullBank.map((q) => q.id));
    workingSeen = new Set(Array.from(workingSeen).filter((id) => !fullIds.has(id)));
    unseen = [...fullBank];
    poolExhaustedReset = true;
  }

  // Ensure balanced mix across types (mcq, true_false, essay) and difficulties (easy, medium, hard)
  const selected: TrainingQuestion[] = [];
  const usedIds = new Set<string>();
  const usedMutuallyExclusivePairs = new Set<string>();

  const getExclusiveGroup = (q: TrainingQuestion) => {
    // Avoid asking both "true" and "false" narrator on the exact same hadith inside one 10-question session
    if (q.id.includes('-tf-narrator-')) return `${q.hadithId}-tf-narrator`;
    return q.id;
  };

  const tryPick = (predicate: (q: TrainingQuestion) => boolean): boolean => {
    const candidates = shuffleArray(unseen).filter(
      (q) =>
        !usedIds.has(q.id) &&
        !usedMutuallyExclusivePairs.has(getExclusiveGroup(q)) &&
        predicate(q)
    );
    if (candidates.length === 0) return false;
    const picked = candidates[0];
    selected.push(picked);
    usedIds.add(picked.id);
    usedMutuallyExclusivePairs.add(getExclusiveGroup(picked));
    return true;
  };

  // Guarantee representation of all 3 types & 3 internal difficulty levels
  const desiredSlots: Array<{ type: TrainingQuestionType; diff: TrainingDifficulty }> = [
    { type: 'mcq', diff: 'easy' },
    { type: 'true_false', diff: 'easy' },
    { type: 'essay', diff: 'easy' },
    { type: 'mcq', diff: 'medium' },
    { type: 'true_false', diff: 'medium' },
    { type: 'essay', diff: 'medium' },
    { type: 'mcq', diff: 'hard' },
    { type: 'true_false', diff: 'hard' },
    { type: 'essay', diff: 'hard' },
    { type: 'mcq', diff: 'medium' },
  ];

  for (const slot of desiredSlots) {
    if (selected.length >= TRAINING_QUESTION_COUNT) break;
    const pickedExact = tryPick((q) => q.type === slot.type && q.difficulty === slot.diff);
    if (!pickedExact) {
      tryPick((q) => q.type === slot.type);
    }
  }

  // Fill remaining slots up to 10 from unseen pool
  if (selected.length < TRAINING_QUESTION_COUNT) {
    for (const q of shuffleArray(unseen)) {
      if (selected.length >= TRAINING_QUESTION_COUNT) break;
      if (!usedIds.has(q.id) && !usedMutuallyExclusivePairs.has(getExclusiveGroup(q))) {
        selected.push(q);
        usedIds.add(q.id);
        usedMutuallyExclusivePairs.add(getExclusiveGroup(q));
      }
    }
  }

  // Final safety fallback if single-hadith range was tiny
  if (selected.length < TRAINING_QUESTION_COUNT) {
    for (const q of shuffleArray(fullBank)) {
      if (selected.length >= TRAINING_QUESTION_COUNT) break;
      if (!usedIds.has(q.id)) {
        selected.push(q);
        usedIds.add(q.id);
      }
    }
  }

  const finalQuestions = shuffleArray(selected).slice(0, TRAINING_QUESTION_COUNT);
  finalQuestions.forEach((q) => workingSeen.add(q.id));

  return {
    questions: finalQuestions,
    updatedSeenIds: workingSeen,
    poolExhaustedReset,
  };
}
