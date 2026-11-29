import { useState, useMemo } from 'react';
import type { Chapter, Hadith, TrainingQuestion } from '../types';
import { toArabicDigits } from '../data/constants';
import {
  evaluateArabicEssayAnswer,
  generateTrainingSession,
  TRAINING_QUESTION_COUNT,
} from '../utils/trainingEngine';

interface StudentTrainingPanelProps {
  hadiths: Hadith[];
  chapters: Chapter[];
  onShowToast: (title: string, description: string, icon?: string) => void;
}

interface TrainingAnswerDraft {
  selectedOptionIndex?: number;
  selectedBoolean?: boolean;
  answerText?: string;
}

interface GradedItem {
  question: TrainingQuestion;
  isCorrect: boolean;
  studentAnswerDisplay: string;
  correctAnswerDisplay: string;
}

export function StudentTrainingPanel({
  hadiths,
  chapters,
  onShowToast,
}: StudentTrainingPanelProps) {
  const availableNumbers = useMemo(
    () =>
      hadiths
        .map((h) => h.displayNumber ?? h.id)
        .sort((a, b) => a - b),
    [hadiths]
  );

  const minAvailable = availableNumbers[0] ?? 1;
  const maxAvailable = availableNumbers[availableNumbers.length - 1] ?? 109;

  const [fromNumber, setFromNumber] = useState<number>(minAvailable);
  const [toNumber, setToNumber] = useState<number>(Math.min(maxAvailable, minAvailable + 14));
  const [seenIds, setSeenIds] = useState<Set<string>>(() => new Set());
  const [questions, setQuestions] = useState<TrainingQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, TrainingAnswerDraft>>({});
  const [phase, setPhase] = useState<'setup' | 'active' | 'results'>('setup');
  const [gradedResults, setGradedResults] = useState<GradedItem[]>([]);

  const scopedCount = useMemo(() => {
    const low = Math.min(fromNumber, toNumber);
    const high = Math.max(fromNumber, toNumber);
    return hadiths.filter((h) => {
      const n = h.displayNumber ?? h.id;
      return n >= low && n <= high;
    }).length;
  }, [hadiths, fromNumber, toNumber]);

  const startTraining = (customSeen?: Set<string>) => {
    const low = Math.max(minAvailable, Math.min(fromNumber, toNumber));
    const high = Math.min(maxAvailable, Math.max(fromNumber, toNumber));
    const result = generateTrainingSession(
      hadiths,
      chapters,
      low,
      high,
      customSeen ?? seenIds
    );

    if (result.questions.length === 0) {
      onShowToast(
        'نطاق فارغ',
        'لا توجد أحاديث ضمن النطاق المحدد. يرجى اختيار أرقام صحيحة.',
        'info'
      );
      return;
    }

    setSeenIds(result.updatedSeenIds);
    setQuestions(result.questions);
    setAnswers({});
    setGradedResults([]);
    setPhase('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinishTraining = () => {
    const graded: GradedItem[] = questions.map((q) => {
      const ans = answers[q.id] || {};
      if (q.type === 'mcq') {
        const chosenIdx = ans.selectedOptionIndex;
        const correctIdx = q.correctOptionIndex ?? 0;
        const isCorrect = chosenIdx !== undefined && chosenIdx === correctIdx;
        return {
          question: q,
          isCorrect,
          studentAnswerDisplay:
            chosenIdx !== undefined && q.options?.[chosenIdx]
              ? q.options[chosenIdx]
              : 'لم يتم الاختيار',
          correctAnswerDisplay: q.options?.[correctIdx] || '',
        };
      }

      if (q.type === 'true_false') {
        const chosenBool = ans.selectedBoolean;
        const correctBool = Boolean(q.correctBoolean);
        const isCorrect = chosenBool !== undefined && chosenBool === correctBool;
        return {
          question: q,
          isCorrect,
          studentAnswerDisplay:
            chosenBool === undefined ? 'لم يتم الاختيار' : chosenBool ? 'صحيحة' : 'خاطئة',
          correctAnswerDisplay: correctBool ? 'صحيحة' : 'خاطئة',
        };
      }

      // Essay evaluation with semantic tolerance
      const studentText = (ans.answerText || '').trim();
      const modelAns = q.modelAnswer || '';
      const evalRes = evaluateArabicEssayAnswer(studentText, modelAns, q.acceptedKeywords || []);
      return {
        question: q,
        isCorrect: evalRes.isCorrect,
        studentAnswerDisplay: studentText || 'لم تُكتب إجابة',
        correctAnswerDisplay: modelAns,
      };
    });

    setGradedResults(graded);
    setPhase('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const correctCount = gradedResults.filter((r) => r.isCorrect).length;
  const wrongResults = gradedResults.filter((r) => !r.isCorrect);
  const wrongCount = wrongResults.length;
  const percentage =
    gradedResults.length > 0 ? Math.round((correctCount / gradedResults.length) * 100) : 0;

  const answeredCount = questions.filter((q) => {
    const a = answers[q.id];
    if (!a) return false;
    if (q.type === 'mcq') return a.selectedOptionIndex !== undefined;
    if (q.type === 'true_false') return a.selectedBoolean !== undefined;
    return Boolean(a.answerText?.trim());
  }).length;

  return (
    <section className="space-y-space-lg">
      {/* Setup Phase */}
      {phase === 'setup' && (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-md border border-outline-variant/20 space-y-space-lg max-w-3xl mx-auto">
          <div className="flex items-start gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-2xl">fitness_center</span>
            </div>
            <div>
              <span className="text-xs font-bold text-secondary block">
                التدريب التفاعلي الذاتي (متاح دائماً)
              </span>
              <h2 className="font-headline-lg text-2xl font-bold text-primary">
                إعداد جلسة تدريب من ١٠ أسئلة متنوعة
              </h2>
              <p className="text-sm text-on-surface-variant mt-1 leading-relaxed">
                حدّد نطاق الأحاديث التي ترغب في التدرب عليها. سيقوم النظام بتوليد ١٠ أسئلة عشوائية
                متنوعة بين المقالية والصح والخطأ والاختيارات المتعددة بمستويات متدرجة دون تكرار.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md bg-surface-container-low p-space-lg rounded-xl border border-outline-variant/20">
            <div>
              <label
                htmlFor="training-from"
                className="text-xs font-bold text-primary block mb-1.5"
              >
                رقم الحديث الأول في النطاق
              </label>
              <input
                id="training-from"
                type="number"
                min={minAvailable}
                max={maxAvailable}
                value={fromNumber}
                onChange={(e) => setFromNumber(Number(e.target.value) || minAvailable)}
                className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2.5 text-sm font-bold text-primary focus:outline-none focus:ring-2 focus:ring-primary tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="training-to" className="text-xs font-bold text-primary block mb-1.5">
                رقم الحديث الأخير في النطاق
              </label>
              <input
                id="training-to"
                type="number"
                min={minAvailable}
                max={maxAvailable}
                value={toNumber}
                onChange={(e) => setToNumber(Number(e.target.value) || maxAvailable)}
                className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2.5 text-sm font-bold text-primary focus:outline-none focus:ring-2 focus:ring-primary tabular-nums"
              />
            </div>
          </div>

          {/* Quick preset ranges */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-on-surface-variant">نطاقات سريعة:</span>
            <button
              type="button"
              onClick={() => {
                setFromNumber(minAvailable);
                setToNumber(Math.min(maxAvailable, minAvailable + 13));
              }}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary-container text-primary font-semibold transition-colors cursor-pointer"
            >
              الأحاديث ١ - ١٤
            </button>
            <button
              type="button"
              onClick={() => {
                setFromNumber(10);
                setToNumber(Math.min(maxAvailable, 25));
              }}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary-container text-primary font-semibold transition-colors cursor-pointer"
            >
              الأحاديث ١٠ - ٢٥
            </button>
            <button
              type="button"
              onClick={() => {
                setFromNumber(minAvailable);
                setToNumber(maxAvailable);
              }}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary-container text-primary font-semibold transition-colors cursor-pointer"
            >
              كامل المقرر ({toArabicDigits(minAvailable)} - {toArabicDigits(maxAvailable)})
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/20">
            <div className="text-xs text-on-surface-variant space-y-0.5">
              <div className="font-bold text-primary tabular-nums">
                عدد الأحاديث داخل النطاق المختار: {toArabicDigits(scopedCount)} حديثاً
              </div>
              <div>
                عدد أسئلة الجلسة: {toArabicDigits(TRAINING_QUESTION_COUNT)} أسئلة عشوائية متجددة
              </div>
            </div>

            <button
              type="button"
              onClick={() => startTraining()}
              disabled={scopedCount === 0}
              className="bg-primary hover:bg-primary-container text-on-primary px-space-xl py-space-sm rounded-xl font-bold text-sm shadow-md flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-lg">play_arrow</span>
              <span>بدء التدريب الآن (١٠ أسئلة)</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Training Questions */}
      {phase === 'active' && (
        <div className="space-y-space-md max-w-4xl mx-auto">
          <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-secondary block">
                نطاق التدريب: من الحديث {toArabicDigits(Math.min(fromNumber, toNumber))} إلى{' '}
                {toArabicDigits(Math.max(fromNumber, toNumber))}
              </span>
              <h2 className="font-headline-lg text-xl font-bold text-primary">
                جلسة التدريب العشوائي ({toArabicDigits(questions.length)} أسئلة)
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-primary bg-surface-container-low px-3 py-1.5 rounded-lg tabular-nums">
                تمت الإجابة: {toArabicDigits(answeredCount)} / {toArabicDigits(questions.length)}
              </span>
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-high hover:bg-surface-container-highest text-on-surface cursor-pointer"
              >
                تغيير النطاق
              </button>
            </div>
          </div>

          <div className="space-y-space-md">
            {questions.map((q, idx) => {
              const draft = answers[q.id] || {};
              const typeLabel =
                q.type === 'mcq'
                  ? 'اختيار من متعدد'
                  : q.type === 'true_false'
                  ? 'صح أو خطأ'
                  : 'سؤال مقالي';

              return (
                <div
                  key={q.id}
                  className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-primary text-on-primary text-xs font-bold flex items-center justify-center tabular-nums">
                        {toArabicDigits(idx + 1)}
                      </span>
                      <span className="text-xs font-bold text-secondary bg-secondary-container/60 text-on-secondary-fixed px-2.5 py-1 rounded-md">
                        {typeLabel}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-on-surface-variant">
                      الحديث رقم {toArabicDigits(q.hadithNumber)}
                    </span>
                  </div>

                  <p className="font-headline-sm text-base sm:text-lg font-bold text-primary leading-relaxed">
                    {q.prompt}
                  </p>

                  {q.type === 'mcq' && q.options && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, optIdx) => {
                        const selected = draft.selectedOptionIndex === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: { ...prev[q.id], selectedOptionIndex: optIdx },
                              }))
                            }
                            className={`text-right p-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer flex items-center gap-2.5 ${
                              selected
                                ? 'bg-primary text-on-primary border-primary shadow-sm'
                                : 'bg-surface-container-low hover:bg-surface-container text-on-surface border-outline-variant/30'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 text-[11px] ${
                                selected
                                  ? 'border-on-primary bg-white/20 text-on-primary'
                                  : 'border-outline text-on-surface-variant'
                              }`}
                            >
                              {selected ? '✓' : toArabicDigits(optIdx + 1)}
                            </span>
                            <span className="leading-snug">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'true_false' && (
                    <div className="flex flex-wrap gap-3">
                      {[
                        { val: true, label: 'العبارة صحيحة', icon: 'check_circle' },
                        { val: false, label: 'العبارة خاطئة', icon: 'cancel' },
                      ].map((item) => {
                        const selected = draft.selectedBoolean === item.val;
                        return (
                          <button
                            key={String(item.val)}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: { ...prev[q.id], selectedBoolean: item.val },
                              }))
                            }
                            className={`px-5 py-2.5 rounded-xl border text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                              selected
                                ? 'bg-primary text-on-primary border-primary shadow-sm'
                                : 'bg-surface-container-low hover:bg-surface-container text-primary border-outline-variant/30'
                            }`}
                          >
                            <span className="material-symbols-outlined text-lg">{item.icon}</span>
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'essay' && (
                    <div className="space-y-1.5">
                      <textarea
                        rows={3}
                        value={draft.answerText || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [q.id]: { ...prev[q.id], answerText: e.target.value },
                          }))
                        }
                        placeholder="اكتب إجابتك هنا بأسلوب واضح وصحيح المعنى..."
                        className="w-full bg-surface-container-low border border-outline-variant/40 rounded-xl p-3 text-sm text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary"
                      />
                      <span className="text-[11px] text-on-surface-variant block">
                        يراعي التقييم اختلاف الصياغة اللغوية متى ما أصاب الطالب المعنى العلمي الصحيح.
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-on-surface-variant">
              تأكد من الإجابة على جميع الأسئلة العشرة قبل اعتماد النتيجة.
            </span>
            <button
              type="button"
              onClick={handleFinishTraining}
              className="bg-primary hover:bg-primary-container text-on-primary px-space-xl py-space-sm rounded-xl font-bold text-sm shadow-md flex items-center gap-2 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-lg">fact_check</span>
              <span>إنهاء التدريب وعرض النتيجة</span>
            </button>
          </div>
        </div>
      )}

      {/* Results Phase */}
      {phase === 'results' && (
        <div className="space-y-space-lg max-w-4xl mx-auto">
          <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-md border border-outline-variant/20 space-y-space-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-secondary block">نتيجة التدريب الذاتي</span>
                <h2 className="font-headline-xl text-2xl sm:text-3xl font-bold text-primary">
                  ملخص الأداء التدريبي
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPhase('setup')}
                  className="px-space-md py-2 rounded-xl text-xs sm:text-sm font-semibold bg-surface-container-high hover:bg-surface-container-highest text-on-surface cursor-pointer"
                >
                  تغيير النطاق
                </button>
                <button
                  type="button"
                  onClick={() => startTraining()}
                  className="bg-primary hover:bg-primary-container text-on-primary px-space-lg py-2 rounded-xl text-xs sm:text-sm font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">refresh</span>
                  <span>إعادة التدريب</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-md">
              <div className="bg-surface-container-low rounded-xl p-space-md text-center border border-outline-variant/20">
                <span className="text-xs text-on-surface-variant block">عدد الأسئلة الكلي</span>
                <span className="font-headline-lg text-3xl font-bold text-primary block mt-1 tabular-nums">
                  {toArabicDigits(gradedResults.length)}
                </span>
              </div>
              <div className="bg-primary-fixed/40 rounded-xl p-space-md text-center border border-primary/20">
                <span className="text-xs text-primary font-semibold block">الإجابات الصحيحة</span>
                <span className="font-headline-lg text-3xl font-bold text-primary block mt-1 tabular-nums">
                  {toArabicDigits(correctCount)}
                </span>
              </div>
              <div className="bg-error-container/60 rounded-xl p-space-md text-center border border-error/20">
                <span className="text-xs text-on-error-container font-semibold block">
                  الإجابات الخاطئة
                </span>
                <span className="font-headline-lg text-3xl font-bold text-error block mt-1 tabular-nums">
                  {toArabicDigits(wrongCount)}
                </span>
              </div>
              <div className="bg-secondary-container/70 rounded-xl p-space-md text-center border border-secondary/30">
                <span className="text-xs text-on-secondary-fixed font-semibold block">
                  النسبة المئوية
                </span>
                <span className="font-headline-lg text-3xl font-bold text-on-secondary-fixed block mt-1 tabular-nums">
                  {toArabicDigits(percentage)}٪
                </span>
              </div>
            </div>
          </div>

          {/* Wrong Questions Review with Correct Answers */}
          {wrongResults.length > 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-sm border border-outline-variant/20 space-y-space-md">
              <h3 className="font-headline-sm text-lg font-bold text-primary flex items-center gap-2">
                <span className="material-symbols-outlined text-error">rule</span>
                <span>الإجابات الصحيحة للأسئلة التي أخطأت فيها ({toArabicDigits(wrongCount)})</span>
              </h3>
              <div className="space-y-3">
                {wrongResults.map((item, idx) => (
                  <div
                    key={item.question.id}
                    className="bg-surface-container-low rounded-xl p-space-md border border-error/25 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs text-secondary font-bold">
                      <span>
                        خطأ رقم {toArabicDigits(idx + 1)} · الحديث رقم{' '}
                        {toArabicDigits(item.question.hadithNumber)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-primary">{item.question.prompt}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                      <div className="bg-error-container/50 text-on-error-container p-2.5 rounded-lg">
                        <span className="font-bold block mb-0.5">إجابتك:</span>
                        <span>{item.studentAnswerDisplay}</span>
                      </div>
                      <div className="bg-primary-fixed/40 text-primary p-2.5 rounded-lg">
                        <span className="font-bold block mb-0.5">الإجابة الصحيحة المعتمدة:</span>
                        <span className="font-semibold">{item.correctAnswerDisplay}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-primary-fixed/40 rounded-2xl p-space-xl text-center border border-primary/20 space-y-2">
              <span className="material-symbols-outlined text-4xl text-primary">emoji_events</span>
              <h3 className="font-headline-sm text-xl font-bold text-primary">
                أحسنت! أتقنت جميع الأسئلة العشرة بنسبة ١٠٠٪
              </h3>
              <p className="text-sm text-on-surface-variant">
                يمكنك الضغط على «إعادة التدريب» للحصول على عشرة أسئلة جديدة ومختلفة.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
