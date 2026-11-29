import { useState, useRef, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  Certificate,
  Chapter,
  Hadith,
  HadithAudioCollection,
  RecitationSubmission,
  StudentRecord,
  SupervisorUser,
  ViewRoute,
} from '../types';
import {
  formatSeconds,
  getEndTakhrijPhrase,
  getTakhrijPublisher,
  SUGGESTED_RECITERS,
  toArabicDigits,
} from '../data/constants';
import { CurriculumManagerTab } from './CurriculumManagerTab';
import { ExamManagerTab } from './ExamManagerTab';
import { SupervisorAnalyticsTab } from './SupervisorAnalyticsTab';
import { SupervisorManagementTab } from './SupervisorManagementTab';

const MAX_RECITERS_PER_HADITH = 3;

interface AdminDashboardViewProps {
  authToken: string;
  currentSupervisor: SupervisorUser;
  chapters: Chapter[];
  hadiths: Hadith[];
  recitationQueue: RecitationSubmission[];
  students: StudentRecord[];
  certificates: Certificate[];
  customAudios: Record<number, HadithAudioCollection>;
  onCreateChapter: (payload: {
    title: string;
    subtitle: string;
    description: string;
    icon?: string;
  }) => Promise<void>;
  onUpdateChapter: (
    id: number,
    payload: { title: string; subtitle: string; description: string; icon?: string }
  ) => Promise<void>;
  onReorderChapters: (orderedIds: number[]) => Promise<void>;
  onDeleteChapter: (id: number, moveToChapterId?: number) => Promise<void>;
  onCreateHadith: (payload: Omit<Hadith, 'id' | 'durationSeconds'>) => Promise<void>;
  onUpdateHadith: (id: number, payload: Partial<Omit<Hadith, 'id'>>) => Promise<void>;
  onReorderHadiths: (orderedIds: number[]) => Promise<void>;
  onDeleteHadith: (id: number) => Promise<void>;
  onUploadReciterFile: (
    hadithId: number,
    reciterName: string,
    file: Blob,
    fileName: string
  ) => Promise<void>;
  onSaveReciterUrl: (
    hadithId: number,
    reciterName: string,
    url: string,
    label?: string
  ) => Promise<void>;
  onSetActiveReciter: (hadithId: number, reciterId: string) => Promise<void>;
  onDeleteReciterTrack: (hadithId: number, reciterId: string) => Promise<void>;
  onReviewSubmission: (
    id: string,
    status: 'approved' | 'needs_revision',
    note: string
  ) => Promise<void>;
  onCreateStudent: (payload: {
    name: string;
    circle: string;
    id?: string;
    memorizedCount?: number;
    averageAccuracy?: number;
    status?: 'متميز' | 'منتظم' | 'متابع';
  }) => Promise<void>;
  onDeleteStudent: (id: string, studentName: string) => Promise<void>;
  onIssueCertificate: (cert: Omit<Certificate, 'id' | 'status'>) => Promise<Certificate>;
  onNavigate: (route: ViewRoute) => void;
  onShowToast: (title: string, description: string, icon?: string) => void;
}

type AdminTab =
  | 'analytics'
  | 'reviews'
  | 'audio'
  | 'curriculum'
  | 'exams'
  | 'supervisors'
  | 'students'
  | 'issue';

