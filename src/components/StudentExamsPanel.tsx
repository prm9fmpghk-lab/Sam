import { useState, useEffect, useRef, useCallback } from 'react';
import type { Exam, ExamAttempt, ExamQuestion } from '../types';
import { formatSeconds, toArabicDigits } from '../data/constants';
import {
  fetchExamsApi,
  lookupExamAttemptApi,
  saveExamProgressApi,
  startExamAttemptApi,
  submitExamAttemptApi,
} from '../utils/api';

interface StudentExamsPanelProps {
  onShowToast: (title: string, description: string, icon?: string) => void;
}

interface AnswerDraft {
  answerText?: string | null;
  selectedOptionIndex?: number | null;
  selectedBoolean?: boolean | null;
}

const STUDENT_IDENTITY_KEY = 'aqidah_student_identity_v2';

function loadStudentIdentity(): { name: string; group: string } {
  try {
    const raw = localStorage.getItem(STUDENT_IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { name?: string; group?: string };
      if (parsed.name || parsed.group) {
        return { name: parsed.name || '', group: parsed.group || '' };
      }
    }
  } catch {
    // ignore
  }
  return { name: '', group: '' };
}

function formatArabicDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function StudentExamsPanel({ onShowToast }: StudentExamsPanelProps) {
  const initialIdentity = loadStudentIdentity();
  const [studentName, setStudentName] = useState(initialIdentity.name);
  const [groupName, setGroupName] = useState(initialIdentity.group);

  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Active exam taking or result viewing
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<ExamAttempt | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answersMap, setAnswersMap] = useState<Record<string, AnswerDraft>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [submitting, setSubmitting] = useState(false);

  const saveTimeoutRef = useRef<number | null>(null);
  const autoSubmitTriggeredRef = useRef(false);

  const loadExams = useCallback(async () => {
    try {
      const res = await fetchExamsApi();
      setExams(res.exams);
    } catch {
      // ignore transient poll error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExams();
    const poll = setInterval(loadExams, 20000);
    return () => clearInterval(poll);
  }, [loadExams]);

  // Tick local clock every second for upcoming countdown / active exam timer
  useEffect(() => {
    const tick = setInterval(() => {
      setNowMs(Date.now());
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    try {
      if (studentName.trim() || groupName.trim()) {
        localStorage.setItem(
          STUDENT_IDENTITY_KEY,
          JSON.stringify({ name: studentName, group: groupName })
        );
      }
    } catch {
      // ignore
    }
  }, [studentName, groupName]);

  const serializeAnswers = useCallback(
    (map: Record<string, AnswerDraft>) =>
      Object.entries(map).map(([questionId, val]) => ({
        questionId,
        answerText: val.answerText ?? null,
        selectedOptionIndex: val.selectedOptionIndex ?? null,
        selectedBoolean: val.selectedBoolean ?? null,
      })),
    []
  );

  const persistProgressNow = useCallback(
    async (examId: string, attemptId: string, map: Record<string, AnswerDraft>) => {
      setSavingStatus('saving');
      try {
        const res = await saveExamProgressApi(examId, attemptId, serializeAnswers(map));
        setSavingStatus('saved');
        if (res.attempt.status !== 'in_progress') {
          setActiveAttempt(res.attempt);
          setQuestions(res.questions);
        }
      } catch {
        setSavingStatus('error');
      }
    },
    [serializeAnswers]
  );

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (!activeExam || !activeAttempt || submitting) return;
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
      setSubmitting(true);
      try {
        const res = await submitExamAttemptApi(
          activeExam.id,
          activeAttempt.id,
          serializeAnswers(answersMap)
        );
        setActiveAttempt(res.attempt);
        setQuestions(res.questions);
        setActiveExam(res.exam);
        onShowToast(
          isAuto ? 'انتهى وقت الاختبار وتم الإرسال تلقائياً' : 'تم تسليم الاختبار بنجاح',
          res.attempt.status === 'graded'
            ? 'تم اعتماد النتيجة النهائية وعرض الدرجة.'
            : 'تم حفظ إجاباتك وإرسال الأسئلة المقالية للمشرف لتصحيحها.',
          'assignment_turned_in'
        );
        loadExams();
      } catch (err) {
        onShowToast(
          'تعذر إرسال الاختبار',
          err instanceof Error ? err.message : 'حاول مرة أخرى.',
          'error'
        );
      } finally {
        setSubmitting(false);
      }
    },
    [activeExam, activeAttempt, submitting, serializeAnswers, answersMap, onShowToast, loadExams]
  );

  // Auto-submit when timer hits 0 during active attempt
  useEffect(() => {
    if (
      activeExam &&
      activeAttempt &&
      activeAttempt.status === 'in_progress' &&
      remainingSeconds === 0 &&
      !autoSubmitTriggeredRef.current
    ) {
      autoSubmitTriggeredRef.current = true;
      handleSubmitExam(true);
    }
  }, [activeExam, activeAttempt, remainingSeconds, handleSubmitExam]);

  const hydrateAttempt = (payload: {
    attempt: ExamAttempt;
    questions: ExamQuestion[];
    exam: Exam;
  }) => {
    autoSubmitTriggeredRef.current = false;
    setActiveExam(payload.exam);
    setActiveAttempt(payload.attempt);
    setQuestions(payload.questions);
    setRemainingSeconds(payload.attempt.remainingSeconds ?? 0);

    const restored: Record<string, AnswerDraft> = {};
    (payload.attempt.answers || []).forEach((a) => {
      restored[a.questionId] = {
        answerText: a.answerText ?? '',
        selectedOptionIndex: a.selectedOptionIndex ?? null,
        selectedBoolean: a.selectedBoolean ?? null,
      };
    });
    setAnswersMap(restored);
    setSavingStatus('saved');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartOrResume = async (exam: Exam) => {
    if (studentName.trim().length < 2 || groupName.trim().length < 2) {
      onShowToast(
        'بيانات الطالب مطلوبة',
        'يرجى إدخال اسمك الكامل واسم المجموعة أعلى الصفحة لبدء الاختبار.',
        'badge'
      );
      return;
    }

    try {
      const payload = await startExamAttemptApi(exam.id, studentName.trim(), groupName.trim());
      hydrateAttempt(payload);
    } catch (err) {
      onShowToast(
        'تعذر فتح الاختبار',
        err instanceof Error ? err.message : 'تحقق من موعد الاختبار.',
        'error'
      );
    }
  };

  const handleCheckPreviousAttempt = async (exam: Exam) => {
    if (studentName.trim().length < 2 || groupName.trim().length < 2) {
      onShowToast(
        'بيانات الطالب مطلوبة',
        'أدخل اسمك الكامل واسم المجموعة للتحقق من نتيجتك.',
        'badge'
      );
      return;
    }
    try {
      const res = await lookupExamAttemptApi(exam.id, studentName.trim(), groupName.trim());
      if (!res.attempt || !res.questions || !res.exam) {
        onShowToast(
          'لا توجد مشاركة مسجلة',
          'لم تقم بأداء هذا الاختبار بالاسم واسم المجموعة المدخلين.',
          'info'
        );
        return;
      }
      hydrateAttempt({ attempt: res.attempt, questions: res.questions, exam: res.exam });
    } catch {
      onShowToast('خطأ', 'تعذر استرجاع النتيجة.', 'error');
    }
  };

  const handleAnswerChange = (
    questionId: string,
    patch: AnswerDraft,
    immediateSave: boolean
  ) => {
    if (!activeExam || !activeAttempt || activeAttempt.status !== 'in_progress') return;
    setAnswersMap((prev) => {
      const next = {
        ...prev,
        [questionId]: { ...prev[questionId], ...patch },
      };
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
      if (immediateSave) {
        persistProgressNow(activeExam.id, activeAttempt.id, next);
      } else {
        setSavingStatus('saving');
        saveTimeoutRef.current = window.setTimeout(() => {
          persistProgressNow(activeExam.id, activeAttempt.id, next);
        }, 650);
      }
      return next;
    });
  };

  // Active Taking or Graded Attempt Screen
  if (activeExam && activeAttempt) {
    const isInProgress = activeAttempt.status === 'in_progress';
    const answerByQ = new Map((activeAttempt.answers || []).map((a) => [a.questionId, a]));

    return (
      <section className="space-y-space-lg max-w-4xl mx-auto">
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-md border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-secondary block">
              {activeAttempt.studentName} · المجموعة: {activeAttempt.groupName || activeAttempt.studentId}
            </span>
            <h2 className="font-headline-lg text-xl sm:text-2xl font-bold text-primary">
              {activeExam.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isInProgress ? (
              <>
                <span
                  className={`px-3 py-1.5 rounded-xl text-sm font-bold flex items-center gap-1.5 tabular-nums ${
                    remainingSeconds <= 60
                      ? 'bg-error text-on-error animate-pulse'
                      : 'bg-primary text-on-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-lg">timer</span>
                  <span>الوقت المتبقي: {formatSeconds(remainingSeconds)}</span>
                </span>
                <span className="text-xs font-semibold text-on-surface-variant px-2">
                  {savingStatus === 'saving'
                    ? 'جاري الحفظ...'
                    : savingStatus === 'saved'
                    ? 'محفوظ تلقائياً'
                    : savingStatus === 'error'
                    ? 'سيُعاد الحفظ عند الاتصال'
                    : ''}
                </span>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveExam(null);
                  setActiveAttempt(null);
                }}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-surface-container-high hover:bg-surface-container-highest text-primary flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">arrow_forward</span>
                <span>الرجوع لقائمة الاختبارات</span>
              </button>
            )}
          </div>
        </div>

        {/* Score Summary when submitted or graded */}
        {!isInProgress && (
          <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-sm border border-outline-variant/20 space-y-space-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-headline-sm text-lg font-bold text-primary flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">assignment_turned_in</span>
                <span>
                  {activeAttempt.status === 'graded'
                    ? 'النتيجة النهائية المعتمدة'
                    : 'تم تسليم الاختبار · بانتظار تصحيح الأسئلة المقالية'}
                </span>
              </h3>
              <span
                className={`text-xs font-bold px-3 py-1 rounded-lg ${
                  activeAttempt.status === 'graded'
                    ? 'bg-primary-fixed/40 text-primary'
                    : 'bg-secondary-container text-on-secondary-fixed'
                }`}
              >
                {activeAttempt.status === 'graded' ? 'مكتمل التصحيح' : 'قيد مراجعة المشرف'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-xs text-on-surface-variant block">الدرجة الآلية</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {toArabicDigits(activeAttempt.autoScore)}
                </span>
              </div>
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-xs text-on-surface-variant block">درجة المقالي</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {activeAttempt.status === 'graded'
                    ? toArabicDigits(activeAttempt.manualScore)
                    : 'قيد المراجعة'}
                </span>
              </div>
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-xs text-on-surface-variant block">المجموع</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {toArabicDigits(activeAttempt.totalScore)} /{' '}
                  {toArabicDigits(activeAttempt.maxScore)}
                </span>
              </div>
              <div className="bg-secondary-container/60 p-3 rounded-xl text-center">
                <span className="text-xs text-on-secondary-fixed font-semibold block">النسبة</span>
                <span className="text-xl font-bold text-on-secondary-fixed tabular-nums">
                  {toArabicDigits(
                    activeAttempt.maxScore > 0
                      ? Math.round((activeAttempt.totalScore / activeAttempt.maxScore) * 100)
                      : 0
                  )}
                  ٪
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Questions List */}
        <div className="space-y-space-md">
          {questions.map((q, idx) => {
            const draft = answersMap[q.id] || {};
            const savedAns = answerByQ.get(q.id);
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
                    <span className="text-xs font-bold bg-secondary-container/60 text-on-secondary-fixed px-2.5 py-1 rounded-md">
                      {typeLabel}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-secondary tabular-nums">
                    {isInProgress
                      ? `${toArabicDigits(q.points)} درجة`
                      : savedAns?.earnedPoints !== null && savedAns?.earnedPoints !== undefined
                      ? `الدرجة: ${toArabicDigits(savedAns.earnedPoints)} / ${toArabicDigits(
                          q.points
                        )}`
                      : `بانتظار التقييم (${toArabicDigits(q.points)} درجة)`}
                  </span>
                </div>

                <p className="font-headline-sm text-base sm:text-lg font-bold text-primary leading-relaxed">
                  {q.prompt}
                </p>

                {q.type === 'mcq' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, optIdx) => {
                      const isSelected = draft.selectedOptionIndex === optIdx;
                      const isCorrectOpt = !isInProgress && q.correctOptionIndex === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={!isInProgress}
                          onClick={() =>
                            handleAnswerChange(q.id, { selectedOptionIndex: optIdx }, true)
                          }
                          className={`text-right p-3 rounded-xl border text-sm font-semibold transition-all flex items-center gap-2 ${
                            isInProgress ? 'cursor-pointer' : 'cursor-default'
                          } ${
                            isCorrectOpt
                              ? 'bg-primary-fixed/40 border-primary text-primary'
                              : isSelected
                              ? isInProgress
                                ? 'bg-primary text-on-primary border-primary'
                                : 'bg-error-container text-on-error-container border-error'
                              : 'bg-surface-container-low border-outline-variant/30 text-on-surface'
                          }`}
                        >
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {q.type === 'true_false' && (
                  <div className="flex flex-wrap gap-3">
                    {[
                      { val: true, label: 'صحيحة' },
                      { val: false, label: 'خاطئة' },
                    ].map((item) => {
                      const isSelected = draft.selectedBoolean === item.val;
                      const isRight = !isInProgress && q.correctBoolean === item.val;
                      return (
                        <button
                          key={String(item.val)}
                          type="button"
                          disabled={!isInProgress}
                          onClick={() =>
                            handleAnswerChange(q.id, { selectedBoolean: item.val }, true)
                          }
                          className={`px-5 py-2.5 rounded-xl border text-sm font-bold transition-all ${
                            isInProgress ? 'cursor-pointer' : 'cursor-default'
                          } ${
                            isRight
                              ? 'bg-primary-fixed/40 border-primary text-primary'
                              : isSelected
                              ? isInProgress
                                ? 'bg-primary text-on-primary border-primary'
                                : 'bg-error-container text-on-error-container border-error'
                              : 'bg-surface-container-low border-outline-variant/30 text-primary'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {q.type === 'essay' && (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      disabled={!isInProgress}
                      value={draft.answerText || ''}
                      onChange={(e) =>
                        handleAnswerChange(q.id, { answerText: e.target.value }, false)
                      }
                      placeholder="اكتب إجابتك المقالية هنا..."
                      className="w-full bg-surface-container-low border border-outline-variant/40 rounded-xl p-3 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-85"
                    />
                    {!isInProgress && q.modelAnswer && (
                      <div className="bg-primary-fixed/30 p-3 rounded-lg text-xs text-primary">
                        <span className="font-bold block mb-0.5">الإجابة النموذجية المعتمدة:</span>
                        <span>{q.modelAnswer}</span>
                      </div>
                    )}
                    {!isInProgress && savedAns?.supervisorFeedback && (
                      <div className="bg-secondary-container/50 p-3 rounded-lg text-xs text-on-secondary-fixed">
                        <span className="font-bold block mb-0.5">ملاحظة المشرف:</span>
                        <span>{savedAns.supervisorFeedback}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isInProgress && (
          <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => persistProgressNow(activeExam.id, activeAttempt.id, answersMap)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-surface-container-high hover:bg-surface-container-highest text-primary cursor-pointer"
            >
              حفظ التقدم الآن
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitExam(false)}
              className="bg-primary hover:bg-primary-container text-on-primary px-space-xl py-space-sm rounded-xl font-bold text-sm shadow-md flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-lg">send</span>
              <span>{submitting ? 'جاري التسليم...' : 'تسليم الاختبار النهائي'}</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  // Exams Directory
  return (
    <section className="space-y-space-lg">
      {/* Student Identity Box */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-secondary block">الاختبارات الرسمية المعتمدة</span>
            <h2 className="font-headline-lg text-xl sm:text-2xl font-bold text-primary">
              بوابة الاختبارات المنشورة من المشرفين
            </h2>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
              يظهر زر «بدء الاختبار» تلقائياً عند حلول موعد البدء، وتُحفظ إجاباتك وتقدمك آلياً في
              قاعدة البيانات.
            </p>
          </div>
          <button
            type="button"
            onClick={loadExams}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-low hover:bg-surface-container-high text-primary flex items-center gap-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            <span>تحديث القائمة</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-container-low p-space-md rounded-xl border border-outline-variant/20">
          <div>
            <label className="text-xs font-bold text-primary block mb-1">اسم الطالب الكامل</label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="أدخل الاسم الكامل للطالب"
              className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-primary block mb-1">
              اسم المجموعة
            </label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="مثال: مجموعة الفجر / حلقة التوحيد"
              className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>
      </div>

      {/* Published Exams Cards */}
      {loading ? (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl text-center text-sm text-on-surface-variant">
          جاري تحميل الاختبارات المنشورة...
        </div>
      ) : exams.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl text-center space-y-2 border border-outline-variant/20">
          <span className="material-symbols-outlined text-4xl text-secondary">quiz</span>
          <h3 className="font-headline-sm text-lg font-bold text-primary">
            لا توجد اختبارات منشورة حالياً
          </h3>
          <p className="text-sm text-on-surface-variant">
            عندما ينشر المشرف اختباراً جديداً سيظهر هنا مع موعد بدايته ومدته. يمكنك استخدام قسم
            «التدريب التفاعلي» في أي وقت.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
          {exams.map((exam) => {
            const startMs = new Date(exam.startsAt).getTime();
            const endMs = new Date(exam.endsAt).getTime();
            const isUpcoming = nowMs < startMs;
            const isEnded = nowMs >= endMs;
            const isActive = !isUpcoming && !isEnded;

            return (
              <div
                key={exam.id}
                className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/25 flex flex-col justify-between gap-space-md"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-headline-sm text-lg font-bold text-primary">
                      {exam.title}
                    </h3>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg shrink-0 ${
                        isActive
                          ? 'bg-primary text-on-primary'
                          : isUpcoming
                          ? 'bg-secondary-container text-on-secondary-fixed'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {isActive
                        ? 'متاح الآن'
                        : isUpcoming
                        ? 'مجدول · لم يبدأ بعد'
                        : 'انتهى وقت الاختبار'}
                    </span>
                  </div>

                  {exam.description && (
                    <p className="text-xs sm:text-sm text-on-surface-variant">{exam.description}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs bg-surface-container-low p-3 rounded-xl">
                    <div>
                      <span className="text-on-surface-variant block">موعد البدء:</span>
                      <span className="font-bold text-primary">{formatArabicDateTime(exam.startsAt)}</span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">موعد الإغلاق:</span>
                      <span className="font-bold text-primary">{formatArabicDateTime(exam.endsAt)}</span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">المدة:</span>
                      <span className="font-bold text-secondary tabular-nums">
                        {toArabicDigits(exam.durationMinutes)} دقيقة
                      </span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">عدد الأسئلة:</span>
                      <span className="font-bold text-secondary tabular-nums">
                        {toArabicDigits(exam.questionCount)} سؤالاً
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-outline-variant/20 flex flex-wrap items-center justify-between gap-2">
                  {isActive ? (
                    <button
                      type="button"
                      onClick={() => handleStartOrResume(exam)}
                      className="w-full bg-primary hover:bg-primary-container text-on-primary py-2.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
                    >
                      <span className="material-symbols-outlined text-lg">play_circle</span>
                      <span>بدء الاختبار / استكمال المحاولة</span>
                    </button>
                  ) : isUpcoming ? (
                    <div className="w-full text-center py-2 px-3 rounded-xl bg-surface-container-low text-xs font-semibold text-on-surface-variant flex items-center justify-center gap-1.5">
                      <span className="material-symbols-outlined text-base text-secondary">
                        schedule
                      </span>
                      <span>لا يمكن الدخول قبل حلول موعد الاختبار المحدد</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCheckPreviousAttempt(exam)}
                      className="w-full bg-surface-container-high hover:bg-surface-container-highest text-primary py-2 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-base">visibility</span>
                      <span>عرض نتيجتي في هذا الاختبار</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
