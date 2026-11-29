import { useState, useEffect, useCallback } from 'react';
import type {
  Certificate,
  Chapter,
  Hadith,
  HadithAudioCollection,
  HadithProgress,
  RecitationSubmission,
  StudentRecord,
  SupervisorUser,
  ToastState,
  ViewRoute,
} from './types';
import {
  CHAPTERS as DEFAULT_CHAPTERS,
  HADITHS as DEFAULT_HADITHS,
} from './data/hadiths';
import {
  createChapterApi,
  createHadithApi,
  createStudentApi,
  deleteChapterApi,
  deleteHadithApi,
  deleteReciterTrackApi,
  deleteStudentApi,
  fetchCertificatesApi,
  fetchCurriculumApi,
  fetchRecitationsApi,
  fetchStudentsApi,
  issueCertificateApi,
  loginSupervisorApi,
  reorderChaptersApi,
  reorderHadithsApi,
  reviewRecitationApi,
  saveReciterUrlApi,
  setActiveReciterApi,
  submitRecitationApi,
  updateChapterApi,
  updateHadithApi,
  uploadReciterFileApi,
} from './utils/api';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { Toast } from './components/Toast';
import { PortalView } from './components/PortalView';
import { StudentPreviewModal } from './components/StudentPreviewModal';
import { CurriculumView } from './components/CurriculumView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { PartnersView } from './components/PartnersView';
import { VerificationView } from './components/VerificationView';