export function AdminDashboardView({
  authToken,
  currentSupervisor,
  chapters,
  hadiths,
  recitationQueue,
  students,
  certificates,
  customAudios,
  onCreateChapter,
  onUpdateChapter,
  onReorderChapters,
  onDeleteChapter,
  onCreateHadith,
  onUpdateHadith,
  onReorderHadiths,
  onDeleteHadith,
  onUploadReciterFile,
  onSaveReciterUrl,
  onSetActiveReciter,
  onDeleteReciterTrack,
  onReviewSubmission,
  onCreateStudent,
  onDeleteStudent,
  onIssueCertificate,
  onNavigate,
  onShowToast,
}: AdminDashboardViewProps) {
  const isSuperAdmin = currentSupervisor.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [studentSearch, setStudentSearch] = useState('');
  const [showAddStudentForm, setShowAddStudentForm] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentCircle, setNewStudentCircle] = useState('');
  const [newStudentId, setNewStudentId] = useState('');
  const [newStudentMemorized, setNewStudentMemorized] = useState(0);
  const [newStudentAccuracy, setNewStudentAccuracy] = useState(0);
  const [newStudentStatus, setNewStudentStatus] = useState<'متميز' | 'منتظم' | 'متابع'>('منتظم');
  const [isSavingStudent, setIsSavingStudent] = useState(false);
  const [confirmDeleteStudentId, setConfirmDeleteStudentId] = useState<string | null>(null);
  const [deletingStudentId, setDeletingStudentId] = useState<string | null>(null);
  const [audioSearch, setAudioSearch] = useState('');
  const [selectedAudioHadithId, setSelectedAudioHadithId] = useState<number>(hadiths[0]?.id ?? 1);
  const [batchReciterName, setBatchReciterName] = useState(SUGGESTED_RECITERS[0]);
  const [reciterNameDraft, setReciterNameDraft] = useState(SUGGESTED_RECITERS[0]);
  const [urlDraft, setUrlDraft] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  // Quick inline edit inside Audio tab
  const [isEditingInlineInAudio, setIsEditingInlineInAudio] = useState(false);
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlineNarrator, setInlineNarrator] = useState('');
  const [inlineMatn, setInlineMatn] = useState('');
  const [inlineSource, setInlineSource] = useState('');

  const batchFileInputRef = useRef<HTMLInputElement | null>(null);
  const singleFileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!isSuperAdmin && activeTab === 'supervisors') {
      setActiveTab('reviews');
    }
  }, [isSuperAdmin, activeTab]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Issue Certificate form state
  const [certStudentName, setCertStudentName] = useState('');
  const [certNationalId, setCertNationalId] = useState('');
  const [certAccuracy, setCertAccuracy] = useState(96);
  const [certSupervisor, setCertSupervisor] = useState(
    currentSupervisor.fullName || 'د. عبد العزيز بن محمد آل الشيخ'
  );

  const sortedHadiths = useMemo(
    () =>
      [...hadiths].sort(
        (a, b) =>
          (a.sortOrder ?? a.displayNumber ?? a.id) - (b.sortOrder ?? b.displayNumber ?? b.id)
      ),
    [hadiths]
  );

  const pendingCount = recitationQueue.filter((r) => r.status === 'pending').length;
  const avgAccuracy = Math.round(
    students.reduce((acc, s) => acc + s.averageAccuracy, 0) / Math.max(1, students.length)
  );

  const filteredStudents = students.filter(
    (s) =>
      !studentSearch.trim() ||
      s.name.includes(studentSearch.trim()) ||
      s.circle.includes(studentSearch.trim()) ||
      s.id.includes(studentSearch.trim())
  );

  const existingCircles = useMemo(
    () => Array.from(new Set(students.map((s) => s.circle).filter(Boolean))),
    [students]
  );

  const handleAddStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newStudentName.trim();
    const cleanCircle = newStudentCircle.trim();
    if (cleanName.length < 2 || cleanCircle.length < 2) {
      onShowToast(
        'حقول مطلوبة',
        'يرجى إدخال الاسم الكامل للطالب واسم الحلقة أو المجموعة.',
        'info'
      );
      return;
    }

    try {
      setIsSavingStudent(true);
      await onCreateStudent({
        name: cleanName,
        circle: cleanCircle,
        id: newStudentId.trim() || undefined,
        memorizedCount: Math.min(hadiths.length, Math.max(0, Number(newStudentMemorized) || 0)),
        averageAccuracy: Math.min(100, Math.max(0, Number(newStudentAccuracy) || 0)),
        status: newStudentStatus,
      });
      setNewStudentName('');
      setNewStudentCircle('');
      setNewStudentId('');
      setNewStudentMemorized(0);
      setNewStudentAccuracy(0);
      setNewStudentStatus('منتظم');
      setShowAddStudentForm(false);
    } catch (err) {
      onShowToast(
        'تعذر إضافة الطالب',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    } finally {
      setIsSavingStudent(false);
    }
  };

  const handleConfirmDeleteStudent = async (st: StudentRecord) => {
    try {
      setDeletingStudentId(st.id);
      await onDeleteStudent(st.id, st.name);
      setConfirmDeleteStudentId(null);
    } catch (err) {
      onShowToast(
        'تعذر حذف الطالب',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    } finally {
      setDeletingStudentId(null);
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certStudentName.trim() || !certNationalId.trim()) {
      onShowToast('حقول مطلوبة', 'يرجى إدخال اسم الطالب ورقم الهوية أو الرقم الأكاديمي.', 'info');
      return;
    }

    try {
      const issued = await onIssueCertificate({
        studentName: certStudentName.trim(),
        nationalId: certNationalId.trim(),
        trackTitle: `منظومة أحاديث العقيدة المعتمدة (${toArabicDigits(hadiths.length)} حديثاً مسنداً)`,
        completionDateHijri: '١٨ جمادى الأولى ١٤٤٨هـ',
        completionDateGregorian: '٢٨ نوفمبر ٢٠٢٦م',
        accuracy: certAccuracy,
        memorizedCount: hadiths.length,
        supervisorName: certSupervisor.trim() || currentSupervisor.fullName,
        issuer: 'مجموعة الرسوخ التعليمية ومركز تأصيل',
      });

      setCertStudentName('');
      setCertNationalId('');
      onShowToast(
        'تم إصدار الشهادة واعتمادها',
        `رقم الشهادة المرجعي: ${issued.id} — أصبحت متاحة في بوابة التحقق.`,
        'workspace_premium'
      );
    } catch (err) {
      onShowToast(
        'تعذر إصدار الشهادة',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    }
  };

  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const chosenReciter = batchReciterName.trim() || SUGGESTED_RECITERS[0];
    let matched = 0;
    for (const file of files) {
      const normalizedName = file.name.replace(/[٠-٩]/g, (d) =>
        String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      );
      const match = normalizedName.match(/\d+/);
      if (match) {
        const num = Number(match[0]);
        const target = sortedHadiths.find(
          (h) => (h.displayNumber ?? h.id) === num || h.id === num
        );
        if (target) {
          try {
            await onUploadReciterFile(target.id, chosenReciter, file, file.name);
            matched++;
          } catch {
            // Skip files whose target already reached 3-reciter cap
          }
        }
      }
    }

    e.target.value = '';
    if (matched > 0) {
      onShowToast(
        `تم رفع ${toArabicDigits(matched)} ملفاً بصوت ${chosenReciter}`,
        'تم ربط الملفات تلقائياً بالأحاديث المطابقة للأرقام في أسماء الملفات.',
        'library_music'
      );
    } else {
      onShowToast(
        'لم يتم رفع أي ملف مطابق',
        'للمطابقة التلقائية سمِّ الملف برقم الحديث (مثل: 1.mp3) وتأكد أن الحديث لم يتجاوز ٣ قراء.',
        'info'
      );
    }
  };

  const selectedAudioHadith =
    sortedHadiths.find((h) => h.id === selectedAudioHadithId) || sortedHadiths[0];

  const loadInlineHadith = (h: Hadith) => {
    setInlineTitle(h.title);
    setInlineNarrator(h.narrator);
    setInlineMatn(h.matn);
    setInlineSource(h.source);
  };

  const handleStartSupervisorRecording = async () => {
    if (!selectedAudioHadith) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onShowToast('غير مدعوم', 'المتصفح الحالي لا يدعم التسجيل المباشر من الميكروفون.', 'mic_off');
      return;
    }
    const targetHadithId = selectedAudioHadith.id;
    const chosenReciter = reciterNameDraft.trim() || 'تسجيل المشرف';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size > 0) {
          try {
            await onUploadReciterFile(
              targetHadithId,
              chosenReciter,
              blob,
              `تسجيل مباشر - الحديث ${toArabicDigits(
                selectedAudioHadith.displayNumber ?? targetHadithId
              )}.webm`
            );
          } catch (err) {
            onShowToast(
              'تعذر حفظ التسجيل',
              err instanceof Error ? err.message : 'حاول مرة أخرى.',
              'error'
            );
          }
        }
        setIsRecording(false);
        setRecordingSeconds(0);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
    } catch {
      onShowToast('تعذر الوصول للميكروفون', 'يرجى السماح بصلاحية الميكروفون في المتصفح.', 'mic_off');
    }
  };

  const handleStopSupervisorRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const filteredHadithsForAudio = sortedHadiths.filter((h) => {
    const q = audioSearch.trim();
    if (!q) return true;
    const numStr = String(h.displayNumber ?? h.id);
    return (
      h.title.includes(q) ||
      h.narrator.includes(q) ||
      h.matn.includes(q) ||
      getTakhrijPublisher(h.source).includes(q) ||
      h.source.includes(q) ||
      numStr === q ||
      String(h.id) === q
    );
  });

  const selectedCollection = selectedAudioHadith
    ? customAudios[selectedAudioHadith.id]
    : undefined;
  const selectedTracks = selectedCollection?.tracks || [];
  const selectedActiveTrack =
    selectedTracks.find((t) => t.reciterId === selectedCollection?.activeReciterId) ||
    selectedTracks[0];
  const isAtReciterCap = selectedTracks.length >= MAX_RECITERS_PER_HADITH;

  const uploadedAudioCount = Object.values(customAudios).filter(
    (c) => c.tracks && c.tracks.length > 0
  ).length;

  return (
    <div className="w-full max-w-7xl mx-auto px-margin py-space-xl space-y-space-xl">
      {/* Header Banner */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-md border border-outline-variant/20 flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-secondary mb-1">
            <span
              className={`px-2 py-0.5 rounded-md font-bold ${
                isSuperAdmin
                  ? 'bg-primary text-on-primary'
                  : 'bg-secondary-container text-on-secondary-fixed'
              }`}
            >
              {isSuperAdmin ? 'المشرف العام' : 'مشرف معتمد'}
            </span>
            <span>{currentSupervisor.fullName}</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr">@{currentSupervisor.username}</span>
          </div>
          <h1 className="font-headline-xl text-2xl sm:text-3xl font-bold text-primary">
            لوحة تحكم المعلم والمشرف الأكاديمي
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            إدارة الأبواب والأحاديث، تعدد القراء، الاختبارات المعتمدة، ومراجعة التسميع وإصدار الشهادات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/export/html"
            download="aqidah-hadith-portal.html"
            className="px-space-md py-space-xs rounded-lg text-sm font-semibold bg-primary hover:bg-primary-container text-on-primary transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base">html</span>
            <span>تحميل نسخة HTML</span>
          </a>
          <button
            type="button"
            onClick={() => onNavigate('system-verification')}
            className="px-space-md py-space-xs rounded-lg text-sm font-semibold bg-surface-container-low hover:bg-surface-container-high text-primary transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base">verified</span>
            <span>بوابة التحقق من الشهادات</span>
          </button>
        </div>
      </div>

      {/* KPI Strip (shown on operational tabs; Analytics tab has its own dedicated KPI suite) */}
      {activeTab !== 'analytics' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-space-md">
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20">
            <span className="text-xs font-semibold text-secondary block">تسميعات بانتظار المراجعة</span>
            <span className="font-headline-lg text-3xl font-bold text-primary block mt-1 tabular-nums">
              {toArabicDigits(pendingCount)}
            </span>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20">
            <span className="text-xs font-semibold text-secondary block">الأحاديث والأبواب</span>
            <span className="font-headline-lg text-3xl font-bold text-primary block mt-1 tabular-nums">
              {toArabicDigits(hadiths.length)} / {toArabicDigits(chapters.length)}
            </span>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20">
            <span className="text-xs font-semibold text-secondary block">الشهادات المعتمدة</span>
            <span className="font-headline-lg text-3xl font-bold text-primary block mt-1 tabular-nums">
              {toArabicDigits(certificates.length)}
            </span>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20">
            <span className="text-xs font-semibold text-secondary block">متوسط دقة الإتقان</span>
            <span className="font-headline-lg text-3xl font-bold text-primary block mt-1 tabular-nums">
              {toArabicDigits(avgAccuracy)}٪
            </span>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs — single-line smoothly scrollable with animated active indicator */}
      <div className="w-full overflow-x-auto no-scrollbar pb-1">
        <div className="inline-flex items-center gap-1.5 bg-surface-container-high p-1.5 rounded-xl border border-outline-variant/20 min-w-max">
          {(
            [
              { id: 'analytics' as AdminTab, icon: 'monitoring', label: 'لوحة الإحصائيات' },
              {
                id: 'reviews' as AdminTab,
                icon: 'rate_review',
                label: `مراجعة التسميع (${toArabicDigits(recitationQueue.length)})`,
              },
              {
                id: 'curriculum' as AdminTab,
                icon: 'edit_document',
                label: `الأبواب والأحاديث (${toArabicDigits(hadiths.length)})`,
              },
              {
                id: 'audio' as AdminTab,
                icon: 'record_voice_over',
                label: `القراء والصوتيات (${toArabicDigits(uploadedAudioCount)})`,
              },
              { id: 'exams' as AdminTab, icon: 'assignment', label: 'إدارة الاختبارات' },
              ...(isSuperAdmin
                ? [{ id: 'supervisors' as AdminTab, icon: 'manage_accounts', label: 'إدارة المشرفين' }]
                : []),
              {
                id: 'students' as AdminTab,
                icon: 'groups',
                label: `سجل الطلاب (${toArabicDigits(students.length)})`,
              },
              { id: 'issue' as AdminTab, icon: 'workspace_premium', label: 'إصدار شهادة إتقان' },
            ] as Array<{ id: AdminTab; icon: string; label: string }>
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 z-10 ${
                  isActive
                    ? 'text-on-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="admin-active-tab"
                    transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                    className="absolute inset-0 rounded-lg bg-primary shadow-sm -z-10"
                  />
                )}
                <span className="material-symbols-outlined text-base">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab: Analytics Overview Dashboard (Recharts) */}
      {activeTab === 'analytics' && (
        <SupervisorAnalyticsTab
          authToken={authToken}
          supervisorName={currentSupervisor.fullName}
          onJumpToTab={(tab) => setActiveTab(tab)}
          onShowToast={onShowToast}
        />
      )}

      {/* Tab: Curriculum (Chapters & Hadiths Management) */}
      {activeTab === 'curriculum' && (
        <CurriculumManagerTab
          chapters={chapters}
          hadiths={sortedHadiths}
          onCreateChapter={onCreateChapter}
          onUpdateChapter={onUpdateChapter}
          onReorderChapters={onReorderChapters}
          onDeleteChapter={onDeleteChapter}
          onCreateHadith={onCreateHadith}
          onUpdateHadith={onUpdateHadith}
          onReorderHadiths={onReorderHadiths}
          onDeleteHadith={onDeleteHadith}
          onShowToast={onShowToast}
        />
      )}

      {/* Tab: Exam Manager */}
      {activeTab === 'exams' && <ExamManagerTab authToken={authToken} onShowToast={onShowToast} />}

      {/* Tab: Super Admin Only — Supervisor Management */}
      {activeTab === 'supervisors' && isSuperAdmin && (
        <SupervisorManagementTab authToken={authToken} onShowToast={onShowToast} />
      )}

      {/* Tab: Audio & Multi-Reciter Management (up to 3 reciters per Hadith) */}
      {activeTab === 'audio' && selectedAudioHadith && (
        <div className="space-y-space-lg">
          {/* Batch Upload & Search Header */}
          <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col xl:flex-row xl:items-center justify-between gap-space-md">
            <div>
              <h2 className="font-headline-sm text-lg font-bold text-primary">
                إدارة أصوات القراء (١ إلى ٣ قراء لكل حديث)
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                يمكن إضافة حتى ٣ قراء مختلفين لكل حديث، ليتمكن الطالب من الاستماع والتبديل بينهم بسهولة.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-surface-container-low rounded-xl px-2.5 py-1.5 border border-outline-variant/30">
                <span className="text-xs font-bold text-secondary">قارئ الرفع الجماعي:</span>
                <input
                  type="text"
                  value={batchReciterName}
                  onChange={(e) => setBatchReciterName(e.target.value)}
                  placeholder="اسم القارئ..."
                  className="bg-transparent text-xs font-semibold text-primary w-36 focus:outline-none"
                />
              </div>
              <input
                ref={batchFileInputRef}
                type="file"
                multiple
                accept="audio/*"
                onChange={handleBatchUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => batchFileInputRef.current?.click()}
                className="bg-primary hover:bg-primary-container text-on-primary px-space-md py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg">upload_file</span>
                <span>رفع عدة ملفات دفعة واحدة</span>
              </button>
              <input
                type="search"
                value={audioSearch}
                onChange={(e) => setAudioSearch(e.target.value)}
                placeholder="بحث برقم الحديث أو الراوي أو المتن..."
                className="bg-surface-container-low rounded-xl px-3 py-2 text-sm w-60 focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          {/* Two-Column Supervisor Reciter Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
            {/* Hadiths List */}
            <div className="lg:col-span-5 bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-outline-variant/20 space-y-2 max-h-[680px] overflow-y-auto custom-scrollbar">
              <div className="flex items-center justify-between px-1 pb-2 border-b border-outline-variant/20 text-xs font-bold text-secondary">
                <span>قائمة الأحاديث ({toArabicDigits(filteredHadithsForAudio.length)})</span>
                <span>القراء المسندون</span>
              </div>

              {filteredHadithsForAudio.map((h) => {
                const col = customAudios[h.id];
                const activeTrack =
                  col?.tracks.find((t) => t.reciterId === col.activeReciterId) || col?.tracks[0];
                const isSelected = h.id === selectedAudioHadith.id;
                const tracksCount = col?.tracks.length || 0;

                return (
                  <div
                    key={h.id}
                    className={`rounded-xl p-3 border transition-all ${
                      isSelected
                        ? 'bg-primary text-on-primary border-primary shadow-md'
                        : 'bg-surface-container-low/60 hover:bg-surface-container-low border-outline-variant/20'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAudioHadithId(h.id);
                        setUrlDraft('');
                        setIsEditingInlineInAudio(false);
                      }}
                      className="w-full text-right cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              isSelected
                                ? 'bg-secondary-container text-on-secondary-fixed'
                                : 'bg-primary text-on-primary'
                            }`}
                          >
                            {toArabicDigits(h.displayNumber ?? h.id)}
                          </span>
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-bold truncate ${
                                isSelected ? 'text-on-primary' : 'text-primary'
                              }`}
                            >
                              {h.title}
                            </div>
                            <div
                              className={`text-xs truncate mt-0.5 ${
                                isSelected ? 'text-primary-fixed' : 'text-on-surface-variant'
                              }`}
                            >
                              الراوي: {h.narrator}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-left">
                          <span
                            className={`text-[11px] font-bold block ${
                              isSelected
                                ? 'text-secondary-container'
                                : activeTrack
                                ? 'text-primary'
                                : 'text-on-surface-variant'
                            }`}
                          >
                            {activeTrack ? activeTrack.reciterName : 'بدون صوت'}
                          </span>
                          <span
                            className={`text-[10px] ${
                              isSelected ? 'text-on-primary/80' : 'text-secondary'
                            }`}
                          >
                            {toArabicDigits(tracksCount)} / ٣ قراء
                          </span>
                        </div>
                      </div>
                    </button>

                    {col && col.tracks.length > 1 && (
                      <div
                        className={`mt-2 pt-2 border-t flex items-center justify-between gap-2 ${
                          isSelected ? 'border-on-primary/20' : 'border-outline-variant/20'
                        }`}
                      >
                        <span
                          className={`text-[11px] font-semibold ${
                            isSelected ? 'text-primary-fixed' : 'text-secondary'
                          }`}
                        >
                          القارئ الافتراضي:
                        </span>
                        <select
                          value={col.activeReciterId}
                          onChange={(e) => onSetActiveReciter(h.id, e.target.value)}
                          className="bg-surface-container-lowest text-primary text-xs font-semibold rounded-lg px-2 py-1 border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                        >
                          {col.tracks.map((tr) => (
                            <option key={tr.reciterId} value={tr.reciterId}>
                              {tr.reciterName}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Selected Hadith Reciters Workspace */}
            <div className="lg:col-span-7 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-space-sm border-b border-outline-variant/20">
                <div>
                  <span className="text-xs font-bold text-secondary block">
                    الحديث رقم {toArabicDigits(selectedAudioHadith.displayNumber ?? selectedAudioHadith.id)} من{' '}
                    {toArabicDigits(hadiths.length)}
                  </span>
                  <h3 className="font-headline-sm text-lg font-bold text-primary">
                    {selectedAudioHadith.title}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isEditingInlineInAudio) {
                        loadInlineHadith(selectedAudioHadith);
                      }
                      setIsEditingInlineInAudio((prev) => !prev);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                      isEditingInlineInAudio
                        ? 'bg-secondary text-on-secondary'
                        : 'bg-surface-container-low hover:bg-secondary-container text-primary border border-outline-variant/30'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">edit</span>
                    <span>{isEditingInlineInAudio ? 'إغلاق التعديل' : 'تعديل سريع للنص'}</span>
                  </button>
                  <span className="text-xs font-bold text-primary bg-surface-container-low px-3 py-1.5 rounded-lg border border-outline-variant/20 tabular-nums">
                    القراء: {toArabicDigits(selectedTracks.length)} / ٣
                  </span>
                </div>
              </div>

              {isEditingInlineInAudio ? (
                <div className="space-y-3 bg-background rounded-xl p-space-md border-2 border-secondary/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-secondary mb-1">الراوي</label>
                      <input
                        type="text"
                        value={inlineNarrator}
                        onChange={(e) => setInlineNarrator(e.target.value)}
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-secondary mb-1">عنوان الحديث</label>
                      <input
                        type="text"
                        value={inlineTitle}
                        onChange={(e) => setInlineTitle(e.target.value)}
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm font-semibold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-secondary mb-1">نص الحديث</label>
                    <textarea
                      rows={4}
                      value={inlineMatn}
                      onChange={(e) => setInlineMatn(e.target.value)}
                      className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-3 text-base font-hadith-matn leading-relaxed"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={inlineSource}
                      onChange={(e) => setInlineSource(e.target.value)}
                      className="flex-1 min-w-[180px] bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      placeholder="المصنف / التخريج"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateHadith(selectedAudioHadith.id, {
                          title: inlineTitle.trim(),
                          narrator: inlineNarrator.trim(),
                          matn: inlineMatn.trim(),
                          source: inlineSource.trim(),
                        });
                        setIsEditingInlineInAudio(false);
                      }}
                      className="px-4 py-2 rounded-lg text-xs font-bold bg-primary hover:bg-primary-container text-on-primary cursor-pointer"
                    >
                      حفظ التعديلات
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 bg-background rounded-xl p-space-md border border-outline-variant/30">
                  <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/20">
                    <span className="text-xs font-bold text-secondary block mb-0.5">الراوي</span>
                    <span className="text-sm font-bold text-primary">{selectedAudioHadith.narrator}</span>
                  </div>
                  <div className="bg-surface-container-lowest p-4 rounded-lg border border-outline-variant/20">
                    <span className="text-xs font-bold text-secondary block mb-1.5">نص الحديث</span>
                    <p className="font-hadith-matn text-lg leading-loose text-primary font-semibold">
                      {selectedAudioHadith.matn}{' '}
                      <span className="text-secondary font-bold whitespace-nowrap">
                        {getEndTakhrijPhrase(selectedAudioHadith.source)}.
                      </span>
                    </p>
                  </div>
                  <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-secondary">أخرجه: </span>
                      <span className="font-bold text-primary">
                        {getTakhrijPublisher(selectedAudioHadith.source)}
                      </span>
                    </div>
                    <span className="text-on-surface-variant">
                      {selectedAudioHadith.source} · {selectedAudioHadith.grade}
                    </span>
                  </div>
                </div>
              )}

              {/* Assigned Reciters (1..3) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-primary flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-lg text-secondary">
                      record_voice_over
                    </span>
                    <span>القراء المسندون للحديث</span>
                  </h4>
                  <span className="text-xs font-semibold text-secondary tabular-nums">
                    {toArabicDigits(selectedTracks.length)} من أصل ٣ قراء
                  </span>
                </div>

                {selectedTracks.length > 0 ? (
                  <div className="space-y-2">
                    {selectedTracks.map((track) => {
                      const isActive = track.reciterId === selectedActiveTrack?.reciterId;
                      return (
                        <div
                          key={track.reciterId}
                          className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isActive
                              ? 'bg-primary/5 border-primary'
                              : 'bg-surface-container-low/70 border-outline-variant/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-primary">{track.reciterName}</span>
                              {isActive && (
                                <span className="text-[11px] font-bold bg-primary text-on-primary px-2 py-0.5 rounded-md">
                                  الافتراضي
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-on-surface-variant truncate mt-0.5">
                              {track.fileName}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <audio controls src={track.src} className="h-8 max-w-[200px]" />
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSetActiveReciter(selectedAudioHadith.id, track.reciterId)
                                }
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary hover:bg-primary-container text-on-primary cursor-pointer"
                              >
                                تعيين كافتراضي
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteReciterTrack(selectedAudioHadith.id, track.reciterId)
                              }
                              title="حذف صوت القارئ"
                              className="p-1.5 rounded-lg text-error hover:bg-error-container cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-base">delete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-surface-container-low rounded-xl p-4 text-xs text-on-surface-variant text-center border border-dashed border-outline-variant/40">
                    لا توجد أصوات قراء مضافة لهذا الحديث بعد. أضف القارئ الأول من النموذج أدناه.
                  </div>
                )}
              </div>

              {/* Add Reciter Form (Enforces max 3 reciters per Hadith) */}
              <div className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/30 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-primary">
                    إضافة صوت قارئ ({toArabicDigits(selectedTracks.length)} / ٣)
                  </h4>
                  {isAtReciterCap && (
                    <span className="text-xs font-bold text-error">
                      تم بلوغ الحد الأقصى (٣ قراء) — احذف أحد القراء لإضافة بديل
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-secondary mb-1.5">
                    اختر اسم القارئ أو اكتب اسماً جديداً:
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {SUGGESTED_RECITERS.map((name) => (
                      <button
                        key={name}
                        type="button"
                        disabled={isAtReciterCap}
                        onClick={() => setReciterNameDraft(name)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                          reciterNameDraft === name
                            ? 'bg-primary text-on-primary'
                            : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary border border-outline-variant/30'
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    disabled={isAtReciterCap}
                    value={reciterNameDraft}
                    onChange={(e) => setReciterNameDraft(e.target.value)}
                    placeholder="اكتب اسم القارئ..."
                    className="w-full bg-surface-container-lowest border border-outline-variant/30 rounded-lg px-3 py-2 text-sm disabled:opacity-50"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={singleFileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        try {
                          await onUploadReciterFile(
                            selectedAudioHadith.id,
                            reciterNameDraft.trim() || 'قارئ مخصص',
                            file,
                            file.name
                          );
                        } catch (err) {
                          onShowToast(
                            'تعذر رفع الملف',
                            err instanceof Error ? err.message : 'حاول مرة أخرى.',
                            'error'
                          );
                        }
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isAtReciterCap}
                    onClick={() => singleFileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-primary hover:bg-primary-container disabled:opacity-40 text-on-primary flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-base">upload_file</span>
                    <span>رفع ملف صوتي لهذا القارئ</span>
                  </button>

                  {!isRecording ? (
                    <button
                      type="button"
                      disabled={isAtReciterCap}
                      onClick={handleStartSupervisorRecording}
                      className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-secondary text-on-secondary disabled:opacity-40 hover:opacity-90 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">mic</span>
                      <span>تسجيل مباشر بصوت القارئ</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopSupervisorRecording}
                      className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-error text-on-error flex items-center gap-1.5 cursor-pointer animate-pulse"
                    >
                      <span className="material-symbols-outlined text-base">stop_circle</span>
                      <span>إيقاف وحفظ ({formatSeconds(recordingSeconds)})</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <input
                    type="url"
                    disabled={isAtReciterCap}
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="أو ألصق رابطاً مباشراً (HTTPS) لملف MP3 / M4A لهذا القارئ..."
                    className="flex-1 bg-surface-container-lowest border border-outline-variant/30 rounded-lg px-3 py-2 text-xs disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={isAtReciterCap || !urlDraft.trim()}
                    onClick={async () => {
                      try {
                        await onSaveReciterUrl(
                          selectedAudioHadith.id,
                          reciterNameDraft.trim() || 'قارئ مخصص',
                          urlDraft.trim()
                        );
                        setUrlDraft('');
                      } catch (err) {
                        onShowToast(
                          'تعذر ربط الصوت',
                          err instanceof Error ? err.message : 'تحقق من الرابط.',
                          'error'
                        );
                      }
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-secondary-container text-on-secondary-fixed disabled:opacity-40 cursor-pointer"
                  >
                    ربط الصوت واعتماده
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Recitation Queue */}
      {activeTab === 'reviews' && (
        <div className="space-y-space-md">
          {recitationQueue.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-space-xl border border-outline-variant/20 text-center space-y-2">
              <span className="material-symbols-outlined text-4xl text-secondary">
                fact_check
              </span>
              <h3 className="font-headline-sm text-lg font-bold text-primary">
                لا توجد تسميعات بانتظار المراجعة حالياً
              </h3>
              <p className="text-sm text-on-surface-variant max-w-md mx-auto">
                عند إرسال أي طالب لتسميعه من بوابة الطالب، سيظهر هنا فوراً للمراجعة والاعتماد.
              </p>
            </div>
          ) : (
            recitationQueue.map((item) => {
              const noteVal = noteDrafts[item.id] ?? item.supervisorNote ?? '';
              return (
                <div
                  key={item.id}
                  className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
                        <span className="font-bold text-primary">{item.studentName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{item.studentId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.submittedAt}</span>
                      </div>
                      <h3 className="font-headline-sm text-base font-bold text-primary mt-1">
                        الحديث {toArabicDigits(item.hadithId)}: {item.hadithTitle}
                      </h3>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-bold">
                      <span className="text-secondary tabular-nums">
                        الدقة الآلية: {toArabicDigits(item.accuracy)}٪
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-md ${
                          item.status === 'approved'
                            ? 'bg-primary-fixed/50 text-primary'
                            : item.status === 'needs_revision'
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-secondary-container text-on-secondary-fixed'
                        }`}
                      >
                        {item.status === 'approved'
                          ? 'معتمد ومجاز'
                          : item.status === 'needs_revision'
                          ? 'مطلوب إعادة التسميع'
                          : 'بانتظار الاعتماد'}
                      </span>
                    </div>
                  </div>

                  <div className="bg-surface-container-low p-space-md rounded-xl text-sm text-on-surface leading-relaxed font-hadith-matn">
                    « {item.transcript} »
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={noteVal}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="أضف ملاحظة علمية للطالب (اختياري)..."
                      className="flex-1 bg-surface-container-low border border-outline-variant/30 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onReviewSubmission(item.id, 'approved', noteVal)}
                        className="px-space-md py-2 rounded-lg text-xs sm:text-sm font-semibold bg-primary hover:bg-primary-container text-on-primary cursor-pointer transition-colors whitespace-nowrap"
                      >
                        اعتماد وإجازة
                      </button>
                      <button
                        type="button"
                        onClick={() => onReviewSubmission(item.id, 'needs_revision', noteVal)}
                        className="px-space-md py-2 rounded-lg text-xs sm:text-sm font-semibold bg-surface-container-high hover:bg-error-container text-on-surface hover:text-on-error-container cursor-pointer transition-colors whitespace-nowrap"
                      >
                        طلب إعادة
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab: Student Roster (Add & Delete Students) */}
      {activeTab === 'students' && (
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-headline-sm text-lg font-bold text-primary">
                سجل متابعة طلاب المنظومة
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                إضافة طلاب جدد، متابعة التقدم في الحفظ، أو حذف السجلات من المنظومة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="بحث باسم الطالب أو الحلقة..."
                className="bg-surface-container-low border border-outline-variant/30 rounded-xl px-3 py-2 text-sm w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => setShowAddStudentForm((prev) => !prev)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  showAddStudentForm
                    ? 'bg-surface-container-high text-primary hover:bg-surface-container'
                    : 'bg-primary hover:bg-primary-container text-on-primary shadow-sm'
                }`}
              >
                <span className="material-symbols-outlined text-base">
                  {showAddStudentForm ? 'close' : 'person_add'}
                </span>
                <span>{showAddStudentForm ? 'إغلاق النموذج' : 'إضافة طالب جديد'}</span>
              </button>
            </div>
          </div>

          {/* Collapsible Add Student Form */}
          <AnimatePresence initial={false}>
            {showAddStudentForm && (
              <motion.form
                key="add-student-form"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleAddStudentSubmit}
                className="overflow-hidden"
              >
                <div className="bg-surface-container-low rounded-xl p-space-md sm:p-space-lg border border-outline-variant/30 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant/20">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-lg">
                        person_add
                      </span>
                      <h3 className="text-sm font-bold text-primary">بيانات الطالب الجديد</h3>
                    </div>
                    <span className="text-[11px] text-on-surface-variant">
                      الحقول المميزة بـ * إلزامية
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-primary mb-1">
                        الاسم الكامل للطالب *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={newStudentName}
                        onChange={(e) => setNewStudentName(e.target.value)}
                        placeholder="أدخل الاسم الثلاثي أو الرباعي"
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-primary mb-1">
                        الحلقة / المجموعة *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        list="existing-circles-list"
                        value={newStudentCircle}
                        onChange={(e) => setNewStudentCircle(e.target.value)}
                        placeholder="مثال: حلقة العقيدة · المجموعة أ"
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <datalist id="existing-circles-list">
                        {existingCircles.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-primary mb-1">
                        الرقم الأكاديمي (اختياري)
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={newStudentId}
                        onChange={(e) => setNewStudentId(e.target.value)}
                        placeholder="يُنشأ تلقائياً إن تُرك فارغاً"
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-primary mb-1">
                        الأحاديث المحفوظة (من {toArabicDigits(hadiths.length)})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={hadiths.length}
                        value={newStudentMemorized}
                        onChange={(e) => setNewStudentMemorized(Number(e.target.value))}
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-primary mb-1">
                        متوسط الدقة (٪)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={newStudentAccuracy}
                        onChange={(e) => setNewStudentAccuracy(Number(e.target.value))}
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-primary mb-1">
                        الحالة الأكاديمية
                      </label>
                      <select
                        value={newStudentStatus}
                        onChange={(e) =>
                          setNewStudentStatus(e.target.value as 'متميز' | 'منتظم' | 'متابع')
                        }
                        className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm font-semibold text-primary focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                      >
                        <option value="منتظم">منتظم</option>
                        <option value="متميز">متميز</option>
                        <option value="متابع">متابع</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddStudentForm(false)}
                      className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-surface-container-high hover:bg-surface-container text-on-surface cursor-pointer transition-colors"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingStudent}
                      className="px-5 py-2 rounded-lg text-xs sm:text-sm font-bold bg-primary hover:bg-primary-container text-on-primary cursor-pointer transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-base">
                        {isSavingStudent ? 'hourglass_top' : 'check'}
                      </span>
                      <span>{isSavingStudent ? 'جاري الحفظ...' : 'حفظ وإضافة الطالب'}</span>
                    </button>
                  </div>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {students.length === 0 ? (
            <div className="bg-surface-container-low/60 rounded-xl p-space-xl border border-dashed border-outline-variant/40 text-center space-y-3">
              <span className="material-symbols-outlined text-4xl text-secondary">group_add</span>
              <div className="space-y-1">
                <h3 className="font-headline-sm text-base font-bold text-primary">
                  لا يوجد طلاب مسجلون حالياً
                </h3>
                <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto">
                  ابدأ بإضافة الطلاب يدوياً من زر «إضافة طالب جديد»، أو سيُضافون تلقائياً عند
                  دخولهم للاختبارات المعتمدة.
                </p>
              </div>
              {!showAddStudentForm && (
                <button
                  type="button"
                  onClick={() => setShowAddStudentForm(true)}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-primary hover:bg-primary-container text-on-primary cursor-pointer transition-colors inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">person_add</span>
                  <span>إضافة أول طالب</span>
                </button>
              )}
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="bg-surface-container-low/60 rounded-xl p-space-lg border border-outline-variant/25 text-center text-sm text-on-surface-variant">
              لا توجد نتائج مطابقة لعبارة البحث «{studentSearch}».
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-xs text-secondary">
                    <th className="py-3 px-3 font-bold">الطالب</th>
                    <th className="py-3 px-3 font-bold">الحلقة / المسار</th>
                    <th className="py-3 px-3 font-bold">المحفوظ</th>
                    <th className="py-3 px-3 font-bold">متوسط الدقة</th>
                    <th className="py-3 px-3 font-bold">الحالة</th>
                    <th className="py-3 px-3 font-bold">الشهادة</th>
                    <th className="py-3 px-3 font-bold text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/20 text-sm">
                  {filteredStudents.map((st) => {
                    const isConfirming = confirmDeleteStudentId === st.id;
                    const isDeleting = deletingStudentId === st.id;
                    return (
                      <tr key={st.id} className="hover:bg-surface-container-low/50">
                        <td className="py-3 px-3">
                          <div className="font-bold text-primary">{st.name}</div>
                          <div className="text-xs text-on-surface-variant tabular-nums">{st.id}</div>
                        </td>
                        <td className="py-3 px-3 text-on-surface-variant">{st.circle}</td>
                        <td className="py-3 px-3 font-bold text-primary tabular-nums">
                          {toArabicDigits(st.memorizedCount)} / {toArabicDigits(hadiths.length)}
                        </td>
                        <td className="py-3 px-3 font-semibold text-secondary tabular-nums">
                          {toArabicDigits(st.averageAccuracy)}٪
                        </td>
                        <td className="py-3 px-3 font-semibold text-primary">{st.status}</td>
                        <td className="py-3 px-3">
                          {st.certificateId ? (
                            <button
                              type="button"
                              onClick={() => onNavigate('system-verification')}
                              className="text-xs font-bold text-primary underline hover:text-secondary cursor-pointer tabular-nums"
                            >
                              {st.certificateId}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setCertStudentName(st.name);
                                setCertNationalId(st.id);
                                setCertAccuracy(Math.max(70, st.averageAccuracy || 95));
                                setActiveTab('issue');
                              }}
                              className="text-xs font-semibold text-secondary hover:underline cursor-pointer whitespace-nowrap"
                            >
                              إصدار شهادة
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-3 text-left">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleConfirmDeleteStudent(st)}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-error text-on-error hover:opacity-90 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                {isDeleting ? 'جاري الحذف...' : 'تأكيد الحذف'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteStudentId(null)}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container-high text-on-surface hover:bg-surface-container cursor-pointer whitespace-nowrap"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStudentId(st.id)}
                              title={`حذف الطالب ${st.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-error hover:bg-error-container/70 cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <span className="material-symbols-outlined text-base">delete</span>
                              <span>حذف</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab: Issue Certificate */}
      {activeTab === 'issue' && (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-sm border border-outline-variant/20 max-w-2xl">
          <h2 className="font-headline-lg text-xl font-bold text-primary mb-2">
            إصدار شهادة إتقان معتمدة
          </h2>
          <p className="text-sm text-on-surface-variant mb-space-lg">
            سيتم تسجيل الشهادة فوراً في السجل الموحد وتفعيل رمز التحقق الخاص بها في بوابة التحقق.
          </p>

          <form onSubmit={handleIssueSubmit} className="space-y-space-md">
            <div>
              <label className="block text-sm font-semibold text-on-surface mb-1">
                الاسم الكامل للطالب
              </label>
              <input
                type="text"
                required
                value={certStudentName}
                onChange={(e) => setCertStudentName(e.target.value)}
                placeholder="أدخل الاسم الكامل للطالب"
                className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
              <div>
                <label className="block text-sm font-semibold text-on-surface mb-1">
                  رقم الهوية أو الرقم الأكاديمي
                </label>
                <input
                  type="text"
                  required
                  value={certNationalId}
                  onChange={(e) => setCertNationalId(e.target.value)}
                  placeholder="مثال: 1092837465"
                  className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-on-surface mb-1">
                  تقدير ونسبة الإتقان (٪)
                </label>
                <input
                  type="number"
                  min={70}
                  max={100}
                  value={certAccuracy}
                  onChange={(e) => setCertAccuracy(Number(e.target.value))}
                  className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-on-surface mb-1">
                المشرف المجيز
              </label>
              <input
                type="text"
                value={certSupervisor}
                onChange={(e) => setCertSupervisor(e.target.value)}
                className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <button
              type="submit"
              className="bg-primary hover:bg-primary-container text-on-primary font-semibold px-space-xl py-space-md rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-xl">verified</span>
              <span>اعتماد وإصدار الشهادة الآن</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
