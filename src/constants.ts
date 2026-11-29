export const PARTNER_LOGOS = {
  rusookh:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuDAFPVnAVvRWYaWGlGggHUA8DtwczNYLpSxPYVpD-uBoZwKsA_j4nLzF7K4mRYHQNtPh6Wmbbs5eLnhVVVgYM5bb5LAmSs-ydyqOdPJQljrj3ds1MmaN5phOvaKh_FN-X56zFKQSiFzdh7kluecupZlAR2zsw4LiZDsz4vEVghg7vorLRQR_9xZiyEhiGvVjGyihtU0rvQkUcCyTiQ5VqDh6tJtIGFdYtDvW4p6O4RuTFr9iqRO0DKA6Q',
  ithra:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuCaxLQAdyB-CpTJngx5wrzCTVItQz236ltdLh11_00CERbFgjR4mkTcf6ErRnmK6kIESN9b60z9JFCam-V1n4nbfJi9YgjE5V0_qWf1dmiy_hKHuSPYFdF8FtBCw6MuMgNUCwUJdS6Sw1wOc_FXOb9UaFxQoHsdmbBzrJoI1sHRigzSRLGEGOJyHEzhqMGZNJHJoMmUYI2HPi-MD_Nrb06ViqUpHLo5Gc_r-Z2U_vIMc3qOZAiEWT45fA',
  taseel:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuDzsHW76dqMlREc87v0kIqeewnGwVH3hwpDQ-acqrqByTl2-gv1bK1EAvkY_y1-jAu5pOD_1RPHsDlSmRiruSf6z5zVEyjBxhPBFhrYrEnwdmTfrrVmkki4uSo3gaasJAhopNPKrF8xskg_AYnu9_0eVGianbkjxpCKTCyPYzQfJvP8YjBk5lnEO9IDNjJNyMsmpdW3S_Cg57GO7lVrlX4ZGi6r9JtYs2MY3xqi6vTEBy-ObQ2TO0zX9w',
  avatar:
    'https://lh3.googleusercontent.com/aida/ALJJyrCJbfsQ6K1bkz-WK-4A_97XUPbqFBjITqJS94H1tqr-5gI7tc9SkslWQV7tLeXatCSM4bCmzNYXr0_RkXLE5IuKLkrA5YXEgpQLusoBic_17AQje0CT1gFpGHzv9t2AOTIof7YaURhsm7bx7XeSNcgGEsN3U4DYCIPoUcf1yLrk3pfZd5YIWa9b1awYGMDZx5nuxLmg3t_O7Fsus8gzyGkTOCvacl6DZixrVku5Ny8g306-pq7mLUOW2PFY',
} as const;

export const SUGGESTED_RECITERS: string[] = [
  'عبدالرحمن بن ياسر النسي',
  'القارئ الأول (مرتل)',
  'القارئ الثاني (تعليمي)',
  'القارئ الثالث (مراجعة)',
];

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)] ?? digit);
}

