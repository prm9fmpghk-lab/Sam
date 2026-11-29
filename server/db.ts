import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  CHAPTERS,
  HADITHS,
} from '../src/data/hadiths.ts';
import type {
  Certificate,
  Chapter,
  Exam,
  ExamAnswerRecord,
  ExamAttempt,
  ExamQuestion,
  ExamQuestionType,
  Hadith,
  HadithAudioCollection,
  RecitationSubmission,
  ReciterTrack,
  StudentRecord,
  SupervisorAnalyticsOverview,
  SupervisorJoinRequest,
  SupervisorRole,
  SupervisorUser,
} from '../src/types.ts';
import { hashPassword } from './auth.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
const DB_PATH = path.resolve(DATA_DIR, 'aqidah.db');

fs.mkdirSync(AUDIO_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS supervisors (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supervisor_requests (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      reviewed_at TEXT,
      assigned_username TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chapters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'auto_stories',
      sort_order INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hadiths (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      display_number INTEGER NOT NULL,
      chapter_id INTEGER NOT NULL REFERENCES chapters(id),
      title TEXT NOT NULL,
      narrator TEXT NOT NULL,
      source TEXT NOT NULL,
      matn TEXT NOT NULL,
      benefit TEXT NOT NULL,
      blank_keywords_json TEXT NOT NULL DEFAULT '[]',
      grade TEXT NOT NULL DEFAULT 'سند محقق',
      duration_seconds INTEGER NOT NULL DEFAULT 30,
      sort_order INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reciter_tracks (
      id TEXT PRIMARY KEY,
      hadith_id INTEGER NOT NULL REFERENCES hadiths(id) ON DELETE CASCADE,
      reciter_name TEXT NOT NULL,
      type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      src TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recitation_submissions (
      id TEXT PRIMARY KEY,
      student_name TEXT NOT NULL,
      student_id TEXT NOT NULL,
      hadith_id INTEGER NOT NULL,
      hadith_title TEXT NOT NULL,
      accuracy INTEGER NOT NULL,
      submitted_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      transcript TEXT NOT NULL,
      supervisor_note TEXT
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      circle TEXT NOT NULL,
      memorized_count INTEGER NOT NULL DEFAULT 0,
      average_accuracy INTEGER NOT NULL DEFAULT 0,
      last_active TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'منتظم',
      certificate_id TEXT
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id TEXT PRIMARY KEY,
      student_name TEXT NOT NULL,
      national_id TEXT NOT NULL,
      track_title TEXT NOT NULL,
      completion_date_hijri TEXT NOT NULL,
      completion_date_gregorian TEXT NOT NULL,
      accuracy INTEGER NOT NULL,
      memorized_count INTEGER NOT NULL,
      supervisor_name TEXT NOT NULL,
      issuer TEXT NOT NULL,
      status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exams (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      question_count INTEGER NOT NULL,
      question_types_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_questions (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      question_order INTEGER NOT NULL,
      type TEXT NOT NULL,
      prompt TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_option_index INTEGER,
      correct_boolean INTEGER,
      model_answer TEXT,
      points INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS exam_attempts (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL,
      group_name TEXT NOT NULL DEFAULT '',
      student_id TEXT NOT NULL,
      started_at TEXT NOT NULL,
      submitted_at TEXT,
      status TEXT NOT NULL DEFAULT 'in_progress',
      auto_score REAL NOT NULL DEFAULT 0,
      manual_score REAL NOT NULL DEFAULT 0,
      total_score REAL NOT NULL DEFAULT 0,
      max_score REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS exam_answers (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL,
      answer_text TEXT,
      selected_option_index INTEGER,
      selected_boolean INTEGER,
      is_correct INTEGER,
      earned_points REAL,
      supervisor_feedback TEXT,
      UNIQUE(attempt_id, question_id)
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const attemptCols = db
    .prepare('PRAGMA table_info(exam_attempts)')
    .all() as unknown as Array<{ name: string }>;
  if (!attemptCols.some((c) => c.name === 'group_name')) {
    db.exec(`ALTER TABLE exam_attempts ADD COLUMN group_name TEXT NOT NULL DEFAULT '';`);
  }
}

function seedInitialData() {
  const now = new Date().toISOString();

  // 1. Seed Super Admin (username: salem) securely hashed in DB
  const superAdminUsername = process.env.SUPER_ADMIN_USERNAME?.trim() || 'salem';
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD?.trim() || 'Aa123456';
  const existingSuper = db
    .prepare('SELECT id FROM supervisors WHERE role = ?')
    .get('super_admin') as { id: string } | undefined;

  if (!existingSuper) {
    db.prepare(
      `INSERT INTO supervisors (id, username, password_hash, full_name, phone, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'super_admin', 'active', ?, ?)`
    ).run(
      'SUP-MAIN-ADMIN',
      superAdminUsername,
      hashPassword(superAdminPassword),
      'المشرف العام - سالم',
      '0500000000',
      now,
      now
    );
  }

  // 2. Seed Chapters if empty
  const chapCount = (db.prepare('SELECT COUNT(*) as c FROM chapters').get() as { c: number }).c;
  if (chapCount === 0) {
    const insertChapter = db.prepare(
      `INSERT INTO chapters (id, title, subtitle, description, icon, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (let i = 0; i < CHAPTERS.length; i++) {
      const ch = CHAPTERS[i];
      insertChapter.run(ch.id, ch.title, ch.subtitle, ch.description, ch.icon, i + 1, now);
    }
  }

  // 3. Seed Hadiths if empty
  const hadithCount = (db.prepare('SELECT COUNT(*) as c FROM hadiths').get() as { c: number }).c;
  if (hadithCount === 0) {
    const insertHadith = db.prepare(
      `INSERT INTO hadiths (id, display_number, chapter_id, title, narrator, source, matn, benefit, blank_keywords_json, grade, duration_seconds, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (let i = 0; i < HADITHS.length; i++) {
      const h = HADITHS[i];
      insertHadith.run(
        h.id,
        h.id,
        h.chapterId,
        h.title,
        h.narrator,
        h.source,
        h.matn,
        h.benefit,
        JSON.stringify(h.blankKeywords || []),
        h.grade,
        h.durationSeconds || 30,
        i + 1
      );
    }
  }
}

function ensurePdfCurriculumMigration() {
  const versionRow = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('curriculum_version') as { value: string } | undefined;

  if (versionRow?.value === 'pdf_109_v2') {
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM reciter_tracks;');
    db.exec('DELETE FROM hadiths;');
    db.exec('DELETE FROM chapters;');
    db.exec("DELETE FROM sqlite_sequence WHERE name IN ('chapters', 'hadiths');");
    db.exec("DELETE FROM app_settings WHERE key IN ('audio_seed_alnassi_v1', 'audio_seed_alnassi_v2');");

    const insertChapter = db.prepare(
      `INSERT INTO chapters (id, title, subtitle, description, icon, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (let i = 0; i < CHAPTERS.length; i++) {
      const ch = CHAPTERS[i];
      insertChapter.run(ch.id, ch.title, ch.subtitle, ch.description, ch.icon, i + 1, now);
    }

    const insertHadith = db.prepare(
      `INSERT INTO hadiths (id, display_number, chapter_id, title, narrator, source, matn, benefit, blank_keywords_json, grade, duration_seconds, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (let i = 0; i < HADITHS.length; i++) {
      const h = HADITHS[i];
      insertHadith.run(
        h.id,
        h.displayNumber ?? h.id,
        h.chapterId,
        h.title,
        h.narrator,
        h.source,
        h.matn,
        h.benefit,
        JSON.stringify(h.blankKeywords || []),
        h.grade,
        h.durationSeconds || 30,
        i + 1
      );
    }

    db.prepare(
      `INSERT INTO app_settings (key, value) VALUES ('curriculum_version', 'pdf_109_v2')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run();

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const ALNASSI_RECITER_NAME = 'عبدالرحمن بن ياسر النسي';
const ALNASSI_CLIP_DURATIONS: number[] = [
  106, 22, 30, 18, 19, 33, 20, 63, 39, 19, 54, 33, 17, 102, 16, 22, 26, 83, 17, 24,
  17, 13, 50, 44, 18, 49, 31, 36, 22, 70, 26, 14, 22, 39, 27, 19, 24, 22, 15, 18,
  23, 12, 17, 69, 32, 14, 22, 17, 19, 34, 48, 14, 38, 15, 46, 22, 31, 27, 20, 28,
  40, 25, 21, 30, 22, 40, 26, 41, 40, 16, 50, 18, 13, 15, 25, 23, 38, 19, 23, 27,
  21, 13, 24, 14, 85, 15, 21, 22, 35, 11, 18, 18, 17, 10, 11, 42, 16, 9, 67, 86,
  42, 30, 28, 13, 19, 12, 18, 23, 22,
];

function ensureAlnassiReciterTracks() {
  const doneRow = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('audio_seed_alnassi_v2') as { value: string } | undefined;

  if (doneRow?.value === '1') {
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    const checkHadith = db.prepare('SELECT id FROM hadiths WHERE id = ?');
    const checkTrack = db.prepare('SELECT id FROM reciter_tracks WHERE id = ?');
    const countTracks = db.prepare('SELECT COUNT(*) as c FROM reciter_tracks WHERE hadith_id = ?');
    const insertTrack = db.prepare(
      `INSERT INTO reciter_tracks (id, hadith_id, reciter_name, type, file_name, src, is_active, sort_order, updated_at)
       VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?)`
    );
    const updateTrack = db.prepare(
      `UPDATE reciter_tracks
       SET reciter_name = ?, type = 'file', file_name = ?, src = ?, updated_at = ?
       WHERE id = ?`
    );
    const updateDuration = db.prepare('UPDATE hadiths SET duration_seconds = ? WHERE id = ?');

    let syncedCount = 0;
    for (let idx = 0; idx < ALNASSI_CLIP_DURATIONS.length; idx++) {
      const hadithId = idx + 1;
      const padded = String(hadithId).padStart(3, '0');
      const fileName = `abdulrahman_alnassi_h${padded}.mp3`;
      const fullPath = path.resolve(AUDIO_DIR, fileName);

      if (!fs.existsSync(fullPath)) continue;
      const hadithExists = checkHadith.get(hadithId) as { id: number } | undefined;
      if (!hadithExists) continue;

      const trackId = `TRK-ALNASSI-${padded}`;
      const existingTrack = checkTrack.get(trackId) as { id: string } | undefined;
      if (!existingTrack) {
        const existingCount = (countTracks.get(hadithId) as { c: number }).c;
        const isActive = existingCount === 0 ? 1 : 0;
        const sortOrder = existingCount + 1;
        insertTrack.run(
          trackId,
          hadithId,
          ALNASSI_RECITER_NAME,
          fileName,
          `/api/audio/${fileName}`,
          isActive,
          sortOrder,
          now
        );
      } else {
        updateTrack.run(
          ALNASSI_RECITER_NAME,
          fileName,
          `/api/audio/${fileName}`,
          now,
          trackId
        );
      }
      updateDuration.run(ALNASSI_CLIP_DURATIONS[idx], hadithId);
      syncedCount++;
    }

    if (syncedCount === ALNASSI_CLIP_DURATIONS.length) {
      db.prepare(
        `INSERT INTO app_settings (key, value) VALUES ('audio_seed_alnassi_v2', '1')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run();
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function ensureStudentsResetMigration() {
  const doneRow = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('students_reset_v1') as { value: string } | undefined;

  if (doneRow?.value === '1') {
    return;
  }

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM exam_answers;');
    db.exec('DELETE FROM exam_attempts;');
    db.exec('DELETE FROM recitation_submissions;');
    db.exec('DELETE FROM certificates;');
    db.exec('DELETE FROM students;');
    db.prepare(
      `INSERT INTO app_settings (key, value) VALUES ('students_reset_v1', '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

initSchema();
seedInitialData();
ensurePdfCurriculumMigration();
ensureAlnassiReciterTracks();
ensureStudentsResetMigration();

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// --- Supervisor Mappers & Queries ---
interface SupervisorRow {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  phone: string;
  role: SupervisorRole;
  status: 'active' | 'disabled';
  created_at: string;
  updated_at: string;
}

export function toPublicSupervisor(row: SupervisorRow): SupervisorUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getSupervisorByUsername(username: string): SupervisorRow | null {
  const row = db
    .prepare('SELECT * FROM supervisors WHERE username = ?')
    .get(username.trim()) as SupervisorRow | undefined;
  return row ?? null;
}

export function getSupervisorById(id: string): SupervisorRow | null {
  const row = db
    .prepare('SELECT * FROM supervisors WHERE id = ?')
    .get(id) as SupervisorRow | undefined;
  return row ?? null;
}

export function listSupervisors(): SupervisorUser[] {
  const rows = db
    .prepare("SELECT * FROM supervisors ORDER BY CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END, created_at DESC")
    .all() as unknown as SupervisorRow[];
  return rows.map(toPublicSupervisor);
}

export function listSupervisorRequests(): SupervisorJoinRequest[] {
  const rows = db
    .prepare('SELECT * FROM supervisor_requests ORDER BY created_at DESC')
    .all() as unknown as Array<{
    id: string;
    full_name: string;
    phone: string;
    status: 'pending' | 'approved' | 'rejected';
    reviewed_by: string | null;
    reviewed_at: string | null;
    assigned_username: string | null;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    phone: r.phone,
    status: r.status,
    reviewedBy: r.reviewed_by,
    reviewedAt: r.reviewed_at,
    assignedUsername: r.assigned_username,
    createdAt: r.created_at,
  }));
}

// --- Curriculum Queries ---
export function getCurriculumSnapshot(): {
  chapters: Chapter[];
  hadiths: Hadith[];
  audios: Record<number, HadithAudioCollection>;
} {
  const chapterRows = db
    .prepare('SELECT * FROM chapters ORDER BY sort_order ASC, id ASC')
    .all() as unknown as Array<{
    id: number;
    title: string;
    subtitle: string;
    description: string;
    icon: string;
    sort_order: number;
  }>;

  const hadithRows = db
    .prepare('SELECT * FROM hadiths ORDER BY sort_order ASC, display_number ASC, id ASC')
    .all() as unknown as Array<{
    id: number;
    display_number: number;
    chapter_id: number;
    title: string;
    narrator: string;
    source: string;
    matn: string;
    benefit: string;
    blank_keywords_json: string;
    grade: string;
    duration_seconds: number;
    sort_order: number;
  }>;

  const trackRows = db
    .prepare('SELECT * FROM reciter_tracks ORDER BY sort_order ASC, updated_at ASC')
    .all() as unknown as Array<{
    id: string;
    hadith_id: number;
    reciter_name: string;
    type: 'file' | 'url';
    file_name: string;
    src: string;
    is_active: number;
    updated_at: string;
  }>;

  const hadiths: Hadith[] = hadithRows.map((row) => {
    let keywords: string[] = [];
    try {
      const parsed = JSON.parse(row.blank_keywords_json);
      if (Array.isArray(parsed)) keywords = parsed.map(String);
    } catch {
      keywords = [];
    }
    return {
      id: row.id,
      displayNumber: row.display_number,
      sortOrder: row.sort_order,
      chapterId: row.chapter_id,
      title: row.title,
      narrator: row.narrator,
      source: row.source,
      matn: row.matn,
      benefit: row.benefit,
      blankKeywords: keywords,
      grade: row.grade,
      durationSeconds: row.duration_seconds,
    };
  });

  const chapters: Chapter[] = chapterRows.map((ch) => {
    const chHadiths = hadiths.filter((h) => h.chapterId === ch.id);
    const nums = chHadiths.map((h) => h.displayNumber ?? h.id);
    const rangeStr =
      nums.length > 0
        ? `${Math.min(...nums)} - ${Math.max(...nums)}`
        : '٠';
    return {
      id: ch.id,
      title: ch.title,
      subtitle: ch.subtitle,
      description: ch.description,
      icon: ch.icon || 'auto_stories',
      sortOrder: ch.sort_order,
      count: chHadiths.length,
      hadithRange: rangeStr,
    };
  });

  const audios: Record<number, HadithAudioCollection> = {};
  for (const tr of trackRows) {
    if (!audios[tr.hadith_id]) {
      audios[tr.hadith_id] = {
        hadithId: tr.hadith_id,
        activeReciterId: tr.id,
        tracks: [],
      };
    }
    const track: ReciterTrack = {
      reciterId: tr.id,
      reciterName: tr.reciter_name,
      type: tr.type,
      fileName: tr.file_name,
      src: tr.src,
      updatedAt: tr.updated_at,
    };
    audios[tr.hadith_id].tracks.push(track);
    if (tr.is_active === 1) {
      audios[tr.hadith_id].activeReciterId = tr.id;
    }
  }

  return { chapters, hadiths, audios };
}

export function getHadithAudioCollection(hadithId: number): HadithAudioCollection | null {
  const trackRows = db
    .prepare('SELECT * FROM reciter_tracks WHERE hadith_id = ? ORDER BY sort_order ASC, updated_at ASC')
    .all(hadithId) as unknown as Array<{
    id: string;
    hadith_id: number;
    reciter_name: string;
    type: 'file' | 'url';
    file_name: string;
    src: string;
    is_active: number;
    updated_at: string;
  }>;

  if (trackRows.length === 0) return null;
  let activeReciterId = trackRows[0].id;
  const tracks: ReciterTrack[] = trackRows.map((tr) => {
    if (tr.is_active === 1) activeReciterId = tr.id;
    return {
      reciterId: tr.id,
      reciterName: tr.reciter_name,
      type: tr.type,
      fileName: tr.file_name,
      src: tr.src,
      updatedAt: tr.updated_at,
    };
  });
  return { hadithId, activeReciterId, tracks };
}

// --- Recitations, Students, Certificates ---
export function listRecitationSubmissions(): RecitationSubmission[] {
  const rows = db
    .prepare('SELECT * FROM recitation_submissions ORDER BY rowid DESC')
    .all() as unknown as Array<{
    id: string;
    student_name: string;
    student_id: string;
    hadith_id: number;
    hadith_title: string;
    accuracy: number;
    submitted_at: string;
    status: 'pending' | 'approved' | 'needs_revision';
    transcript: string;
    supervisor_note: string | null;
  }>;
  return rows.map((r) => ({
    id: r.id,
    studentName: r.student_name,
    studentId: r.student_id,
    hadithId: r.hadith_id,
    hadithTitle: r.hadith_title,
    accuracy: r.accuracy,
    submittedAt: r.submitted_at,
    status: r.status,
    transcript: r.transcript,
    supervisorNote: r.supervisor_note ?? undefined,
  }));
}

export function listStudents(): StudentRecord[] {
  const rows = db
    .prepare('SELECT * FROM students ORDER BY memorized_count DESC, name ASC')
    .all() as unknown as Array<{
    id: string;
    name: string;
    circle: string;
    memorized_count: number;
    average_accuracy: number;
    last_active: string;
    status: 'متميز' | 'منتظم' | 'متابع';
    certificate_id: string | null;
  }>;
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    circle: s.circle,
    memorizedCount: s.memorized_count,
    averageAccuracy: s.average_accuracy,
    lastActive: s.last_active,
    status: s.status,
    certificateId: s.certificate_id ?? undefined,
  }));
}

export function listCertificates(): Certificate[] {
  const rows = db
    .prepare('SELECT * FROM certificates ORDER BY rowid DESC')
    .all() as unknown as Array<{
    id: string;
    student_name: string;
    national_id: string;
    track_title: string;
    completion_date_hijri: string;
    completion_date_gregorian: string;
    accuracy: number;
    memorized_count: number;
    supervisor_name: string;
    issuer: string;
    status: 'معتمدة وسارية' | 'قيد المراجعة';
  }>;
  return rows.map((c) => ({
    id: c.id,
    studentName: c.student_name,
    nationalId: c.national_id,
    trackTitle: c.track_title,
    completionDateHijri: c.completion_date_hijri,
    completionDateGregorian: c.completion_date_gregorian,
    accuracy: c.accuracy,
    memorizedCount: c.memorized_count,
    supervisorName: c.supervisor_name,
    issuer: c.issuer,
    status: c.status,
  }));
}

// --- Exams Mappers ---
interface ExamRow {
  id: string;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  question_count: number;
  question_types_json: string;
  status: 'draft' | 'published' | 'cancelled';
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface ExamQuestionRow {
  id: string;
  exam_id: string;
  question_order: number;
  type: ExamQuestionType;
  prompt: string;
  options_json: string;
  correct_option_index: number | null;
  correct_boolean: number | null;
  model_answer: string | null;
  points: number;
}

export function computeExamPhase(exam: ExamRow, nowMs = Date.now()): Exam['phase'] {
  if (exam.status === 'draft') return 'draft';
  if (exam.status === 'cancelled') return 'cancelled';
  const startMs = new Date(exam.starts_at).getTime();
  const endMs = new Date(exam.ends_at).getTime();
  if (nowMs < startMs) return 'upcoming';
  if (nowMs >= endMs) return 'ended';
  return 'active';
}

export function mapExamQuestion(row: ExamQuestionRow, includeAnswerKeys: boolean): ExamQuestion {
  let options: string[] = [];
  try {
    const parsed = JSON.parse(row.options_json);
    if (Array.isArray(parsed)) options = parsed.map(String);
  } catch {
    options = [];
  }
  return {
    id: row.id,
    examId: row.exam_id,
    questionOrder: row.question_order,
    type: row.type,
    prompt: row.prompt,
    options,
    points: row.points,
    ...(includeAnswerKeys
      ? {
          correctOptionIndex: row.correct_option_index,
          correctBoolean: row.correct_boolean === null ? null : row.correct_boolean === 1,
          modelAnswer: row.model_answer,
        }
      : {}),
  };
}

export function listExamsForViewer(isSupervisor: boolean): Exam[] {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  const rows = isSupervisor
    ? (db.prepare('SELECT * FROM exams ORDER BY created_at DESC').all() as unknown as ExamRow[])
    : (db
        .prepare("SELECT * FROM exams WHERE status = 'published' ORDER BY starts_at ASC")
        .all() as unknown as ExamRow[]);

  return rows.map((row) => {
    const questionRows = db
      .prepare('SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY question_order ASC')
      .all(row.id) as unknown as ExamQuestionRow[];

    let types: ExamQuestionType[] = [];
    try {
      types = JSON.parse(row.question_types_json) as ExamQuestionType[];
    } catch {
      types = [];
    }

    const phase = computeExamPhase(row, nowMs);
    const stats = db
      .prepare(
        `SELECT COUNT(*) as total, SUM(CASE WHEN status = 'graded' THEN 1 ELSE 0 END) as graded
         FROM exam_attempts WHERE exam_id = ?`
      )
      .get(row.id) as { total: number; graded: number | null };

    // Never leak questions or answers to students before start time!
    const includeQuestions = isSupervisor || phase === 'active';
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      durationMinutes: row.duration_minutes,
      questionCount: row.question_count,
      questionTypes: types,
      status: row.status,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      phase,
      serverNow: nowIso,
      attemptCount: stats.total || 0,
      gradedCount: stats.graded || 0,
      questions: includeQuestions
        ? questionRows.map((q) => mapExamQuestion(q, isSupervisor))
        : undefined,
    };
  });
}

export function getAttemptDetails(attemptId: string, includeAnswerKeys: boolean): {
  attempt: ExamAttempt;
  questions: ExamQuestion[];
  exam: Exam;
} | null {
  const attemptRow = db
    .prepare('SELECT * FROM exam_attempts WHERE id = ?')
    .get(attemptId) as
    | {
        id: string;
        exam_id: string;
        student_name: string;
        group_name: string;
        student_id: string;
        started_at: string;
        submitted_at: string | null;
        status: 'in_progress' | 'submitted' | 'graded';
        auto_score: number;
        manual_score: number;
        total_score: number;
        max_score: number;
      }
    | undefined;

  if (!attemptRow) return null;

  const examRow = db.prepare('SELECT * FROM exams WHERE id = ?').get(attemptRow.exam_id) as
    | ExamRow
    | undefined;
  if (!examRow) return null;

  const questionRows = db
    .prepare('SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY question_order ASC')
    .all(examRow.id) as unknown as ExamQuestionRow[];

  const answerRows = db
    .prepare('SELECT * FROM exam_answers WHERE attempt_id = ?')
    .all(attemptId) as unknown as Array<{
    id: string;
    attempt_id: string;
    question_id: string;
    answer_text: string | null;
    selected_option_index: number | null;
    selected_boolean: number | null;
    is_correct: number | null;
    earned_points: number | null;
    supervisor_feedback: string | null;
  }>;

  const startedMs = new Date(attemptRow.started_at).getTime();
  const durationDeadline = startedMs + examRow.duration_minutes * 60 * 1000;
  const examEndMs = new Date(examRow.ends_at).getTime();
  const effectiveDeadline = Math.min(durationDeadline, examEndMs);
  const remainingSeconds = Math.max(0, Math.floor((effectiveDeadline - Date.now()) / 1000));

  const revealKeys = includeAnswerKeys || attemptRow.status !== 'in_progress';
  const questions = questionRows.map((q) => mapExamQuestion(q, revealKeys));

  const answers: ExamAnswerRecord[] = answerRows.map((a) => ({
    id: a.id,
    attemptId: a.attempt_id,
    questionId: a.question_id,
    answerText: a.answer_text,
    selectedOptionIndex: a.selected_option_index,
    selectedBoolean: a.selected_boolean === null ? null : a.selected_boolean === 1,
    isCorrect: a.is_correct === null ? null : a.is_correct === 1,
    earnedPoints: a.earned_points,
    supervisorFeedback: a.supervisor_feedback,
  }));

  let types: ExamQuestionType[] = [];
  try {
    types = JSON.parse(examRow.question_types_json) as ExamQuestionType[];
  } catch {
    types = [];
  }

  return {
    attempt: {
      id: attemptRow.id,
      examId: attemptRow.exam_id,
      studentName: attemptRow.student_name,
      groupName: attemptRow.group_name || '',
      studentId: attemptRow.student_id,
      startedAt: attemptRow.started_at,
      submittedAt: attemptRow.submitted_at,
      status: attemptRow.status,
      autoScore: attemptRow.auto_score,
      manualScore: attemptRow.manual_score,
      totalScore: attemptRow.total_score,
      maxScore: attemptRow.max_score,
      remainingSeconds,
      answers,
    },
    questions,
    exam: {
      id: examRow.id,
      title: examRow.title,
      description: examRow.description,
      startsAt: examRow.starts_at,
      endsAt: examRow.ends_at,
      durationMinutes: examRow.duration_minutes,
      questionCount: examRow.question_count,
      questionTypes: types,
      status: examRow.status,
      createdBy: examRow.created_by,
      createdAt: examRow.created_at,
      updatedAt: examRow.updated_at,
      phase: computeExamPhase(examRow),
      serverNow: new Date().toISOString(),
    },
  };
}

export function finalizeExamAttempt(attemptId: string): ExamAttempt | null {
  const attemptRow = db
    .prepare('SELECT * FROM exam_attempts WHERE id = ?')
    .get(attemptId) as
    | {
        id: string;
        exam_id: string;
        status: string;
      }
    | undefined;
  if (!attemptRow) return null;

  const questionRows = db
    .prepare('SELECT * FROM exam_questions WHERE exam_id = ?')
    .all(attemptRow.exam_id) as unknown as ExamQuestionRow[];

  const answerRows = db
    .prepare('SELECT * FROM exam_answers WHERE attempt_id = ?')
    .all(attemptId) as unknown as Array<{
    id: string;
    question_id: string;
    answer_text: string | null;
    selected_option_index: number | null;
    selected_boolean: number | null;
    earned_points: number | null;
  }>;

  const answerByQ = new Map(answerRows.map((a) => [a.question_id, a]));

  let autoScore = 0;
  let manualScore = 0;
  let maxScore = 0;
  let hasEssay = false;
  let allEssaysGraded = true;

  runInTransaction(() => {
    for (const q of questionRows) {
      maxScore += q.points;
      const ans = answerByQ.get(q.id);

      if (q.type === 'mcq') {
        const isRight =
          ans &&
          ans.selected_option_index !== null &&
          ans.selected_option_index === q.correct_option_index;
        const pts = isRight ? q.points : 0;
        autoScore += pts;
        if (ans) {
          db.prepare('UPDATE exam_answers SET is_correct = ?, earned_points = ? WHERE id = ?').run(
            isRight ? 1 : 0,
            pts,
            ans.id
          );
        } else {
          db.prepare(
            `INSERT INTO exam_answers (id, attempt_id, question_id, is_correct, earned_points)
             VALUES (?, ?, ?, 0, 0)`
          ).run(crypto.randomUUID(), attemptId, q.id);
        }
      } else if (q.type === 'true_false') {
        const isRight =
          ans &&
          ans.selected_boolean !== null &&
          ans.selected_boolean === q.correct_boolean;
        const pts = isRight ? q.points : 0;
        autoScore += pts;
        if (ans) {
          db.prepare('UPDATE exam_answers SET is_correct = ?, earned_points = ? WHERE id = ?').run(
            isRight ? 1 : 0,
            pts,
            ans.id
          );
        } else {
          db.prepare(
            `INSERT INTO exam_answers (id, attempt_id, question_id, is_correct, earned_points)
             VALUES (?, ?, ?, 0, 0)`
          ).run(crypto.randomUUID(), attemptId, q.id);
        }
      } else {
        hasEssay = true;
        if (ans && ans.earned_points !== null) {
          manualScore += ans.earned_points;
        } else {
          allEssaysGraded = false;
          if (!ans) {
            db.prepare(
              `INSERT INTO exam_answers (id, attempt_id, question_id, answer_text)
               VALUES (?, ?, ?, '')`
            ).run(crypto.randomUUID(), attemptId, q.id);
          }
        }
      }
    }

    const nextStatus = !hasEssay || allEssaysGraded ? 'graded' : 'submitted';
    const totalScore = autoScore + manualScore;
    const submittedAt = new Date().toISOString();

    db.prepare(
      `UPDATE exam_attempts
       SET status = ?, submitted_at = COALESCE(submitted_at, ?), auto_score = ?, manual_score = ?, total_score = ?, max_score = ?
       WHERE id = ?`
    ).run(nextStatus, submittedAt, autoScore, manualScore, totalScore, maxScore, attemptId);
  });

  const details = getAttemptDetails(attemptId, false);
  return details?.attempt ?? null;
}

function shortenArabicLabel(text: string, maxWords = 2, maxChars = 22): string {
  const clean = text.trim();
  if (!clean) return '—';
  const words = clean.split(/\s+/);
  const candidate = words.length > maxWords ? words.slice(0, maxWords).join(' ') : clean;
  return candidate.length > maxChars ? `${candidate.slice(0, maxChars - 1)}…` : candidate;
}

export function getSupervisorAnalyticsOverview(): SupervisorAnalyticsOverview {
  const totalHadiths = Math.max(
    1,
    (db.prepare('SELECT COUNT(*) as c FROM hadiths').get() as { c: number }).c
  );
  const totalChapters = (db.prepare('SELECT COUNT(*) as c FROM chapters').get() as { c: number }).c;
  const certificatesCount = (
    db.prepare('SELECT COUNT(*) as c FROM certificates').get() as { c: number }
  ).c;

  const studentRows = listStudents();
  const recitationRows = listRecitationSubmissions();

  const examRows = db
    .prepare('SELECT id, title, status, created_at FROM exams ORDER BY created_at ASC')
    .all() as unknown as Array<{
    id: string;
    title: string;
    status: 'draft' | 'published' | 'cancelled';
    created_at: string;
  }>;

  const attemptRows = db
    .prepare(
      `SELECT id, exam_id, student_name, group_name, student_id, status, total_score, max_score
       FROM exam_attempts
       WHERE status IN ('submitted', 'graded') AND max_score > 0`
    )
    .all() as unknown as Array<{
    id: string;
    exam_id: string;
    student_name: string;
    group_name: string;
    student_id: string;
    status: 'submitted' | 'graded';
    total_score: number;
    max_score: number;
  }>;

  // Map student exam percentages by student_id or normalized student_name
  const studentExamMap = new Map<string, number[]>();
  const allExamPercentages: number[] = [];

  for (const att of attemptRows) {
    const pct = Math.min(100, Math.max(0, Math.round((att.total_score / att.max_score) * 100)));
    allExamPercentages.push(pct);
    const keyById = att.student_id.trim();
    const keyByName = att.student_name.trim().toLowerCase();
    if (keyById) {
      const list = studentExamMap.get(keyById) || [];
      list.push(pct);
      studentExamMap.set(keyById, list);
    }
    if (keyByName) {
      const list = studentExamMap.get(keyByName) || [];
      list.push(pct);
      studentExamMap.set(keyByName, list);
    }
  }

  const studentProgress = studentRows.map((s) => {
    const clampedMem = Math.min(totalHadiths, Math.max(0, s.memorizedCount));
    const completionRate = Math.round((clampedMem / totalHadiths) * 100);
    const byId = studentExamMap.get(s.id.trim());
    const byName = studentExamMap.get(s.name.trim().toLowerCase());
    const examScores = byId && byId.length > 0 ? byId : byName || [];
    const examAverage =
      examScores.length > 0
        ? Math.round(examScores.reduce((sum, val) => sum + val, 0) / examScores.length)
        : null;

    return {
      id: s.id,
      name: s.name,
      shortName: shortenArabicLabel(s.name, 2, 18),
      circle: s.circle || 'غير محدد',
      memorizedCount: clampedMem,
      completionRate,
      averageAccuracy: Math.min(100, Math.max(0, s.averageAccuracy)),
      examAverage,
      examCount: examScores.length,
      status: s.status,
      hasCertificate: Boolean(s.certificateId),
      lastActive: s.lastActive,
    };
  });

  // Circle / group breakdown
  const circleMap = new Map<
    string,
    {
      students: typeof studentProgress;
    }
  >();
  for (const sp of studentProgress) {
    const entry = circleMap.get(sp.circle) || { students: [] };
    entry.students.push(sp);
    circleMap.set(sp.circle, entry);
  }

  const circleBreakdown = Array.from(circleMap.entries())
    .map(([circle, data]) => {
      const count = data.students.length;
      const avgCompletionRate = Math.round(
        data.students.reduce((sum, s) => sum + s.completionRate, 0) / Math.max(1, count)
      );
      const avgMemorizedCount = Number(
        (
          data.students.reduce((sum, s) => sum + s.memorizedCount, 0) / Math.max(1, count)
        ).toFixed(1)
      );
      const activeAccStudents = data.students.filter((s) => s.averageAccuracy > 0);
      const avgAccuracy =
        activeAccStudents.length > 0
          ? Math.round(
              activeAccStudents.reduce((sum, s) => sum + s.averageAccuracy, 0) /
                activeAccStudents.length
            )
          : 0;
      const examStudents = data.students.filter((s) => s.examAverage !== null);
      const avgExamScore =
        examStudents.length > 0
          ? Math.round(
              examStudents.reduce((sum, s) => sum + (s.examAverage || 0), 0) / examStudents.length
            )
          : null;

      return {
        circle,
        shortCircle: shortenArabicLabel(circle.split('·')[0].trim(), 3, 22),
        studentCount: count,
        avgCompletionRate,
        avgMemorizedCount,
        avgAccuracy,
        avgExamScore,
      };
    })
    .sort((a, b) => b.avgCompletionRate - a.avgCompletionRate);

  // Exam performance breakdown
  const examPerformance = examRows
    .map((exam) => {
      const exAttempts = attemptRows.filter((a) => a.exam_id === exam.id);
      if (exAttempts.length === 0) return null;
      const pcts = exAttempts.map((a) =>
        Math.min(100, Math.max(0, Math.round((a.total_score / a.max_score) * 100)))
      );
      const gradedCount = exAttempts.filter((a) => a.status === 'graded').length;
      return {
        examId: exam.id,
        title: exam.title,
        shortTitle: shortenArabicLabel(exam.title, 3, 22),
        status: exam.status,
        attemptCount: exAttempts.length,
        gradedCount,
        averageScore: Math.round(pcts.reduce((sum, v) => sum + v, 0) / pcts.length),
        highestScore: Math.max(...pcts),
        lowestScore: Math.min(...pcts),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  // Recitation status & chronological accuracy trend
  const pendingRecitationsCount = recitationRows.filter((r) => r.status === 'pending').length;
  const approvedRecitationsCount = recitationRows.filter((r) => r.status === 'approved').length;
  const needsRevisionRecitationsCount = recitationRows.filter(
    (r) => r.status === 'needs_revision'
  ).length;

  const recitationTrend = [...recitationRows]
    .reverse()
    .slice(-12)
    .map((r, idx) => ({
      id: r.id,
      label: shortenArabicLabel(r.studentName, 2, 14) || `#${idx + 1}`,
      studentName: r.studentName,
      hadithTitle: r.hadithTitle,
      accuracy: Math.min(100, Math.max(0, r.accuracy)),
      status: r.status,
    }));

  // Summary KPIs
  const totalStudents = studentProgress.length;
  const sumMemorized = studentProgress.reduce((sum, s) => sum + s.memorizedCount, 0);
  const averageMemorizedCount =
    totalStudents > 0 ? Number((sumMemorized / totalStudents).toFixed(1)) : 0;
  const memorizationCompletionRate =
    totalStudents > 0 ? Math.round((sumMemorized / (totalStudents * totalHadiths)) * 100) : 0;
  const completedCurriculumCount = studentProgress.filter(
    (s) => s.memorizedCount >= totalHadiths
  ).length;

  const accuracyPool = studentProgress.filter((s) => s.averageAccuracy > 0);
  const averageRecitationAccuracy =
    accuracyPool.length > 0
      ? Math.round(
          accuracyPool.reduce((sum, s) => sum + s.averageAccuracy, 0) / accuracyPool.length
        )
      : recitationRows.length > 0
      ? Math.round(
          recitationRows.reduce((sum, r) => sum + r.accuracy, 0) / recitationRows.length
        )
      : 0;

  const averageExamScore =
    allExamPercentages.length > 0
      ? Math.round(
          allExamPercentages.reduce((sum, v) => sum + v, 0) / allExamPercentages.length
        )
      : null;
  const highestExamScore =
    allExamPercentages.length > 0 ? Math.max(...allExamPercentages) : null;

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalStudents,
      totalHadiths,
      totalChapters,
      averageMemorizedCount,
      memorizationCompletionRate,
      completedCurriculumCount,
      averageRecitationAccuracy,
      totalExams: examRows.length,
      totalExamAttempts: allExamPercentages.length,
      averageExamScore,
      highestExamScore,
      certificatesCount,
      pendingRecitationsCount,
      approvedRecitationsCount,
      needsRevisionRecitationsCount,
    },
    studentProgress,
    circleBreakdown,
    examPerformance,
    recitationTrend,
  };
}