const STORAGE_KEYS = {
  PROGRESS: 'aqidah_hadith_progress_v1',
  THEME_MODE: 'aqidah_theme_mode_v1',
};

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [currentRoute, setCurrentRoute] = useState<ViewRoute>('portal-role-selection');
  const [studentInitialSection, setStudentInitialSection] = useState<
    'curriculum' | 'training' | 'exams'
  >('curriculum');
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.THEME_MODE) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Supervisor session stored strictly in React memory (never persisted in localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentSupervisor, setCurrentSupervisor] = useState<SupervisorUser | null>(null);

  const [progressMap, setProgressMap] = useState<Record<number, HadithProgress>>(() =>
    loadStored(STORAGE_KEYS.PROGRESS, {})
  );

  // Live backend state
  const [chapters, setChapters] = useState<Chapter[]>(DEFAULT_CHAPTERS);
  const [hadiths, setHadiths] = useState<Hadith[]>(DEFAULT_HADITHS);
  const [customAudios, setCustomAudios] = useState<Record<number, HadithAudioCollection>>({});
  const [recitationQueue, setRecitationQueue] = useState<RecitationSubmission[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);

  const [toast, setToast] = useState<ToastState>({
    visible: false,
    title: '',
    description: '',
    icon: 'check_circle',
  });

  const showToast = useCallback((title: string, description: string, icon = 'check_circle') => {
    setToast({ visible: true, title, description, icon });
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', themeMode === 'dark');
    try {
      localStorage.setItem(STORAGE_KEYS.THEME_MODE, themeMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [themeMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(progressMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [progressMap]);

  // Initial fetch of live curriculum & certificates from SQLite backend
  const refreshCurriculum = useCallback(async () => {
    const snap = await fetchCurriculumApi();
    setChapters(snap.chapters);
    setHadiths(snap.hadiths);
    setCustomAudios(snap.audios);
  }, []);

  useEffect(() => {
    refreshCurriculum().catch(() => {
      // Initial fallback renders static defaults until backend responds
    });
    fetchCertificatesApi()
      .then((res) => setCertificates(res.certificates))
      .catch(() => {
        // Ignore transient network error on mount
      });
  }, [refreshCurriculum]);

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      showToast(
        next === 'dark' ? 'تم تفعيل الوضع الليلي' : 'تم تفعيل الوضع النهاري',
        next === 'dark'
          ? 'تم ضبط الألوان لقراءة مريحة في الإضاءة المنخفضة.'
          : 'تمت العودة إلى السمة المضيئة الافتراضية.',
        next === 'dark' ? 'dark_mode' : 'light_mode'
      );
      return next;
    });
  }, [showToast]);

  useEffect(() => {
    if (!toast.visible) return;
    const timer = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 4000);
    return () => clearTimeout(timer);
  }, [toast.visible]);

  const isAdminLoggedIn = Boolean(authToken && currentSupervisor);

  const handleAdminLogin = useCallback(async (username: string, password: string) => {
    const res = await loginSupervisorApi(username, password);
    setAuthToken(res.token);
    setCurrentSupervisor(res.user);

    const [recRes, stRes, certRes] = await Promise.all([
      fetchRecitationsApi(res.token),
      fetchStudentsApi(res.token),
      fetchCertificatesApi(),
    ]);
    setRecitationQueue(recRes.submissions);
    setStudents(stRes.students);
    setCertificates(certRes.certificates);
  }, []);

  const handleLogoutAdmin = useCallback(() => {
    setAuthToken(null);
    setCurrentSupervisor(null);
    if (currentRoute === 'admin-dashboard') {
      setCurrentRoute('portal-role-selection');
    }
    showToast('تم تسجيل الخروج', 'تم إنهاء جلسة المشرف الأكاديمي بأمان.', 'logout');
  }, [currentRoute, showToast]);

  const handleNavigate = (route: ViewRoute) => {
    if (route === 'admin-dashboard' && !isAdminLoggedIn) {
      setCurrentRoute('portal-role-selection');
      showToast('يلزم تسجيل الدخول', 'يرجى تسجيل الدخول عبر بوابة المعلمين والمشرفين أولاً.', 'lock');
      return;
    }
    if (route === 'curriculum-overview') {
      setStudentInitialSection('curriculum');
    }
    setCurrentRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateStudentSection = (section: 'curriculum' | 'training' | 'exams') => {
    setStudentInitialSection(section);
    setCurrentRoute('curriculum-overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // --- Student Memorization Progress (Local) ---
  const handleToggleMemorized = useCallback(
    (hadithId: number) => {
      setProgressMap((prev) => {
        const existing = prev[hadithId];
        const nextMemorized = !existing?.memorized;
        const updated: HadithProgress = {
          hadithId,
          memorized: nextMemorized,
          recitationScore: existing?.recitationScore ?? null,
          quizCompleted: existing?.quizCompleted ?? false,
          lastPracticedAt: new Date().toISOString(),
        };
        if (nextMemorized) {
          showToast('تم تسجيل الحفظ', 'تمت إضافة الحديث إلى سجل الأحاديث المحفوظة.', 'verified');
        }
        return { ...prev, [hadithId]: updated };
      });
    },
    [showToast]
  );

  const handleSaveRecitationScore = useCallback((hadithId: number, score: number) => {
    setProgressMap((prev) => {
      const existing = prev[hadithId];
      return {
        ...prev,
        [hadithId]: {
          hadithId,
          memorized: existing?.memorized || score >= 85,
          recitationScore: score,
          quizCompleted: existing?.quizCompleted ?? false,
          lastPracticedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const handleSubmitToSupervisor = useCallback(
    async (submission: Omit<RecitationSubmission, 'id' | 'submittedAt' | 'status'>) => {
      try {
        const res = await submitRecitationApi(submission);
        setRecitationQueue((prev) => [res.submission, ...prev]);
        showToast(
          'تم الإرسال للجنة العلمية',
          'وصل تسجيل التسميع إلى قائمة مراجعة المعلم بنجاح.',
          'send'
        );
      } catch (err) {
        showToast(
          'تعذر إرسال التسميع',
          err instanceof Error ? err.message : 'حاول مرة أخرى.',
          'error'
        );
      }
    },
    [showToast]
  );

  // --- Supervisor Mutations (Server-Verified via authToken) ---
  const handleReviewSubmission = useCallback(
    async (id: string, status: 'approved' | 'needs_revision', note: string) => {
      if (!authToken) return;
      const res = await reviewRecitationApi(authToken, id, status, note);
      setRecitationQueue(res.submissions);
      showToast(
        status === 'approved' ? 'تم اعتماد التسميع' : 'تم إرسال ملاحظة الإعادة',
        status === 'approved'
          ? 'تم تسجيل الإجازة للحديث في سجل الطالب.'
          : 'سيظهر تنبيه الإعادة في حساب الطالب.',
        status === 'approved' ? 'check_circle' : 'edit_note'
      );
    },
    [authToken, showToast]
  );

  const handleIssueCertificate = useCallback(
    async (certInput: Omit<Certificate, 'id' | 'status'>): Promise<Certificate> => {
      if (!authToken) {
        throw new Error('يلزم تسجيل الدخول كمشرف أولاً.');
      }
      const res = await issueCertificateApi(authToken, certInput);
      setCertificates(res.certificates);
      const stRes = await fetchStudentsApi(authToken);
      setStudents(stRes.students);
      return res.certificate;
    },
    [authToken]
  );

  const handleCreateStudent = useCallback(
    async (payload: {
      name: string;
      circle: string;
      id?: string;
      memorizedCount?: number;
      averageAccuracy?: number;
      status?: 'متميز' | 'منتظم' | 'متابع';
    }) => {
      if (!authToken) {
        throw new Error('يلزم تسجيل الدخول كمشرف أولاً.');
      }
      const res = await createStudentApi(authToken, payload);
      setStudents(res.students);
      showToast(
        'تمت إضافة الطالب بنجاح',
        `تم تسجيل الطالب «${payload.name.trim()}» في سجل المنظومة.`,
        'person_add'
      );
    },
    [authToken, showToast]
  );

  const handleDeleteStudent = useCallback(
    async (id: string, studentName: string) => {
      if (!authToken) {
        throw new Error('يلزم تسجيل الدخول كمشرف أولاً.');
      }
      const res = await deleteStudentApi(authToken, id);
      setStudents(res.students);
      setRecitationQueue(res.submissions);
      setCertificates(res.certificates);
      showToast(
        'تم حذف الطالب',
        `تم حذف بيانات الطالب «${studentName}» من السجل بنجاح.`,
        'person_remove'
      );
    },
    [authToken, showToast]
  );

  const handleCreateChapter = useCallback(
    async (payload: { title: string; subtitle: string; description: string; icon?: string }) => {
      if (!authToken) return;
      const res = await createChapterApi(authToken, payload);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleUpdateChapter = useCallback(
    async (
      id: number,
      payload: { title: string; subtitle: string; description: string; icon?: string }
    ) => {
      if (!authToken) return;
      const res = await updateChapterApi(authToken, id, payload);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleReorderChapters = useCallback(
    async (orderedIds: number[]) => {
      if (!authToken) return;
      const res = await reorderChaptersApi(authToken, orderedIds);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleDeleteChapter = useCallback(
    async (id: number, moveToChapterId?: number) => {
      if (!authToken) return;
      const res = await deleteChapterApi(authToken, id, moveToChapterId);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleCreateHadith = useCallback(
    async (payload: Omit<Hadith, 'id' | 'durationSeconds'>) => {
      if (!authToken) return;
      const res = await createHadithApi(authToken, payload);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleUpdateHadith = useCallback(
    async (id: number, payload: Partial<Omit<Hadith, 'id'>>) => {
      if (!authToken) return;
      const res = await updateHadithApi(authToken, id, payload);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleReorderHadiths = useCallback(
    async (orderedIds: number[]) => {
      if (!authToken) return;
      const res = await reorderHadithsApi(authToken, orderedIds);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleDeleteHadith = useCallback(
    async (id: number) => {
      if (!authToken) return;
      const res = await deleteHadithApi(authToken, id);
      setChapters(res.curriculum.chapters);
      setHadiths(res.curriculum.hadiths);
      setCustomAudios(res.curriculum.audios);
    },
    [authToken]
  );

  const handleUploadReciterFile = useCallback(
    async (hadithId: number, reciterName: string, file: Blob, fileName: string) => {
      if (!authToken) return;
      const res = await uploadReciterFileApi(authToken, hadithId, reciterName, file, fileName);
      setCustomAudios((prev) => ({ ...prev, [hadithId]: res.collection }));
      showToast(
        'تم حفظ صوت القارئ',
        `تم تعيين صوت "${reciterName}" للحديث بنجاح.`,
        'record_voice_over'
      );
    },
    [authToken, showToast]
  );

  const handleSaveReciterUrl = useCallback(
    async (hadithId: number, reciterName: string, url: string, label?: string) => {
      if (!authToken) return;
      const res = await saveReciterUrlApi(authToken, hadithId, reciterName, url, label);
      setCustomAudios((prev) => ({ ...prev, [hadithId]: res.collection }));
      showToast('تم ربط صوت القارئ', `تم ربط رابط صوت "${reciterName}" بنجاح.`, 'link');
    },
    [authToken, showToast]
  );

  const handleSetActiveReciter = useCallback(
    async (hadithId: number, reciterId: string) => {
      if (!authToken) return;
      const res = await setActiveReciterApi(authToken, hadithId, reciterId);
      setCustomAudios((prev) => ({ ...prev, [hadithId]: res.collection }));
      const activeTrack = res.collection.tracks.find((t) => t.reciterId === reciterId);
      if (activeTrack) {
        showToast(
          'تم تعيين القارئ الافتراضي',
          `القارئ الافتراضي للحديث: ${activeTrack.reciterName}`,
          'record_voice_over'
        );
      }
    },
    [authToken, showToast]
  );

  const handleDeleteReciterTrack = useCallback(
    async (hadithId: number, reciterId: string) => {
      if (!authToken) return;
      const res = await deleteReciterTrackApi(authToken, hadithId, reciterId);
      setCustomAudios((prev) => {
        const next = { ...prev };
        if (res.collection) {
          next[hadithId] = res.collection;
        } else {
          delete next[hadithId];
        }
        return next;
      });
      showToast('تم حذف التسجيل الصوتي', 'تم تحديث قائمة القراء لهذا الحديث.', 'delete');
    },
    [authToken, showToast]
  );

  const memorizedIds = Object.values(progressMap)
    .filter((p) => p.memorized)
    .map((p) => p.hadithId);

  const firstHadithAudio =
    customAudios[1]?.tracks.find((t) => t.reciterId === customAudios[1]?.activeReciterId) ||
    customAudios[1]?.tracks[0];

  return (
    <div className="min-h-screen flex flex-col justify-between bg-background text-on-surface">
      <Header
        currentRoute={currentRoute}
        onNavigate={handleNavigate}
        isAdminLoggedIn={isAdminLoggedIn}
        currentSupervisor={currentSupervisor}
        onLogoutAdmin={handleLogoutAdmin}
        memorizedCount={memorizedIds.length}
        totalHadithsCount={hadiths.length}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
      />

      <main className="w-full pt-16 bg-background flex-1 flex flex-col justify-center">
        {currentRoute === 'portal-role-selection' && (
          <PortalView
            onNavigate={handleNavigate}
            onNavigateStudentSection={handleNavigateStudentSection}
            onOpenPreviewModal={() => setPreviewModalOpen(true)}
            onAdminLogin={handleAdminLogin}
            onShowToast={showToast}
            isAdminLoggedIn={isAdminLoggedIn}
            chaptersCount={chapters.length}
            hadithsCount={hadiths.length}
          />
        )}

        {currentRoute === 'curriculum-overview' && (
          <CurriculumView
            chapters={chapters}
            hadiths={hadiths}
            progressMap={progressMap}
            customAudios={customAudios}
            initialSection={studentInitialSection}
            onToggleMemorized={handleToggleMemorized}
            onSaveRecitationScore={handleSaveRecitationScore}
            onSubmitToSupervisor={handleSubmitToSupervisor}
            onShowToast={showToast}
            onNavigate={handleNavigate}
          />
        )}

        {currentRoute === 'institutional-partners' && (
          <PartnersView onNavigate={handleNavigate} onShowToast={showToast} />
        )}

        {currentRoute === 'system-verification' && (
          <VerificationView certificates={certificates} totalHadithsCount={hadiths.length} />
        )}

        {currentRoute === 'admin-dashboard' && authToken && currentSupervisor && (
          <AdminDashboardView
            authToken={authToken}
            currentSupervisor={currentSupervisor}
            chapters={chapters}
            hadiths={hadiths}
            recitationQueue={recitationQueue}
            students={students}
            certificates={certificates}
            customAudios={customAudios}
            onCreateChapter={handleCreateChapter}
            onUpdateChapter={handleUpdateChapter}
            onReorderChapters={handleReorderChapters}
            onDeleteChapter={handleDeleteChapter}
            onCreateHadith={handleCreateHadith}
            onUpdateHadith={handleUpdateHadith}
            onReorderHadiths={handleReorderHadiths}
            onDeleteHadith={handleDeleteHadith}
            onUploadReciterFile={handleUploadReciterFile}
            onSaveReciterUrl={handleSaveReciterUrl}
            onSetActiveReciter={handleSetActiveReciter}
            onDeleteReciterTrack={handleDeleteReciterTrack}
            onReviewSubmission={handleReviewSubmission}
            onCreateStudent={handleCreateStudent}
            onDeleteStudent={handleDeleteStudent}
            onIssueCertificate={handleIssueCertificate}
            onNavigate={handleNavigate}
            onShowToast={showToast}
          />
        )}
      </main>

      <Footer onNavigate={handleNavigate} />

      <StudentPreviewModal
        isOpen={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        onProceedToCurriculum={() => handleNavigate('curriculum-overview')}
        onShowToast={showToast}
        memorizedIds={memorizedIds}
        firstHadithAudio={firstHadithAudio}
        totalHadithsCount={hadiths.length}
      />

      <Toast
        toast={toast}
        onClose={() => setToast((prev) => ({ ...prev, visible: false }))}
      />
    </div>
  );
}
