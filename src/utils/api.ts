import type {
  Certificate,
  Chapter,
  Exam,
  ExamAttempt,
  ExamQuestion,
  Hadith,
  HadithAudioCollection,
  RecitationSubmission,
  StudentRecord,
  SupervisorAnalyticsOverview,
  SupervisorJoinRequest,
  SupervisorUser,
} from '../types';

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'حدث خطأ في الاتصال بالخادم.');
  }
  return data as T;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('تعذر قراءة الملف الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

// --- Auth & Supervisors ---
export function loginSupervisorApi(username: string, password: string) {
  return apiFetch<{ token: string; user: SupervisorUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function submitSupervisorJoinRequestApi(fullName: string, phone: string) {
  return apiFetch<{ request: SupervisorJoinRequest }>('/api/supervisor-requests', {
    method: 'POST',
    body: JSON.stringify({ fullName, phone }),
  });
}

export function fetchSupervisorsApi(token: string) {
  return apiFetch<{ supervisors: SupervisorUser[] }>('/api/supervisors', {}, token);
}

export function fetchSupervisorRequestsApi(token: string) {
  return apiFetch<{ requests: SupervisorJoinRequest[] }>('/api/supervisor-requests', {}, token);
}

export function approveSupervisorRequestApi(
  token: string,
  requestId: string,
  payload: { username: string; password: string; fullName?: string }
) {
  return apiFetch<{ supervisor: SupervisorUser | null; requests: SupervisorJoinRequest[] }>(
    `/api/supervisor-requests/${encodeURIComponent(requestId)}/approve`,
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function rejectSupervisorRequestApi(token: string, requestId: string) {
  return apiFetch<{ requests: SupervisorJoinRequest[] }>(
    `/api/supervisor-requests/${encodeURIComponent(requestId)}/reject`,
    { method: 'POST', body: JSON.stringify({}) },
    token
  );
}

export function createSupervisorApi(
  token: string,
  payload: { fullName: string; phone: string; username: string; password: string }
) {
  return apiFetch<{ supervisor: SupervisorUser }>(
    '/api/supervisors',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function updateSupervisorApi(
  token: string,
  id: string,
  payload: {
    fullName?: string;
    phone?: string;
    username?: string;
    password?: string;
    status?: 'active' | 'disabled';
  }
) {
  return apiFetch<{ supervisor: SupervisorUser }>(
    `/api/supervisors/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export function deleteSupervisorApi(token: string, id: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/supervisors/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

// --- Curriculum: Chapters, Hadiths & Multi-Reciter Audio ---
export interface CurriculumSnapshot {
  chapters: Chapter[];
  hadiths: Hadith[];
  audios: Record<number, HadithAudioCollection>;
}

export function fetchCurriculumApi() {
  return apiFetch<CurriculumSnapshot>('/api/curriculum');
}

export function createChapterApi(
  token: string,
  payload: { title: string; subtitle: string; description: string; icon?: string }
) {
  return apiFetch<{ chapterId: number; curriculum: CurriculumSnapshot }>(
    '/api/chapters',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function updateChapterApi(
  token: string,
  id: number,
  payload: { title: string; subtitle: string; description: string; icon?: string }
) {
  return apiFetch<{ curriculum: CurriculumSnapshot }>(
    `/api/chapters/${id}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export function reorderChaptersApi(token: string, orderedIds: number[]) {
  return apiFetch<{ curriculum: CurriculumSnapshot }>(
    '/api/chapters/reorder',
    { method: 'PUT', body: JSON.stringify({ orderedIds }) },
    token
  );
}

export function deleteChapterApi(token: string, id: number, moveToChapterId?: number) {
  return apiFetch<{ curriculum: CurriculumSnapshot }>(
    `/api/chapters/${id}`,
    { method: 'DELETE', body: JSON.stringify({ moveToChapterId }) },
    token
  );
}

export function createHadithApi(
  token: string,
  payload: Omit<Hadith, 'id' | 'durationSeconds'>
) {
  return apiFetch<{ hadithId: number; curriculum: CurriculumSnapshot }>(
    '/api/hadiths',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function updateHadithApi(
  token: string,
  id: number,
  payload: Partial<Omit<Hadith, 'id'>>
) {
  return apiFetch<{ curriculum: CurriculumSnapshot }>(
    `/api/hadiths/${id}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export function reorderHadithsApi(token: string, orderedIds: number[]) {
  return apiFetch<{ curriculum: CurriculumSnapshot }>(
    '/api/hadiths/reorder',
    { method: 'PUT', body: JSON.stringify({ orderedIds }) },
    token
  );
}

export function deleteHadithApi(token: string, id: number) {
  return apiFetch<{ curriculum: CurriculumSnapshot }>(
    `/api/hadiths/${id}`,
    { method: 'DELETE' },
    token
  );
}

export async function uploadReciterFileApi(
  token: string,
  hadithId: number,
  reciterName: string,
  file: Blob,
  fileName: string
) {
  const dataBase64 = await blobToBase64(file);
  return apiFetch<{ collection: HadithAudioCollection }>(
    `/api/hadiths/${hadithId}/audio/upload`,
    {
      method: 'POST',
      body: JSON.stringify({
        reciterName,
        fileName,
        mimeType: file.type || 'audio/webm',
        dataBase64,
      }),
    },
    token
  );
}

export function saveReciterUrlApi(
  token: string,
  hadithId: number,
  reciterName: string,
  url: string,
  label?: string
) {
  return apiFetch<{ collection: HadithAudioCollection }>(
    `/api/hadiths/${hadithId}/audio/url`,
    {
      method: 'POST',
      body: JSON.stringify({ reciterName, url, label }),
    },
    token
  );
}

export function setActiveReciterApi(token: string, hadithId: number, reciterId: string) {
  return apiFetch<{ collection: HadithAudioCollection }>(
    `/api/hadiths/${hadithId}/audio/active`,
    { method: 'PUT', body: JSON.stringify({ reciterId }) },
    token
  );
}

export function deleteReciterTrackApi(token: string, hadithId: number, reciterId: string) {
  return apiFetch<{ collection: HadithAudioCollection | null }>(
    `/api/hadiths/${hadithId}/audio/${encodeURIComponent(reciterId)}`,
    { method: 'DELETE' },
    token
  );
}

// --- Recitations, Students & Certificates ---
export function fetchRecitationsApi(token: string) {
  return apiFetch<{ submissions: RecitationSubmission[] }>('/api/recitations', {}, token);
}

export function submitRecitationApi(
  payload: Omit<RecitationSubmission, 'id' | 'submittedAt' | 'status'>
) {
  return apiFetch<{ submission: RecitationSubmission }>('/api/recitations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviewRecitationApi(
  token: string,
  id: string,
  status: 'approved' | 'needs_revision',
  note: string
) {
  return apiFetch<{ submissions: RecitationSubmission[] }>(
    `/api/recitations/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify({ status, note }) },
    token
  );
}

export function fetchStudentsApi(token: string) {
  return apiFetch<{ students: StudentRecord[] }>('/api/students', {}, token);
}

export function createStudentApi(
  token: string,
  payload: {
    name: string;
    circle: string;
    id?: string;
    memorizedCount?: number;
    averageAccuracy?: number;
    status?: 'متميز' | 'منتظم' | 'متابع';
  }
) {
  return apiFetch<{ student: StudentRecord | null; students: StudentRecord[] }>(
    '/api/students',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function deleteStudentApi(token: string, id: string) {
  return apiFetch<{
    ok: boolean;
    students: StudentRecord[];
    submissions: RecitationSubmission[];
    certificates: Certificate[];
  }>(`/api/students/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);
}

export function fetchSupervisorAnalyticsApi(token: string) {
  return apiFetch<SupervisorAnalyticsOverview>('/api/analytics/overview', {}, token);
}

export function fetchCertificatesApi() {
  return apiFetch<{ certificates: Certificate[] }>('/api/certificates');
}

export function issueCertificateApi(
  token: string,
  payload: Omit<Certificate, 'id' | 'status'>
) {
  return apiFetch<{ certificate: Certificate; certificates: Certificate[] }>(
    '/api/certificates',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

// --- Exams ---
export function fetchExamsApi(token?: string | null) {
  return apiFetch<{ exams: Exam[]; serverNow: string }>('/api/exams', {}, token);
}

export function createExamApi(
  token: string,
  payload: {
    title: string;
    description: string;
    startsAt: string;
    endsAt?: string;
    durationMinutes: number;
    questionCount: number;
    questionTypes: string[];
    publishNow?: boolean;
    questions: Array<Omit<ExamQuestion, 'id' | 'examId'>>;
  }
) {
  return apiFetch<{ exam: Exam }>(
    '/api/exams',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function updateExamApi(
  token: string,
  examId: string,
  payload: {
    title?: string;
    description?: string;
    startsAt?: string;
    endsAt?: string;
    durationMinutes?: number;
    questionCount?: number;
    questions?: Array<Omit<ExamQuestion, 'id' | 'examId'>>;
  }
) {
  return apiFetch<{ exam: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export function publishExamApi(token: string, examId: string) {
  return apiFetch<{ exam: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}/publish`,
    { method: 'POST', body: JSON.stringify({}) },
    token
  );
}

export function cancelExamApi(token: string, examId: string) {
  return apiFetch<{ exam: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}/cancel`,
    { method: 'POST', body: JSON.stringify({}) },
    token
  );
}

export function deleteExamApi(token: string, examId: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/exams/${encodeURIComponent(examId)}`,
    { method: 'DELETE' },
    token
  );
}

export function startExamAttemptApi(
  examId: string,
  studentName: string,
  groupName: string
) {
  return apiFetch<{ attempt: ExamAttempt; questions: ExamQuestion[]; exam: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}/start`,
    { method: 'POST', body: JSON.stringify({ studentName, groupName }) }
  );
}

export function lookupExamAttemptApi(
  examId: string,
  studentName: string,
  groupName: string
) {
  return apiFetch<{ attempt: ExamAttempt | null; questions?: ExamQuestion[]; exam?: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}/attempts/lookup?studentName=${encodeURIComponent(
      studentName
    )}&groupName=${encodeURIComponent(groupName)}`
  );
}

export function saveExamProgressApi(
  examId: string,
  attemptId: string,
  answers: Array<{
    questionId: string;
    answerText?: string | null;
    selectedOptionIndex?: number | null;
    selectedBoolean?: boolean | null;
  }>
) {
  return apiFetch<{ attempt: ExamAttempt; questions: ExamQuestion[]; exam: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/progress`,
    { method: 'PUT', body: JSON.stringify({ answers }) }
  );
}

export function submitExamAttemptApi(
  examId: string,
  attemptId: string,
  answers: Array<{
    questionId: string;
    answerText?: string | null;
    selectedOptionIndex?: number | null;
    selectedBoolean?: boolean | null;
  }>
) {
  return apiFetch<{ attempt: ExamAttempt; questions: ExamQuestion[]; exam: Exam }>(
    `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/submit`,
    { method: 'POST', body: JSON.stringify({ answers }) }
  );
}

export function fetchExamResultsApi(token: string, examId: string) {
  return apiFetch<{
    exam: Exam;
    attempts: ExamAttempt[];
    notTakenStudents: StudentRecord[];
    stats: {
      totalAttempts: number;
      submittedCount: number;
      gradedCount: number;
      pendingGradingCount: number;
      notTakenCount: number;
      averagePercentage: number;
      highestPercentage: number;
    };
  }>(`/api/exams/${encodeURIComponent(examId)}/results`, {}, token);
}

export function gradeExamAttemptApi(
  token: string,
  examId: string,
  attemptId: string,
  grades: Array<{ questionId: string; earnedPoints: number; supervisorFeedback?: string }>
) {
  return apiFetch<{ attempt: ExamAttempt }>(
    `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/grade`,
    { method: 'PUT', body: JSON.stringify({ grades }) },
    token
  );
}