export function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${toArabicDigits(String(mins).padStart(2, '0'))}:${toArabicDigits(String(secs).padStart(2, '0'))}`;
}

export function stripTashkeel(text: string): string {
  return (text || '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '');
}

export function normalizeArabic(text: string): string {
  return stripTashkeel(text)
    .replace(/ﷺ/g, ' ')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[«»""''()[\]{}﴿﴾،؛:.؟!…\-–—_/\\]/g, ' ')
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getTakhrijPublisher(source: string): string {
  const cleaned = (source || '').trim();
  if (!cleaned) return 'متفق عليه';
  if (cleaned.includes('متفق عليه')) {
    if (cleaned.includes('البخاري')) return 'متفق عليه (واللفظ للبخاري)';
    if (cleaned.includes('مسلم')) return 'متفق عليه (واللفظ لمسلم)';
    return 'متفق عليه';
  }
  if (cleaned.includes('البخاري') && cleaned.includes('مسلم')) {
    return cleaned.startsWith('رواه مسلم')
      ? 'صحيح مسلم وأصله في البخاري'
      : 'صحيح البخاري ومسلم';
  }
  if (cleaned.includes('البخاري')) return 'صحيح البخاري';
  if (cleaned.includes('مسلم')) return 'صحيح مسلم';
  return cleaned.replace(/\.+$/, '');
}

export function getEndTakhrijPhrase(source: string): string {
  const cleaned = (source || '').trim().replace(/\.+$/, '');
  if (!cleaned) return 'متفق عليه';
  if (
    cleaned.startsWith('متفق عليه') ||
    cleaned.startsWith('رواه ') ||
    cleaned.startsWith('أخرجه ')
  ) {
    return cleaned;
  }
  if (cleaned.includes('البخاري') && cleaned.includes('مسلم')) return 'متفق عليه';
  if (cleaned.includes('البخاري')) return 'رواه البخاري';
  if (cleaned.includes('مسلم')) return 'رواه مسلم';
  return cleaned;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp = Array.from({ length: b.length + 1 }, (_, idx) => idx);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function isWordFuzzyMatch(targetNorm: string, spokenNorm: string): boolean {
  if (!targetNorm || !spokenNorm) return false;
  if (targetNorm === spokenNorm) return true;
  const maxLen = Math.max(targetNorm.length, spokenNorm.length);
  return !!(
    (maxLen >= 4 && levenshtein(targetNorm, spokenNorm) <= 1) ||
    (maxLen >= 7 && levenshtein(targetNorm, spokenNorm) <= 2) ||
    (targetNorm.startsWith('و') && targetNorm.slice(1) === spokenNorm && spokenNorm.length >= 3) ||
    (spokenNorm.startsWith('و') && spokenNorm.slice(1) === targetNorm && targetNorm.length >= 3)
  );
}

export interface RecitationWordEvaluation {
  word: string;
  matched: boolean;
}

export interface RecitationAccuracyResult {
  accuracy: number;
  matchedWords: number;
  totalWords: number;
  words: RecitationWordEvaluation[];
}

export function evaluateRecitationAccuracy(
  targetMatn: string,
  spokenText: string
): RecitationAccuracyResult {
  const targetTokens = (targetMatn || '').trim().split(/\s+/).filter(Boolean);
  const spokenNorms = normalizeArabic(spokenText).split(' ').filter(Boolean);
  const words: RecitationWordEvaluation[] = [];
  let totalWords = 0;
  let matchedWords = 0;
  let cursor = 0;

  for (const token of targetTokens) {
    const norm = normalizeArabic(token);
    if (!norm) continue;
    totalWords++;
    let foundIdx = -1;
    const windowEnd = Math.min(spokenNorms.length, cursor + 12);
    for (let i = cursor; i < windowEnd; i++) {
      if (isWordFuzzyMatch(norm, spokenNorms[i])) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1) {
      for (let i = 0; i < spokenNorms.length; i++) {
        if (isWordFuzzyMatch(norm, spokenNorms[i])) {
          foundIdx = i;
          break;
        }
      }
    }
    if (foundIdx === -1) {
      words.push({ word: token, matched: false });
    } else {
      matchedWords++;
      if (foundIdx >= cursor) cursor = foundIdx + 1;
      words.push({ word: token, matched: true });
    }
  }

  return {
    accuracy: totalWords > 0 ? Math.round((matchedWords / totalWords) * 100) : 0,
    matchedWords,
    totalWords,
    words,
  };
}

const SALAWAT_NORMS = ['صلي', 'الله', 'عليه', 'وسلم'] as const;

export type SequentialWordStatus = 'matched' | 'hinted' | 'current' | 'hidden';

export interface SequentialWordItem {
  word: string;
  targetIndex: number | null;
  isPunctuation: boolean;
  status: SequentialWordStatus;
}

export interface SequentialRecitationResult {
  words: SequentialWordItem[];
  totalTargetWords: number;
  matchedTargetCount: number;
  hintedTargetCount: number;
  revealedTargetCount: number;
  progressPercent: number;
  accuracy: number;
  isCompleted: boolean;
  hasMistake: boolean;
  stalledTargetIndex: number | null;
  expectedNextWord: string | null;
  wrongSpokenWord: string | null;
  spokenWordCount: number;
}

export function evaluateSequentialRecitation(
  targetMatn: string,
  spokenText: string,
  hintCheckpoints: Record<number, number> = {}
): SequentialRecitationResult {
  const rawTokens = (targetMatn || '').trim().split(/\s+/).filter(Boolean);
  const parsedTokens: Array<{
    raw: string;
    norm: string;
    isPunctuation: boolean;
    targetIndex: number | null;
  }> = [];
  const targets: Array<{ raw: string; norm: string }> = [];

  for (const raw of rawTokens) {
    const norm = normalizeArabic(raw);
    if (!norm) {
      parsedTokens.push({ raw, norm: '', isPunctuation: true, targetIndex: null });
    } else {
      const idx = targets.length;
      targets.push({ raw, norm });
      parsedTokens.push({ raw, norm, isPunctuation: false, targetIndex: idx });
    }
  }

  const spokenRaw = (spokenText || '').trim().split(/\s+/).filter(Boolean);
  const spoken: Array<{ raw: string; norm: string }> = [];
  for (const raw of spokenRaw) {
    const norm = normalizeArabic(raw);
    if (norm) spoken.push({ raw, norm });
  }

  const totalTargetWords = targets.length;
  const statuses: SequentialWordStatus[] = Array(totalTargetWords).fill('hidden');
  let matchedTargetCount = 0;
  let hintedTargetCount = 0;
  let spokenCursor = 0;
  let stalledTargetIndex: number | null = null;
  let hasMistake = false;
  let expectedNextWord: string | null = null;
  let wrongSpokenWord: string | null = null;

  for (let i = 0; i < totalTargetWords; i++) {
    if (
      spokenCursor + 3 < spoken.length &&
      spoken[spokenCursor].norm === SALAWAT_NORMS[0] &&
      spoken[spokenCursor + 1].norm === SALAWAT_NORMS[1] &&
      spoken[spokenCursor + 2].norm === SALAWAT_NORMS[2] &&
      spoken[spokenCursor + 3].norm === SALAWAT_NORMS[3] &&
      targets[i].norm !== SALAWAT_NORMS[0]
    ) {
      spokenCursor += 4;
    }

    if (Object.prototype.hasOwnProperty.call(hintCheckpoints, i)) {
      statuses[i] = 'hinted';
      hintedTargetCount++;
      const checkpoint = hintCheckpoints[i];
      if (typeof checkpoint === 'number' && checkpoint > spokenCursor) {
        spokenCursor = checkpoint;
      }
      continue;
    }

    if (spokenCursor >= spoken.length) {
      statuses[i] = 'current';
      stalledTargetIndex = i;
      expectedNextWord = targets[i].raw;
      hasMistake = false;
      wrongSpokenWord = null;
      break;
    }

    const targetNorm = targets[i].norm;
    let foundIdx = -1;
    for (let j = spokenCursor; j < spoken.length; j++) {
      if (isWordFuzzyMatch(targetNorm, spoken[j].norm)) {
        foundIdx = j;
        break;
      }
      if (j + 1 < spoken.length && isWordFuzzyMatch(targetNorm, spoken[j].norm + spoken[j + 1].norm)) {
        foundIdx = j + 1;
        break;
      }
    }

    if (foundIdx !== -1) {
      statuses[i] = 'matched';
      matchedTargetCount++;
      spokenCursor = foundIdx + 1;
    } else {
      statuses[i] = 'current';
      stalledTargetIndex = i;
      expectedNextWord = targets[i].raw;
      hasMistake = true;
      wrongSpokenWord = spoken[spoken.length - 1]?.raw ?? null;
      break;
    }
  }

  const revealedTargetCount = matchedTargetCount + hintedTargetCount;
  const isCompleted = totalTargetWords > 0 && revealedTargetCount === totalTargetWords;
  const progressPercent =
    totalTargetWords > 0 ? Math.round((revealedTargetCount / totalTargetWords) * 100) : 0;
  const accuracy =
    totalTargetWords > 0 ? Math.round((matchedTargetCount / totalTargetWords) * 100) : 0;

  let prevRevealed = false;
  const words: SequentialWordItem[] = parsedTokens.map((item) => {
    if (item.isPunctuation || item.targetIndex === null) {
      return {
        word: item.raw,
        targetIndex: null,
        isPunctuation: true,
        status: prevRevealed ? 'matched' : 'hidden',
      };
    }
    const status = statuses[item.targetIndex];
    prevRevealed = status === 'matched' || status === 'hinted';
    return {
      word: item.raw,
      targetIndex: item.targetIndex,
      isPunctuation: false,
      status,
    };
  });

  return {
    words,
    totalTargetWords,
    matchedTargetCount,
    hintedTargetCount,
    revealedTargetCount,
    progressPercent,
    accuracy,
    isCompleted,
    hasMistake,
    stalledTargetIndex,
    expectedNextWord,
    wrongSpokenWord,
    spokenWordCount: spoken.length,
  };
}
