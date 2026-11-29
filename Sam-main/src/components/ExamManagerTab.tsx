import { useState, useEffect, useCallback } from 'react';
import type { Exam, ExamAttempt, ExamQuestion, ExamQuestionType, StudentRecord } from '../types';
import { toArabicDigits } from '../data/constants';
import {
  cancelExamApi,
  createExamApi,
  deleteExamApi,
  fetchExamResultsApi,
  fetchExamsApi,
  gradeExamAttemptApi,
  publishExamApi,
  updateExamApi,
} from '../utils/api';

interface ExamManagerTabProps {
  authToken: string;
  onShowToast: (title: string, description: string, icon?: string) => void;
}

function toLocalInputValue(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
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

interface QuestionDraft {
  questionOrder: number;
  type: ExamQuestionType;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  correctBoolean: boolean;
  modelAnswer: string;
  points: number;
}

export function ExamManagerTab({ authToken, onShowToast }: ExamManagerTabProps) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [subView, setSubView] = useState<'list' | 'builder' | 'results'>('list');

  // Exam Builder State
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAtLocal, setStartsAtLocal] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 5 * 60 * 1000).toISOString())
  );
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [endsAtLocal, setEndsAtLocal] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 65 * 60 * 1000).toISOString())
  );
  const [questionCount, setQuestionCount] = useState(3);
  const [questionsDraft, setQuestionsDraft] = useState<QuestionDraft[]>([]);

  // Quick Question Editor State inside Builder
  const [qType, setQType] = useState<ExamQuestionType>('mcq');
  const [qPrompt, setQPrompt] = useState('');
  const [qOptions, setQOptions] = useState<string[]>(['', '', '', '']);
  const [qCorrectOption, setQCorrectOption] = useState(0);
  const [qCorrectBool, setQCorrectBool] = useState(true);
  const [qModelAnswer, setQModelAnswer] = useState('');
  const [qPoints, setQPoints] = useState(2);

  // Results & Grading State
  const [resultsExam, setResultsExam] = useState<Exam | null>(null);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [notTakenStudents, setNotTakenStudents] = useState<StudentRecord[]>([]);
  const [stats, setStats] = useState<{
    totalAttempts: number;
    submittedCount: number;
    gradedCount: number;
    pendingGradingCount: number;
    notTakenCount: number;
    averagePercentage: number;
    highestPercentage: number;
  } | null>(null);
  const [gradingAttemptId, setGradingAttemptId] = useState<string | null>(null);
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { earnedPoints: number; supervisorFeedback: string }>
  >({});

  const loadExams = useCallback(async () => {
    try {
      const res = await fetchExamsApi(authToken);
      setExams(res.exams);
    } catch (err) {
      onShowToast(
        'تعذر تحميل الاختبارات',
        err instanceof Error ? err.message : 'حدث خطأ.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, onShowToast]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const resetBuilder = () => {
    setEditingExamId(null);
    setTitle('');
    setDescription('');
    const nowPlus5 = new Date(Date.now() + 5 * 60 * 1000);
    const nowPlus65 = new Date(Date.now() + 65 * 60 * 1000);
    setStartsAtLocal(toLocalInputValue(nowPlus5.toISOString()));
    setDurationMinutes(20);
    setEndsAtLocal(toLocalInputValue(nowPlus65.toISOString()));
    setQuestionCount(3);
    setQuestionsDraft([]);
  };

  const openEditExam = (exam: Exam) => {
    setEditingExamId(exam.id);
    setTitle(exam.title);
    setDescription(exam.description);
    setStartsAtLocal(toLocalInputValue(exam.startsAt));
    setEndsAtLocal(toLocalInputValue(exam.endsAt));
    setDurationMinutes(exam.durationMinutes);
    setQuestionCount(exam.questionCount);
    setQuestionsDraft(
      (exam.questions || []).map((q, idx) => ({
        questionOrder: idx + 1,
        type: q.type,
        prompt: q.prompt,
        options: q.options || [],
        correctOptionIndex: q.correctOptionIndex ?? 0,
        correctBoolean: q.correctBoolean ?? true,
        modelAnswer: q.modelAnswer || '',
        points: q.points || 1,
      }))
    );
    setSubView('builder');
  };

  const handleAddQuestionToDraft = () => {
    if (!qPrompt.trim()) {
      onShowToast('نص السؤال مطلوب', 'أدخل نص السؤال أو العبارة أولاً.', 'info');
      return;
    }

    if (qType === 'mcq') {
      const validOpts = qOptions.map((o) => o.trim()).filter(Boolean);
      if (validOpts.length < 2) {
        onShowToast('خيارات غير كافية', 'أدخل خيارين على الأقل لسؤال الاختيارات.', 'info');
        return;
      }
      const next: QuestionDraft = {
        questionOrder: questionsDraft.length + 1,
        type: 'mcq',
        prompt: qPrompt.trim(),
        options: validOpts,
        correctOptionIndex: Math.min(qCorrectOption, validOpts.length - 1),
        correctBoolean: true,
        modelAnswer: '',
        points: qPoints,
      };
      setQuestionsDraft((prev) => [...prev, next]);
    } else if (qType === 'true_false') {
      const next: QuestionDraft = {
        questionOrder: questionsDraft.length + 1,
        type: 'true_false',
        prompt: qPrompt.trim(),
        options: [],
        correctOptionIndex: 0,
        correctBoolean: qCorrectBool,
        modelAnswer: '',
        points: qPoints,
      };
      setQuestionsDraft((prev) => [...prev, next]);
    } else {
      if (!qModelAnswer.trim()) {
        onShowToast('الإجابة النموذجية مطلوبة', 'أدخل الإجابة النموذجية للسؤال المقالي.', 'info');
        return;
      }
      const next: QuestionDraft = {
        questionOrder: questionsDraft.length + 1,
        type: 'essay',
        prompt: qPrompt.trim(),
        options: [],
        correctOptionIndex: 0,
        correctBoolean: true,
        modelAnswer: qModelAnswer.trim(),
        points: qPoints,
      };
      setQuestionsDraft((prev) => [...prev, next]);
    }

    setQPrompt('');
    setQOptions(['', '', '', '']);
    setQCorrectOption(0);
    setQModelAnswer('');
  };

  const handleSaveExam = async (publishNow: boolean) => {
    if (!title.trim() || !startsAtLocal) {
      onShowToast('بيانات ناقصة', 'أدخل اسم الاختبار وتاريخ البدء.', 'info');
      return;
    }
    if (publishNow && questionsDraft.length !== questionCount) {
      onShowToast(
        'عدد الأسئلة غير مطابق',
        `حددت عدد الأسئلة (${toArabicDigits(questionCount)}) والمضاف حالياً (${toArabicDigits(
          questionsDraft.length
        )}).`,
        'info'
      );
      return;
    }

    const startsAtIso = new Date(startsAtLocal).toISOString();
    const endsAtIso = endsAtLocal ? new Date(endsAtLocal).toISOString() : undefined;

    try {
      const formattedQuestions: Array<Omit<ExamQuestion, 'id' | 'examId'>> = questionsDraft.map(
        (q, idx) => ({
          questionOrder: idx + 1,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          correctOptionIndex: q.type === 'mcq' ? q.correctOptionIndex : null,
          correctBoolean: q.type === 'true_false' ? q.correctBoolean : null,
          modelAnswer: q.type === 'essay' ? q.modelAnswer : null,
          points: q.points,
        })
      );

      if (editingExamId) {
        await updateExamApi(authToken, editingExamId, {
          title: title.trim(),
          description: description.trim(),
          startsAt: startsAtIso,
          endsAt: endsAtIso,
          durationMinutes,
          questionCount,
          questions: formattedQuestions,
        });
        if (publishNow) {
          await publishExamApi(authToken, editingExamId);
        }
        onShowToast(
          publishNow ? 'تم تعديل ونشر الاختبار' : 'تم تحديث مسودة الاختبار',
          'تم حفظ البيانات في قاعدة البيانات.',
          'check_circle'
        );
      } else {
        await createExamApi(authToken, {
          title: title.trim(),
          description: description.trim(),
          startsAt: startsAtIso,
          endsAt: endsAtIso,
          durationMinutes,
          questionCount,
          questionTypes: Array.from(new Set(questionsDraft.map((q) => q.type))),
          publishNow,
          questions: formattedQuestions,
        });
        onShowToast(
          publishNow ? 'تم إنشاء ونشر الاختبار' : 'تم حفظ مسودة الاختبار',
          publishNow
            ? 'سيظهر الاختبار تلقائياً للطلاب ويفتح في موعده المحدد.'
            : 'يمكنك استكمال الأسئلة ونشره لاحقاً.',
          'quiz'
        );
      }

      resetBuilder();
      setSubView('list');
      loadExams();
    } catch (err) {
      onShowToast(
        'تعذر حفظ الاختبار',
        err instanceof Error ? err.message : 'تحقق من البيانات.',
        'error'
      );
    }
  };

  const openExamResults = async (examId: string) => {
    try {
      const res = await fetchExamResultsApi(authToken, examId);
      setResultsExam(res.exam);
      setAttempts(res.attempts);
      setNotTakenStudents(res.notTakenStudents);
      setStats(res.stats);
      setGradingAttemptId(null);
      setSubView('results');
    } catch (err) {
      onShowToast(
        'تعذر تحميل النتائج',
        err instanceof Error ? err.message : 'حدث خطأ.',
        'error'
      );
    }
  };

  const openAttemptGrading = (attempt: ExamAttempt) => {
    setGradingAttemptId(attempt.id);
    const initial: Record<string, { earnedPoints: number; supervisorFeedback: string }> = {};
    (resultsExam?.questions || []).forEach((q) => {
      if (q.type === 'essay') {
        const existingAns = (attempt.answers || []).find((a) => a.questionId === q.id);
        initial[q.id] = {
          earnedPoints: existingAns?.earnedPoints ?? q.points,
          supervisorFeedback: existingAns?.supervisorFeedback || '',
        };
      }
    });
    setGradeInputs(initial);
  };

  const handleSaveEssayGrades = async (attemptId: string) => {
    if (!resultsExam) return;
    try {
      const grades = Object.entries(gradeInputs).map(([questionId, val]) => ({
        questionId,
        earnedPoints: val.earnedPoints,
        supervisorFeedback: val.supervisorFeedback,
      }));
      await gradeExamAttemptApi(authToken, resultsExam.id, attemptId, grades);
      onShowToast('تم اعتماد تصحيح المقالي', 'تم تحديث درجة الطالب النهائية في قاعدة البيانات.', 'verified');
      openExamResults(resultsExam.id);
    } catch (err) {
      onShowToast(
        'تعذر حفظ الدرجات',
        err instanceof Error ? err.message : 'حدث خطأ.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-space-lg">
      {/* Header Controls */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline-sm text-lg font-bold text-primary flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary">quiz</span>
            <span>إدارة الاختبارات والنتائج</span>
          </h2>
          <p className="text-xs text-on-surface-variant">
            أنشئ اختبارات مقالية وموضوعية مجدولة بموعد بدء وإغلاق تلقائي، وراجع درجات وإجابات
            الطلاب.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'list'
                ? 'bg-primary text-on-primary'
                : 'bg-surface-container-low text-primary hover:bg-surface-container-high'
            }`}
          >
            قائمة الاختبارات ({toArabicDigits(exams.length)})
          </button>
          <button
            type="button"
            onClick={() => {
              resetBuilder();
              setSubView('builder');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
              subView === 'builder'
                ? 'bg-primary text-on-primary'
                : 'bg-secondary-container text-on-secondary-fixed hover:bg-secondary hover:text-on-secondary'
            }`}
          >
            <span className="material-symbols-outlined text-base">add_circle</span>
            <span>إنشاء اختبار جديد</span>
          </button>
        </div>
      </div>

      {/* Subview 1: Exams List */}
      {subView === 'list' && (
        <div className="space-y-3">
          {loading ? (
            <div className="bg-surface-container-lowest rounded-2xl p-space-xl text-center text-sm text-on-surface-variant">
              جاري تحميل الاختبارات...
            </div>
          ) : exams.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-space-xl text-center space-y-2 border border-outline-variant/20">
              <span className="material-symbols-outlined text-4xl text-secondary">assignment</span>
              <h3 className="font-headline-sm text-lg font-bold text-primary">
                لا توجد اختبارات بعد
              </h3>
              <p className="text-xs text-on-surface-variant">
                اضغط على «إنشاء اختبار جديد» لإعداد أول اختبار ونشره في بوابة الطالب.
              </p>
            </div>
          ) : (
            exams.map((exam) => {
              const canEdit =
                exam.status === 'draft' ||
                (exam.status === 'published' && Date.now() < new Date(exam.startsAt).getTime());

              return (
                <div
                  key={exam.id}
                  className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-headline-sm text-base sm:text-lg font-bold text-primary">
                          {exam.title}
                        </h3>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded ${
                            exam.status === 'published'
                              ? exam.phase === 'active'
                                ? 'bg-primary text-on-primary'
                                : exam.phase === 'upcoming'
                                ? 'bg-secondary-container text-on-secondary-fixed'
                                : 'bg-surface-container-high text-on-surface-variant'
                              : exam.status === 'cancelled'
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-surface-container-low text-secondary'
                          }`}
                        >
                          {exam.status === 'draft'
                            ? 'مسودة'
                            : exam.status === 'cancelled'
                            ? 'ملغي'
                            : exam.phase === 'active'
                            ? 'منشور · متاح الآن'
                            : exam.phase === 'upcoming'
                            ? 'منشور · مجدول'
                            : 'منشور · منتهي'}
                        </span>
                      </div>
                      {exam.description && (
                        <p className="text-xs text-on-surface-variant">{exam.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-xs text-on-surface-variant pt-1">
                        <span>البدء: {formatArabicDateTime(exam.startsAt)}</span>
                        <span>·</span>
                        <span>الإغلاق: {formatArabicDateTime(exam.endsAt)}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          المدة: {toArabicDigits(exam.durationMinutes)} دقيقة
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          الأسئلة: {toArabicDigits(exam.questions?.length || 0)} /{' '}
                          {toArabicDigits(exam.questionCount)}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums font-bold text-primary">
                          المشاركات: {toArabicDigits(exam.attemptCount || 0)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openExamResults(exam.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary text-on-primary hover:bg-primary-container cursor-pointer flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-base">bar_chart</span>
                        <span>النتائج والتصحيح</span>
                      </button>

                      {exam.status === 'draft' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await publishExamApi(authToken, exam.id);
                              onShowToast('تم نشر الاختبار', 'أصبح مجدولاً في بوابة الطالب.', 'publish');
                              loadExams();
                            } catch (err) {
                              onShowToast(
                                'تعذر النشر',
                                err instanceof Error ? err.message : 'أكمل الأسئلة أولاً.',
                                'error'
                              );
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-secondary text-on-secondary cursor-pointer"
                        >
                          نشر الاختبار
                        </button>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditExam(exam)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-low border border-outline-variant/40 text-primary hover:bg-surface-container-high cursor-pointer"
                        >
                          تعديل
                        </button>
                      )}

                      {exam.status === 'published' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await cancelExamApi(authToken, exam.id);
                            onShowToast('تم إلغاء الاختبار', 'تم إيقاف الاختبار عن الطلاب.', 'block');
                            loadExams();
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-secondary-container text-on-secondary-fixed cursor-pointer"
                        >
                          إلغاء الاختبار
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          await deleteExamApi(authToken, exam.id);
                          onShowToast('تم حذف الاختبار', 'تمت إزالة الاختبار وبياناته.', 'delete');
                          loadExams();
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-error-container text-on-error-container hover:bg-error hover:text-on-error cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Subview 2: Exam Builder */}
      {subView === 'builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Exam Settings + Added Questions */}
          <div className="lg:col-span-6 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
            <h3 className="font-headline-sm text-base font-bold text-primary">
              {editingExamId ? 'تعديل إعدادات الاختبار' : 'بيانات الاختبار الجديد'}
            </h3>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">اسم الاختبار</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: الاختبار الدوري الأول - باب أصل الإيمان"
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">
                  وصف الاختبار (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="تعليمات مختصرة للطلاب..."
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    تاريخ ووقت البدء
                  </label>
                  <input
                    type="datetime-local"
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    تاريخ ووقت الإغلاق التلقائي
                  </label>
                  <input
                    type="datetime-local"
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    مدة الاختبار (بالدقائق)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={360}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 15)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    عدد الأسئلة المطلوب
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value) || 1)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Added Questions Preview */}
            <div className="pt-3 border-t border-outline-variant/20 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-primary">
                  الأسئلة المضافة ({toArabicDigits(questionsDraft.length)} /{' '}
                  {toArabicDigits(questionCount)})
                </span>
              </div>

              {questionsDraft.length === 0 ? (
                <div className="text-xs text-on-surface-variant bg-surface-container-low p-3 rounded-xl text-center">
                  أضف الأسئلة من النموذج المجاور (يمكنك الجمع بين المقالي والصح والخطأ والاختيارات).
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
                  {questionsDraft.map((q, idx) => (
                    <div
                      key={idx}
                      className="bg-surface-container-low p-2.5 rounded-xl flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-secondary ml-1">
                          [{toArabicDigits(idx + 1)} ·{' '}
                          {q.type === 'mcq' ? 'اختيارات' : q.type === 'true_false' ? 'صح/خطأ' : 'مقالي'}
                          ]
                        </span>
                        <span className="font-semibold text-primary">{q.prompt}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setQuestionsDraft((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-error hover:bg-error-container p-1 rounded cursor-pointer shrink-0"
                      >
                        <span className="material-symbols-outlined text-base">delete</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleSaveExam(false)}
                className="flex-1 bg-surface-container-high hover:bg-surface-container-highest text-primary py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                حفظ كمسودة
              </button>
              <button
                type="button"
                onClick={() => handleSaveExam(true)}
                className="flex-1 bg-primary hover:bg-primary-container text-on-primary py-2.5 rounded-xl text-xs font-bold cursor-pointer shadow-sm"
              >
                نشر الاختبار في بوابة الطالب
              </button>
            </div>
          </div>

          {/* Add Question Sub-panel */}
          <div className="lg:col-span-6 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
            <h3 className="font-headline-sm text-base font-bold text-primary">
              إضافة سؤال إلى الاختبار
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'mcq', label: 'اختيارات متعددة' },
                  { id: 'true_false', label: 'صح أو خطأ' },
                  { id: 'essay', label: 'سؤال مقالي' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setQType(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    qType === t.id
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">
                {qType === 'true_false' ? 'نص العبارة' : 'نص السؤال'}
              </label>
              <textarea
                rows={2}
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="اكتب السؤال هنا..."
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
              />
            </div>

            {qType === 'mcq' && (
              <div className="space-y-2">
                <span className="text-xs font-bold text-on-surface block">
                  الخيارات (حدد الخيار الصحيح):
                </span>
                {qOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="mcq-correct"
                      checked={qCorrectOption === idx}
                      onChange={() => setQCorrectOption(idx)}
                      className="accent-primary cursor-pointer"
                    />
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setQOptions((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      placeholder={`الخيار ${toArabicDigits(idx + 1)}`}
                      className="flex-1 bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}

            {qType === 'true_false' && (
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-on-surface">الإجابة الصحيحة:</span>
                <button
                  type="button"
                  onClick={() => setQCorrectBool(true)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    qCorrectBool
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  صحيحة
                </button>
                <button
                  type="button"
                  onClick={() => setQCorrectBool(false)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    !qCorrectBool
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  خاطئة
                </button>
              </div>
            )}

            {qType === 'essay' && (
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">
                  الإجابة النموذجية المعتمدة
                </label>
                <textarea
                  rows={2}
                  value={qModelAnswer}
                  onChange={(e) => setQModelAnswer(e.target.value)}
                  placeholder="الإجابة النموذجية للاسترشاد بها عند التصحيح..."
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-on-surface">الدرجة:</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={qPoints}
                  onChange={(e) => setQPoints(Number(e.target.value) || 1)}
                  className="w-20 bg-surface-container-low border border-outline-variant/40 rounded-lg px-2 py-1 text-xs tabular-nums"
                />
              </div>

              <button
                type="button"
                onClick={handleAddQuestionToDraft}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-secondary text-on-secondary cursor-pointer flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-base">add</span>
                <span>إضافة السؤال للقائمة</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subview 3: Results, Statistics & Essay Grading */}
      {subView === 'results' && resultsExam && stats && (
        <div className="space-y-space-lg">
          <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-secondary block">تقرير وإحصائيات الاختبار</span>
                <h3 className="font-headline-lg text-xl font-bold text-primary">
                  {resultsExam.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-high text-primary cursor-pointer"
              >
                العودة للقائمة
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-[11px] text-on-surface-variant block">الذين أدوا الاختبار</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {toArabicDigits(stats.totalAttempts)}
                </span>
              </div>
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-[11px] text-on-surface-variant block">الذين لم يؤدوه</span>
                <span className="text-xl font-bold text-secondary tabular-nums">
                  {toArabicDigits(stats.notTakenCount)}
                </span>
              </div>
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-[11px] text-on-surface-variant block">بانتظار تصحيح مقالي</span>
                <span className="text-xl font-bold text-error tabular-nums">
                  {toArabicDigits(stats.pendingGradingCount)}
                </span>
              </div>
              <div className="bg-surface-container-low p-3 rounded-xl text-center">
                <span className="text-[11px] text-on-surface-variant block">متوسط الدرجات</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {toArabicDigits(stats.averagePercentage)}٪
                </span>
              </div>
              <div className="bg-primary-fixed/40 p-3 rounded-xl text-center">
                <span className="text-[11px] text-primary block">أعلى نتيجة</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {toArabicDigits(stats.highestPercentage)}٪
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
            {/* Taken Students + Essay Grading */}
            <div className="lg:col-span-8 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-3">
              <h4 className="font-headline-sm text-base font-bold text-primary">
                الطلاب الذين أدوا الاختبار ({toArabicDigits(attempts.length)})
              </h4>

              {attempts.length === 0 ? (
                <div className="text-xs text-on-surface-variant py-4 text-center bg-surface-container-low rounded-xl">
                  لم يتقدم أي طالب للاختبار حتى الآن.
                </div>
              ) : (
                attempts.map((att) => {
                  const hasEssay = (resultsExam.questions || []).some((q) => q.type === 'essay');
                  const isGrading = gradingAttemptId === att.id;

                  return (
                    <div
                      key={att.id}
                      className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/20 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm text-primary">
                            {att.studentName}{' '}
                            <span className="text-xs font-normal text-on-surface-variant">
                              ({att.groupName ? `المجموعة: ${att.groupName}` : att.studentId})
                            </span>
                          </div>
                          <div className="text-xs text-on-surface-variant tabular-nums">
                            الدرجة: {toArabicDigits(att.totalScore)} / {toArabicDigits(att.maxScore)}{' '}
                            · الحالة:{' '}
                            {att.status === 'graded'
                              ? 'مكتمل التصحيح'
                              : att.status === 'submitted'
                              ? 'بانتظار تصحيح المقالي'
                              : 'جاري الحل'}
                          </div>
                        </div>

                        {hasEssay && att.status !== 'in_progress' && (
                          <button
                            type="button"
                            onClick={() =>
                              isGrading ? setGradingAttemptId(null) : openAttemptGrading(att)
                            }
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary text-on-primary cursor-pointer"
                          >
                            {isGrading ? 'إغلاق التقييم' : 'مراجعة وتصحيح المقالي'}
                          </button>
                        )}
                      </div>

                      {isGrading && (
                        <div className="bg-surface-container-lowest p-space-md rounded-xl border border-primary/25 space-y-3">
                          {(resultsExam.questions || [])
                            .filter((q) => q.type === 'essay')
                            .map((q) => {
                              const ans = (att.answers || []).find((a) => a.questionId === q.id);
                              const inputVal = gradeInputs[q.id] || {
                                earnedPoints: q.points,
                                supervisorFeedback: '',
                              };

                              return (
                                <div
                                  key={q.id}
                                  className="p-3 rounded-lg bg-surface-container-low space-y-2 text-xs"
                                >
                                  <div className="font-bold text-primary">{q.prompt}</div>
                                  <div className="bg-surface-container-lowest p-2 rounded border border-outline-variant/20">
                                    <span className="font-bold text-secondary block">
                                      إجابة الطالب:
                                    </span>
                                    <span>{ans?.answerText || 'لم تُكتب إجابة'}</span>
                                  </div>
                                  {q.modelAnswer && (
                                    <div className="text-primary">
                                      <span className="font-bold">النموذجية: </span>
                                      {q.modelAnswer}
                                    </div>
                                  )}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                    <div>
                                      <label className="font-bold block mb-0.5">
                                        الدرجة (من {toArabicDigits(q.points)})
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={q.points}
                                        step={0.5}
                                        value={inputVal.earnedPoints}
                                        onChange={(e) =>
                                          setGradeInputs((prev) => ({
                                            ...prev,
                                            [q.id]: {
                                              ...inputVal,
                                              earnedPoints: Number(e.target.value) || 0,
                                            },
                                          }))
                                        }
                                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded px-2 py-1"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="font-bold block mb-0.5">
                                        ملاحظة المشرف (اختياري)
                                      </label>
                                      <input
                                        type="text"
                                        value={inputVal.supervisorFeedback}
                                        onChange={(e) =>
                                          setGradeInputs((prev) => ({
                                            ...prev,
                                            [q.id]: {
                                              ...inputVal,
                                              supervisorFeedback: e.target.value,
                                            },
                                          }))
                                        }
                                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded px-2 py-1"
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleSaveEssayGrades(att.id)}
                              className="px-4 py-2 rounded-lg text-xs font-bold bg-primary text-on-primary cursor-pointer"
                            >
                              اعتماد درجات الطالب
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Not Taken Students */}
            <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-3">
              <h4 className="font-headline-sm text-base font-bold text-primary">
                الطلاب الذين لم يؤدوا الاختبار ({toArabicDigits(notTakenStudents.length)})
              </h4>
              {notTakenStudents.length === 0 ? (
                <div className="text-xs text-primary bg-primary-fixed/40 p-3 rounded-xl text-center font-semibold">
                  أدى جميع الطلاب المسجلين هذا الاختبار.
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto custom-scrollbar">
                  {notTakenStudents.map((s) => (
                    <div
                      key={s.id}
                      className="bg-surface-container-low px-3 py-2 rounded-xl flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-bold text-primary block">{s.name}</span>
                        <span className="text-on-surface-variant">{s.circle}</span>
                      </div>
                      <span className="text-[11px] font-semibold text-secondary tabular-nums">
                        {s.id}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
