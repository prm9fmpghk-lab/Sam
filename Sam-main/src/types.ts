export type ViewRoute =
  | 'portal-role-selection'
  | 'curriculum-overview'
  | 'institutional-partners'
  | 'system-verification'
  | 'admin-dashboard';

export interface Chapter {
  id: number;
  title: string;
  subtitle: string;
  description: string;
  hadithRange: string;
  count: number;
  icon: string;
  sortOrder?: number;
}

export interface Hadith {
  id: number;
  displayNumber?: number;
  sortOrder?: number;
  chapterId: number;
  title: string;
  narrator: string;
  source: string;
  matn: string;
  benefit: string;
  blankKeywords: string[];
  grade: string;
  durationSeconds: number;
}

export interface HadithProgress {
  hadithId: number;
  memorized: boolean;
  recitationScore: number | null;
  quizCompleted: boolean;
  lastPracticedAt: string;
}

export interface RecitationSubmission {
  id: string;
  studentName: string;
  studentId: string;
  hadithId: number;
  hadithTitle: string;
  accuracy: number;
  submittedAt: string;
  status: 'pending' | 'approved' | 'needs_revision';
  transcript: string;
  supervisorNote?: string;
}

export interface StudentRecord {
  id: string;
  name: string;
  circle: string;
  memorizedCount: number;
  averageAccuracy: number;
  lastActive: string;
  status: 'متميز' | 'منتظم' | 'متابع';
  certificateId?: string;
}

export interface Certificate {
  id: string;
  studentName: string;
  nationalId: string;
  trackTitle: string;
  completionDateHijri: string;
  completionDateGregorian: string;
  accuracy: number;
  memorizedCount: number;
  supervisorName: string;
  issuer: string;
  status: 'معتمدة وسارية' | 'قيد المراجعة';
}

export interface ToastState {
  visible: boolean;
  title: string;
  description: string;
  icon?: string;
}

export interface ReciterTrack {
  reciterId: string;
  reciterName: string;
  type: 'file' | 'url';
  fileName: string;
  src: string;
  updatedAt: string;
}

export interface HadithAudioCollection {
  hadithId: number;
  activeReciterId: string;
  tracks: ReciterTrack[];
}

export type SupervisorRole = 'super_admin' | 'supervisor';

export interface SupervisorUser {
  id: string;
  username: string;
  fullName: string;
  phone: string;
  role: SupervisorRole;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface SupervisorJoinRequest {
  id: string;
  fullName: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  assignedUsername?: string | null;
  createdAt: string;
}

export type TrainingQuestionType = 'essay' | 'true_false' | 'mcq';
export type TrainingDifficulty = 'easy' | 'medium' | 'hard';

export interface TrainingQuestion {
  id: string;
  hadithId: number;
  hadithNumber: number;
  hadithTitle: string;
  type: TrainingQuestionType;
  difficulty: TrainingDifficulty;
  prompt: string;
  options?: string[];
  correctOptionIndex?: number;
  correctBoolean?: boolean;
  modelAnswer?: string;
  acceptedKeywords?: string[];
}

export type ExamQuestionType = 'essay' | 'true_false' | 'mcq';

export interface ExamQuestion {
  id: string;
  examId?: string;
  questionOrder: number;
  type: ExamQuestionType;
  prompt: string;
  options: string[];
  correctOptionIndex?: number | null;
  correctBoolean?: boolean | null;
  modelAnswer?: string | null;
  points: number;
}

export interface Exam {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  questionCount: number;
  questionTypes: ExamQuestionType[];
  status: 'draft' | 'published' | 'cancelled';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  phase?: 'upcoming' | 'active' | 'ended' | 'cancelled' | 'draft';
  serverNow?: string;
  questions?: ExamQuestion[];
  attemptCount?: number;
  gradedCount?: number;
}

export interface ExamAnswerRecord {
  id?: string;
  attemptId?: string;
  questionId: string;
  answerText?: string | null;
  selectedOptionIndex?: number | null;
  selectedBoolean?: boolean | null;
  isCorrect?: boolean | null;
  earnedPoints?: number | null;
  supervisorFeedback?: string | null;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  studentName: string;
  groupName?: string;
  studentId: string;
  startedAt: string;
  submittedAt?: string | null;
  status: 'in_progress' | 'submitted' | 'graded';
  autoScore: number;
  manualScore: number;
  totalScore: number;
  maxScore: number;
  remainingSeconds?: number;
  answers?: ExamAnswerRecord[];
}

export interface StudentAnalyticsRow {
  id: string;
  name: string;
  shortName: string;
  circle: string;
  memorizedCount: number;
  completionRate: number;
  averageAccuracy: number;
  examAverage: number | null;
  examCount: number;
  status: 'متميز' | 'منتظم' | 'متابع';
  hasCertificate: boolean;
  lastActive: string;
}

export interface CircleAnalyticsRow {
  circle: string;
  shortCircle: string;
  studentCount: number;
  avgCompletionRate: number;
  avgMemorizedCount: number;
  avgAccuracy: number;
  avgExamScore: number | null;
}

export interface ExamAnalyticsRow {
  examId: string;
  title: string;
  shortTitle: string;
  status: 'draft' | 'published' | 'cancelled';
  attemptCount: number;
  gradedCount: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
}

export interface RecitationTrendPoint {
  id: string;
  label: string;
  studentName: string;
  hadithTitle: string;
  accuracy: number;
  status: 'pending' | 'approved' | 'needs_revision';
}

export interface SupervisorAnalyticsOverview {
  generatedAt: string;
  summary: {
    totalStudents: number;
    totalHadiths: number;
    totalChapters: number;
    averageMemorizedCount: number;
    memorizationCompletionRate: number;
    completedCurriculumCount: number;
    averageRecitationAccuracy: number;
    totalExams: number;
    totalExamAttempts: number;
    averageExamScore: number | null;
    highestExamScore: number | null;
    certificatesCount: number;
    pendingRecitationsCount: number;
    approvedRecitationsCount: number;
    needsRevisionRecitationsCount: number;
  };
  studentProgress: StudentAnalyticsRow[];
  circleBreakdown: CircleAnalyticsRow[];
  examPerformance: ExamAnalyticsRow[];
  recitationTrend: RecitationTrendPoint[];
}
