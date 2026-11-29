import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import type { ExamQuestionType, SupervisorUser } from './src/types.ts';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from './server/auth.ts';
import { buildStandaloneHtml } from './server/exportHtml.ts';
import { buildProjectZipBuffer } from './server/exportZip.ts';
import { transcribeArabicRecitationAudio } from './server/gemini.ts';
import {
  AUDIO_DIR,
  computeExamPhase,
  db,
  finalizeExamAttempt,
  getAttemptDetails,
  getCurriculumSnapshot,
  getHadithAudioCollection,
  getSupervisorAnalyticsOverview,
  getSupervisorById,
  getSupervisorByUsername,
  listCertificates,
  listExamsForViewer,
  listRecitationSubmissions,
  listStudents,
  listSupervisorRequests,
  listSupervisors,
  runInTransaction,
  toPublicSupervisor,
} from './server/db.ts';

interface AuthenticatedRequest extends Request {
  supervisor?: SupervisorUser;
}

const PORT = Number(process.env.PORT) || 3000;
const MAX_RECITERS_PER_HADITH = 10;
const ALLOWED_AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'webm', 'aac', 'opus']);
const SAFE_AUDIO_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(mp3|wav|m4a|ogg|webm|aac|opus)$/i;

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function resolveAuthenticatedSupervisor(req: Request): SupervisorUser | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  const dbUser = getSupervisorById(payload.sub);
  if (!dbUser || dbUser.status !== 'active') return null;
  return toPublicSupervisor(dbUser);
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const supervisor = resolveAuthenticatedSupervisor(req);
  if (!supervisor) {
    res.status(401).json({ error: 'جلسة المشرف غير صالحة أو منتهية. يرجى تسجيل الدخول.' });
    return;
  }
  req.supervisor = supervisor;
  next();
}

function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.supervisor || req.supervisor.role !== 'super_admin') {
    res.status(403).json({ error: 'هذه الصلاحية مخصصة للمشرف العام فقط.' });
    return;
  }
  next();
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getSafeAudioExtension(fileName: string, mimeType?: string): string {
  const extMatch = fileName.split('.').pop()?.toLowerCase() || '';
  if (ALLOWED_AUDIO_EXTS.has(extMatch)) return extMatch;
  if (mimeType?.includes('mpeg') || mimeType?.includes('mp3')) return 'mp3';
  if (mimeType?.includes('wav')) return 'wav';
  if (mimeType?.includes('ogg')) return 'ogg';
  if (mimeType?.includes('mp4') || mimeType?.includes('m4a')) return 'm4a';
  if (mimeType?.includes('aac')) return 'aac';
  return 'webm';
}

function deleteOwnedAudioFileIfLocal(src: string) {
  if (!src.startsWith('/api/audio/')) return;
  const fileName = src.slice('/api/audio/'.length);
  if (!SAFE_AUDIO_FILENAME_RE.test(fileName)) return;
  const resolved = path.resolve(AUDIO_DIR, fileName);
  if (!resolved.startsWith(AUDIO_DIR + path.sep)) return;
  if (fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // Ignore unlink failure
    }
  }
}

function resequenceHadithsDisplayNumbers() {
  const rows = db
    .prepare('SELECT id FROM hadiths ORDER BY sort_order ASC, id ASC')
    .all() as unknown as Array<{ id: number }>;
  const stmt = db.prepare('UPDATE hadiths SET sort_order = ?, display_number = ? WHERE id = ?');
  rows.forEach((row, index) => {
    stmt.run(index + 1, index + 1, row.id);
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  // ==========================================
  // 1. Authentication & Supervisor Management
  // ==========================================
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' });
      return;
    }

    const row = getSupervisorByUsername(username);
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      return;
    }

    if (row.status !== 'active') {
      res.status(403).json({ error: 'هذا الحساب معطّل حالياً من قبل المشرف العام.' });
      return;
    }

    const user = toPublicSupervisor(row);
    const token = signSessionToken({
      id: user.id,
      username: user.username,
      role: user.role,
    });

    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.supervisor });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Public join request submission
  app.post('/api/supervisor-requests', (req: Request, res: Response) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    if (fullName.length < 2 || fullName.length > 120) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح.' });
      return;
    }
    if (phone.length < 6 || phone.length > 30) {
      res.status(400).json({ error: 'يرجى إدخال رقم الهاتف بشكل صحيح.' });
      return;
    }

    const id = `REQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO supervisor_requests (id, full_name, phone, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`
    ).run(id, fullName, phone, now);

    res.status(201).json({
      request: {
        id,
        fullName,
        phone,
        status: 'pending',
        createdAt: now,
      },
    });
  });

  // Super-Admin ONLY endpoints
  app.get(
    '/api/supervisor-requests',
    requireAuth,
    requireSuperAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ requests: listSupervisorRequests() });
    }
  );

  app.post(
    '/api/supervisor-requests/:id/approve',
    requireAuth,
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const reqId = String(req.params.id);
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const overrideName =
        typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';

      if (username.length < 3 || username.length > 60) {
        res.status(400).json({ error: 'اسم المستخدم يجب أن لا يقل عن ٣ أحرف.' });
        return;
      }
      if (password.length < 6 || password.length > 120) {
        res.status(400).json({ error: 'كلمة المرور يجب أن لا تقل عن ٦ أحرف.' });
        return;
      }

      const joinReq = db
        .prepare('SELECT * FROM supervisor_requests WHERE id = ?')
        .get(reqId) as
        | { id: string; full_name: string; phone: string; status: string }
        | undefined;
      if (!joinReq) {
        res.status(404).json({ error: 'الطلب غير موجود.' });
        return;
      }

      if (getSupervisorByUsername(username)) {
        res.status(409).json({ error: 'اسم المستخدم مستخدم مسبقاً، اختر اسماً آخر.' });
        return;
      }

      const now = new Date().toISOString();
      const supId = `SUP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const fullName = overrideName || joinReq.full_name;

      runInTransaction(() => {
        db.prepare(
          `INSERT INTO supervisors (id, username, password_hash, full_name, phone, role, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'supervisor', 'active', ?, ?)`
        ).run(supId, username, hashPassword(password), fullName, joinReq.phone, now, now);

        db.prepare(
          `UPDATE supervisor_requests
           SET status = 'approved', reviewed_by = ?, reviewed_at = ?, assigned_username = ?
           WHERE id = ?`
        ).run(req.supervisor!.username, now, username, reqId);
      });

      const created = getSupervisorById(supId);
      res.json({
        supervisor: created ? toPublicSupervisor(created) : null,
        requests: listSupervisorRequests(),
      });
    }
  );

  app.post(
    '/api/supervisor-requests/:id/reject',
    requireAuth,
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const reqId = String(req.params.id);
      const now = new Date().toISOString();
      const result = db
        .prepare(
          `UPDATE supervisor_requests
           SET status = 'rejected', reviewed_by = ?, reviewed_at = ?
           WHERE id = ?`
        )
        .run(req.supervisor!.username, now, reqId);

      if (result.changes === 0) {
        res.status(404).json({ error: 'الطلب غير موجود.' });
        return;
      }
      res.json({ requests: listSupervisorRequests() });
    }
  );

  app.get(
    '/api/supervisors',
    requireAuth,
    requireSuperAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ supervisors: listSupervisors() });
    }
  );

  app.post(
    '/api/supervisors',
    requireAuth,
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!fullName || username.length < 3 || password.length < 6) {
        res.status(400).json({
          error: 'يرجى إدخال الاسم الكامل واسم مستخدم (٣ أحرف فأكثر) وكلمة مرور (٦ أحرف فأكثر).',
        });
        return;
      }

      if (getSupervisorByUsername(username)) {
        res.status(409).json({ error: 'اسم المستخدم مسجل مسبقاً.' });
        return;
      }

      const now = new Date().toISOString();
      const supId = `SUP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      db.prepare(
        `INSERT INTO supervisors (id, username, password_hash, full_name, phone, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'supervisor', 'active', ?, ?)`
      ).run(supId, username, hashPassword(password), fullName, phone, now, now);

      const created = getSupervisorById(supId);
      res.status(201).json({ supervisor: created ? toPublicSupervisor(created) : null });
    }
  );

  app.put(
    '/api/supervisors/:id',
    requireAuth,
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const supId = String(req.params.id);
      const existing = getSupervisorById(supId);
      if (!existing) {
        res.status(404).json({ error: 'حساب المشرف غير موجود.' });
        return;
      }

      const fullName =
        typeof req.body?.fullName === 'string' && req.body.fullName.trim()
          ? req.body.fullName.trim()
          : existing.full_name;
      const phone =
        typeof req.body?.phone === 'string' ? req.body.phone.trim() : existing.phone;
      const username =
        typeof req.body?.username === 'string' && req.body.username.trim()
          ? req.body.username.trim()
          : existing.username;
      const newPassword =
        typeof req.body?.password === 'string' && req.body.password.length > 0
          ? req.body.password
          : null;
      const nextStatus =
        req.body?.status === 'disabled' || req.body?.status === 'active'
          ? req.body.status
          : existing.status;

      if (existing.role === 'super_admin' && nextStatus === 'disabled') {
        res.status(400).json({ error: 'لا يمكن تعطيل حساب المشرف العام الرئيسي.' });
        return;
      }

      if (username.toLowerCase() !== existing.username.toLowerCase() && getSupervisorByUsername(username)) {
        res.status(409).json({ error: 'اسم المستخدم مستخدم من مشرف آخر.' });
        return;
      }

      if (newPassword !== null && newPassword.length < 6) {
        res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن لا تقل عن ٦ أحرف.' });
        return;
      }

      const now = new Date().toISOString();
      const passwordHash = newPassword ? hashPassword(newPassword) : existing.password_hash;

      db.prepare(
        `UPDATE supervisors
         SET username = ?, password_hash = ?, full_name = ?, phone = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ).run(username, passwordHash, fullName, phone, nextStatus, now, supId);

      const updated = getSupervisorById(supId);
      res.json({ supervisor: updated ? toPublicSupervisor(updated) : null });
    }
  );

  app.delete(
    '/api/supervisors/:id',
    requireAuth,
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const supId = String(req.params.id);
      const existing = getSupervisorById(supId);
      if (!existing) {
        res.status(404).json({ error: 'حساب المشرف غير موجود.' });
        return;
      }
      if (existing.role === 'super_admin') {
        res.status(400).json({ error: 'لا يمكن حذف حساب المشرف العام الرئيسي.' });
        return;
      }
      db.prepare('DELETE FROM supervisors WHERE id = ?').run(supId);
      res.json({ ok: true });
    }
  );

  // ==========================================
  // 2. Curriculum: Chapters, Hadiths, Multi-Reciter Audio
  // ==========================================
  app.get('/api/curriculum', (_req: Request, res: Response) => {
    res.json(getCurriculumSnapshot());
  });

  app.get('/api/export/html', (_req: Request, res: Response) => {
    const snap = getCurriculumSnapshot();
    const html = buildStandaloneHtml(snap.chapters, snap.hadiths);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="aqidah-hadith-portal.html"');
    res.send(html);
  });

  app.get(
    '/api/export/project-zip',
    requireAuth,
    requireSuperAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        const zipBuffer = buildProjectZipBuffer();
        const stamp = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="aqidah-hadith-project-${stamp}.zip"`
        );
        res.setHeader('Content-Length', String(zipBuffer.length));
        res.send(zipBuffer);
      } catch (err) {
        console.error('Project ZIP export failed:', err);
        res.status(500).json({ error: 'تعذر إنشاء ملف ZIP للمشروع حالياً.' });
      }
    }
  );

  app.post('/api/chapters', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const subtitle = typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const icon =
      typeof req.body?.icon === 'string' && req.body.icon.trim()
        ? req.body.icon.trim()
        : 'auto_stories';

    if (!title) {
      res.status(400).json({ error: 'يرجى إدخال اسم الباب.' });
      return;
    }

    const maxOrder =
      (db.prepare('SELECT MAX(sort_order) as m FROM chapters').get() as { m: number | null }).m ?? 0;
    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO chapters (title, subtitle, description, icon, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(title, subtitle, description, icon, maxOrder + 1, now);

    res.status(201).json({
      chapterId: Number(info.lastInsertRowid),
      curriculum: getCurriculumSnapshot(),
    });
  });

  app.put('/api/chapters/reorder', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'قائمة الترتيب غير صالحة.' });
      return;
    }

    runInTransaction(() => {
      const stmt = db.prepare('UPDATE chapters SET sort_order = ? WHERE id = ?');
      orderedIds.forEach((id: number, idx: number) => {
        stmt.run(idx + 1, id);
      });
    });

    res.json({ curriculum: getCurriculumSnapshot() });
  });

  app.put('/api/chapters/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chapterId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as
      | { id: number; title: string; subtitle: string; description: string; icon: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'الباب غير موجود.' });
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : existing.title;
    const subtitle =
      typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : existing.subtitle;
    const description =
      typeof req.body?.description === 'string'
        ? req.body.description.trim()
        : existing.description;
    const icon =
      typeof req.body?.icon === 'string' && req.body.icon.trim()
        ? req.body.icon.trim()
        : existing.icon;

    db.prepare(
      `UPDATE chapters SET title = ?, subtitle = ?, description = ?, icon = ? WHERE id = ?`
    ).run(title, subtitle, description, icon, chapterId);

    res.json({ curriculum: getCurriculumSnapshot() });
  });

  app.delete('/api/chapters/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chapterId = Number(req.params.id);
    const moveToChapterId =
      req.body?.moveToChapterId !== undefined ? Number(req.body.moveToChapterId) : null;

    const existing = db.prepare('SELECT id FROM chapters WHERE id = ?').get(chapterId);
    if (!existing) {
      res.status(404).json({ error: 'الباب غير موجود.' });
      return;
    }

    const totalChapters = (
      db.prepare('SELECT COUNT(*) as c FROM chapters').get() as { c: number }
    ).c;
    const linkedHadiths = (
      db
        .prepare('SELECT COUNT(*) as c FROM hadiths WHERE chapter_id = ?')
        .get(chapterId) as { c: number }
    ).c;

    if (linkedHadiths > 0) {
      if (!moveToChapterId || moveToChapterId === chapterId) {
        res.status(400).json({
          error:
            'يحتوي هذا الباب على أحاديث مرتبطة به. يرجى تحديد الباب البديل لنقل الأحاديث إليه قبل الحذف حتى لا تُفقد.',
          linkedHadiths,
        });
        return;
      }
      const targetExists = db.prepare('SELECT id FROM chapters WHERE id = ?').get(moveToChapterId);
      if (!targetExists) {
        res.status(400).json({ error: 'الباب البديل المحدد لنقل الأحاديث غير موجود.' });
        return;
      }
    } else if (totalChapters <= 1) {
      res.status(400).json({ error: 'يجب الإبقاء على باب واحد على الأقل في المنهج.' });
      return;
    }

    runInTransaction(() => {
      if (linkedHadiths > 0 && moveToChapterId) {
        db.prepare('UPDATE hadiths SET chapter_id = ? WHERE chapter_id = ?').run(
          moveToChapterId,
          chapterId
        );
      }
      db.prepare('DELETE FROM chapters WHERE id = ?').run(chapterId);

      // Resequence remaining chapters
      const remaining = db
        .prepare('SELECT id FROM chapters ORDER BY sort_order ASC, id ASC')
        .all() as unknown as Array<{ id: number }>;
      const stmt = db.prepare('UPDATE chapters SET sort_order = ? WHERE id = ?');
      remaining.forEach((ch, idx) => stmt.run(idx + 1, ch.id));
    });

    res.json({ curriculum: getCurriculumSnapshot() });
  });

  app.post('/api/hadiths', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chapterId = Number(req.body?.chapterId);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const narrator = typeof req.body?.narrator === 'string' ? req.body.narrator.trim() : '';
    const matn = typeof req.body?.matn === 'string' ? req.body.matn.trim() : '';
    const source =
      typeof req.body?.source === 'string' && req.body.source.trim()
        ? req.body.source.trim()
        : 'متفق عليه';
    const grade =
      typeof req.body?.grade === 'string' && req.body.grade.trim()
        ? req.body.grade.trim()
        : 'سند محقق';
    const benefit =
      typeof req.body?.benefit === 'string' && req.body.benefit.trim()
        ? req.body.benefit.trim()
        : 'فائدة عقدية مقررة ضمن الباب.';
    const blankKeywords = Array.isArray(req.body?.blankKeywords)
      ? req.body.blankKeywords.map(String).filter(Boolean)
      : [];

    if (!title || !narrator || !matn || !chapterId) {
      res.status(400).json({ error: 'يرجى إدخال الباب وعنوان الحديث والراوي ونص الحديث.' });
      return;
    }

    const chapterExists = db.prepare('SELECT id FROM chapters WHERE id = ?').get(chapterId);
    if (!chapterExists) {
      res.status(400).json({ error: 'الباب المحدد غير موجود.' });
      return;
    }

    const stats = db
      .prepare('SELECT MAX(sort_order) as maxSort, MAX(display_number) as maxDisp FROM hadiths')
      .get() as { maxSort: number | null; maxDisp: number | null };
    const nextOrder = (stats.maxSort ?? 0) + 1;
    const nextDisplay = (stats.maxDisp ?? 0) + 1;

    const info = db
      .prepare(
        `INSERT INTO hadiths (display_number, chapter_id, title, narrator, source, matn, benefit, blank_keywords_json, grade, duration_seconds, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 30, ?)`
      )
      .run(
        nextDisplay,
        chapterId,
        title,
        narrator,
        source,
        matn,
        benefit,
        JSON.stringify(blankKeywords),
        grade,
        nextOrder
      );

    res.status(201).json({
      hadithId: Number(info.lastInsertRowid),
      curriculum: getCurriculumSnapshot(),
    });
  });

  app.put('/api/hadiths/reorder', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'قائمة ترتيب الأحاديث غير صالحة.' });
      return;
    }

    runInTransaction(() => {
      const stmt = db.prepare('UPDATE hadiths SET sort_order = ?, display_number = ? WHERE id = ?');
      orderedIds.forEach((id: number, idx: number) => {
        stmt.run(idx + 1, idx + 1, id);
      });
    });

    res.json({ curriculum: getCurriculumSnapshot() });
  });

  app.put('/api/hadiths/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const hadithId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM hadiths WHERE id = ?').get(hadithId) as
      | {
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
          sort_order: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'الحديث غير موجود.' });
      return;
    }

    const chapterId =
      req.body?.chapterId !== undefined ? Number(req.body.chapterId) : existing.chapter_id;
    const chapterExists = db.prepare('SELECT id FROM chapters WHERE id = ?').get(chapterId);
    if (!chapterExists) {
      res.status(400).json({ error: 'الباب المحدد غير موجود.' });
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : existing.title;
    const narrator =
      typeof req.body?.narrator === 'string' && req.body.narrator.trim()
        ? req.body.narrator.trim()
        : existing.narrator;
    const matn =
      typeof req.body?.matn === 'string' && req.body.matn.trim()
        ? req.body.matn.trim()
        : existing.matn;
    const source =
      typeof req.body?.source === 'string' && req.body.source.trim()
        ? req.body.source.trim()
        : existing.source;
    const grade =
      typeof req.body?.grade === 'string' && req.body.grade.trim()
        ? req.body.grade.trim()
        : existing.grade;
    const benefit =
      typeof req.body?.benefit === 'string' ? req.body.benefit.trim() : existing.benefit;
    const blankKeywordsJson = Array.isArray(req.body?.blankKeywords)
      ? JSON.stringify(req.body.blankKeywords.map(String).filter(Boolean))
      : existing.blank_keywords_json;

    const requestedDisplayNum =
      req.body?.displayNumber !== undefined ? Number(req.body.displayNumber) : null;

    runInTransaction(() => {
      db.prepare(
        `UPDATE hadiths
         SET chapter_id = ?, title = ?, narrator = ?, source = ?, matn = ?, benefit = ?, blank_keywords_json = ?, grade = ?
         WHERE id = ?`
      ).run(chapterId, title, narrator, source, matn, benefit, blankKeywordsJson, grade, hadithId);

      if (requestedDisplayNum && Number.isInteger(requestedDisplayNum) && requestedDisplayNum >= 1) {
        const allIds = (
          db
            .prepare('SELECT id FROM hadiths ORDER BY sort_order ASC, id ASC')
            .all() as unknown as Array<{ id: number }>
        ).map((r) => r.id);

        const withoutTarget = allIds.filter((id) => id !== hadithId);
        const targetIdx = Math.min(withoutTarget.length, Math.max(0, requestedDisplayNum - 1));
        withoutTarget.splice(targetIdx, 0, hadithId);

        const stmt = db.prepare('UPDATE hadiths SET sort_order = ?, display_number = ? WHERE id = ?');
        withoutTarget.forEach((id, idx) => stmt.run(idx + 1, idx + 1, id));
      }
    });

    res.json({ curriculum: getCurriculumSnapshot() });
  });

  app.delete('/api/hadiths/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const hadithId = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM hadiths WHERE id = ?').get(hadithId);
    if (!existing) {
      res.status(404).json({ error: 'الحديث غير موجود.' });
      return;
    }

    const tracks = db
      .prepare('SELECT src FROM reciter_tracks WHERE hadith_id = ?')
      .all(hadithId) as unknown as Array<{ src: string }>;

    runInTransaction(() => {
      db.prepare('DELETE FROM hadiths WHERE id = ?').run(hadithId);
      resequenceHadithsDisplayNumbers();
    });

    for (const tr of tracks) {
      deleteOwnedAudioFileIfLocal(tr.src);
    }

    res.json({ curriculum: getCurriculumSnapshot() });
  });

  // --- Multi-reciter Audio (max 3 per Hadith) ---
  app.post('/api/hadiths/:id/audio/upload', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const hadithId = Number(req.params.id);
    const hadithExists = db.prepare('SELECT id FROM hadiths WHERE id = ?').get(hadithId);
    if (!hadithExists) {
      res.status(404).json({ error: 'الحديث غير موجود.' });
      return;
    }

    const reciterName =
      typeof req.body?.reciterName === 'string' && req.body.reciterName.trim()
        ? req.body.reciterName.trim()
        : 'القارئ المعتمد';
    const fileName =
      typeof req.body?.fileName === 'string' && req.body.fileName.trim()
        ? req.body.fileName.trim()
        : 'recitation.webm';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

    if (!dataBase64) {
      res.status(400).json({ error: 'بيانات الملف الصوتي مفقودة.' });
      return;
    }

    const existingTracks = db
      .prepare('SELECT id, reciter_name, src, sort_order FROM reciter_tracks WHERE hadith_id = ? ORDER BY sort_order ASC')
      .all(hadithId) as unknown as Array<{
      id: string;
      reciter_name: string;
      src: string;
      sort_order: number;
    }>;

    const matchingTrack = existingTracks.find(
      (t) => t.reciter_name.trim() === reciterName.trim()
    );

    if (!matchingTrack && existingTracks.length >= MAX_RECITERS_PER_HADITH) {
      res.status(400).json({
        error: 'الحد الأقصى للحديث الواحد هو ١٠ قراء. يرجى حذف أحد القراء أو استبداله بنفس الاسم.',
      });
      return;
    }

    const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
      res.status(400).json({ error: 'حجم الملف الصوتي غير صالح (الحد الأقصى ٢٥ ميجابايت).' });
      return;
    }

    const ext = getSafeAudioExtension(fileName, mimeType);
    const storedName = `${crypto.randomUUID()}.${ext}`;
    const destPath = path.resolve(AUDIO_DIR, storedName);
    if (!destPath.startsWith(AUDIO_DIR + path.sep)) {
      res.status(400).json({ error: 'اسم ملف غير صالح.' });
      return;
    }
    fs.writeFileSync(destPath, buffer);

    const srcUrl = `/api/audio/${storedName}`;
    const now = new Date().toISOString();

    runInTransaction(() => {
      db.prepare('UPDATE reciter_tracks SET is_active = 0 WHERE hadith_id = ?').run(hadithId);
      if (matchingTrack) {
        deleteOwnedAudioFileIfLocal(matchingTrack.src);
        db.prepare(
          `UPDATE reciter_tracks
           SET type = 'file', file_name = ?, src = ?, is_active = 1, updated_at = ?
           WHERE id = ?`
        ).run(fileName, srcUrl, now, matchingTrack.id);
      } else {
        const reciterId = `rec-${crypto.randomUUID().slice(0, 8)}`;
        const sortOrder = existingTracks.length + 1;
        db.prepare(
          `INSERT INTO reciter_tracks (id, hadith_id, reciter_name, type, file_name, src, is_active, sort_order, updated_at)
           VALUES (?, ?, ?, 'file', ?, ?, 1, ?, ?)`
        ).run(reciterId, hadithId, reciterName, fileName, srcUrl, sortOrder, now);
      }
    });

    res.json({ collection: getHadithAudioCollection(hadithId) });
  });

  app.post('/api/hadiths/:id/audio/url', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const hadithId = Number(req.params.id);
    const hadithExists = db.prepare('SELECT id FROM hadiths WHERE id = ?').get(hadithId);
    if (!hadithExists) {
      res.status(404).json({ error: 'الحديث غير موجود.' });
      return;
    }

    const reciterName =
      typeof req.body?.reciterName === 'string' && req.body.reciterName.trim()
        ? req.body.reciterName.trim()
        : 'القارئ المعتمد';
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const label =
      typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim()
        : url;

    if (!isValidHttpUrl(url)) {
      res.status(400).json({ error: 'يرجى إدخال رابط صوتي صحيح يبدأ بـ http:// أو https://' });
      return;
    }

    const existingTracks = db
      .prepare('SELECT id, reciter_name, src, sort_order FROM reciter_tracks WHERE hadith_id = ? ORDER BY sort_order ASC')
      .all(hadithId) as unknown as Array<{
      id: string;
      reciter_name: string;
      src: string;
      sort_order: number;
    }>;

    const matchingTrack = existingTracks.find(
      (t) => t.reciter_name.trim() === reciterName.trim()
    );

    if (!matchingTrack && existingTracks.length >= MAX_RECITERS_PER_HADITH) {
      res.status(400).json({
        error: 'الحد الأقصى للحديث الواحد هو ١٠ قراء. يرجى حذف أحد القراء أو استبداله بنفس الاسم.',
      });
      return;
    }

    const now = new Date().toISOString();
    runInTransaction(() => {
      db.prepare('UPDATE reciter_tracks SET is_active = 0 WHERE hadith_id = ?').run(hadithId);
      if (matchingTrack) {
        deleteOwnedAudioFileIfLocal(matchingTrack.src);
        db.prepare(
          `UPDATE reciter_tracks
           SET type = 'url', file_name = ?, src = ?, is_active = 1, updated_at = ?
           WHERE id = ?`
        ).run(label, url, now, matchingTrack.id);
      } else {
        const reciterId = `rec-${crypto.randomUUID().slice(0, 8)}`;
        const sortOrder = existingTracks.length + 1;
        db.prepare(
          `INSERT INTO reciter_tracks (id, hadith_id, reciter_name, type, file_name, src, is_active, sort_order, updated_at)
           VALUES (?, ?, ?, 'url', ?, ?, 1, ?, ?)`
        ).run(reciterId, hadithId, reciterName, label, url, sortOrder, now);
      }
    });

    res.json({ collection: getHadithAudioCollection(hadithId) });
  });

  app.put('/api/hadiths/:id/audio/active', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const hadithId = Number(req.params.id);
    const reciterId = typeof req.body?.reciterId === 'string' ? req.body.reciterId.trim() : '';

    const exists = db
      .prepare('SELECT id FROM reciter_tracks WHERE hadith_id = ? AND id = ?')
      .get(hadithId, reciterId);
    if (!exists) {
      res.status(404).json({ error: 'القارئ المحدد غير موجود لهذا الحديث.' });
      return;
    }

    runInTransaction(() => {
      db.prepare('UPDATE reciter_tracks SET is_active = 0 WHERE hadith_id = ?').run(hadithId);
      db.prepare('UPDATE reciter_tracks SET is_active = 1 WHERE id = ?').run(reciterId);
    });

    res.json({ collection: getHadithAudioCollection(hadithId) });
  });

  app.delete(
    '/api/hadiths/:id/audio/:reciterId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const hadithId = Number(req.params.id);
      const reciterId = String(req.params.reciterId);

      const target = db
        .prepare('SELECT id, src, is_active FROM reciter_tracks WHERE hadith_id = ? AND id = ?')
        .get(hadithId, reciterId) as { id: string; src: string; is_active: number } | undefined;

      if (!target) {
        res.status(404).json({ error: 'التسجيل غير موجود.' });
        return;
      }

      runInTransaction(() => {
        db.prepare('DELETE FROM reciter_tracks WHERE id = ?').run(reciterId);
        const remaining = db
          .prepare('SELECT id, is_active FROM reciter_tracks WHERE hadith_id = ? ORDER BY sort_order ASC')
          .all(hadithId) as unknown as Array<{ id: string; is_active: number }>;
        remaining.forEach((tr, idx) => {
          db.prepare('UPDATE reciter_tracks SET sort_order = ?, is_active = ? WHERE id = ?').run(
            idx + 1,
            idx === 0 && !remaining.some((r) => r.is_active === 1) ? 1 : tr.is_active,
            tr.id
          );
        });
      });

      deleteOwnedAudioFileIfLocal(target.src);
      res.json({ collection: getHadithAudioCollection(hadithId) });
    }
  );

  app.get('/api/audio/:fileName', (req: Request, res: Response) => {
    const fileName = String(req.params.fileName || '');
    if (!SAFE_AUDIO_FILENAME_RE.test(fileName)) {
      res.status(400).json({ error: 'اسم ملف غير صالح.' });
      return;
    }
    const resolved = path.resolve(AUDIO_DIR, fileName);
    if (!resolved.startsWith(AUDIO_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'الملف غير موجود.' });
      return;
    }
    res.sendFile(resolved);
  });

  // ==========================================
  // 3. Recitations, Students & Certificates
  // ==========================================
  app.post('/api/recitations/transcribe', async (req: Request, res: Response) => {
    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';

    if (!audioBase64) {
      res.status(400).json({ error: 'لم يتم استلام بيانات صوتية للتفريغ.' });
      return;
    }

    // Limit to ~15MB base64 payload (~11MB raw audio)
    if (audioBase64.length > 20 * 1024 * 1024) {
      res.status(413).json({ error: 'حجم التسجيل الصوتي كبير جداً. يرجى تسجيل مقطع أقصر.' });
      return;
    }

    try {
      const transcript = await transcribeArabicRecitationAudio(audioBase64, mimeType);
      res.json({ transcript });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'خدمة التفريغ الصوتي المتقدم غير مهيأة حالياً على الخادم.',
        });
        return;
      }
      console.error('Audio transcription error:', err);
      res.status(502).json({
        error: 'تعذر تفريغ التسجيل الصوتي حالياً. يرجى المحاولة مرة أخرى بوضوح.',
      });
    }
  });

  app.get('/api/recitations', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ submissions: listRecitationSubmissions() });
  });

  app.post('/api/recitations', (req: Request, res: Response) => {
    const studentName = typeof req.body?.studentName === 'string' ? req.body.studentName.trim() : '';
    const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : 'STU-1446-NEW';
    const hadithId = Number(req.body?.hadithId);
    const hadithTitle = typeof req.body?.hadithTitle === 'string' ? req.body.hadithTitle.trim() : '';
    const accuracy = Math.min(100, Math.max(0, Number(req.body?.accuracy) || 0));
    const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';

    if (!studentName || !hadithId || !transcript) {
      res.status(400).json({ error: 'بيانات التسميع غير مكتملة.' });
      return;
    }

    const id = `REC-${Math.floor(100 + Math.random() * 900)}-${crypto.randomBytes(2).toString('hex')}`;
    const submittedAt = 'الآن';

    db.prepare(
      `INSERT INTO recitation_submissions (id, student_name, student_id, hadith_id, hadith_title, accuracy, submitted_at, status, transcript)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(id, studentName, studentId, hadithId, hadithTitle, accuracy, submittedAt, transcript);

    res.status(201).json({
      submission: {
        id,
        studentName,
        studentId,
        hadithId,
        hadithTitle,
        accuracy,
        submittedAt,
        status: 'pending',
        transcript,
      },
    });
  });

  app.put('/api/recitations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id);
    const status = req.body?.status === 'approved' || req.body?.status === 'needs_revision'
      ? req.body.status
      : null;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : null;
    if (!status) {
      res.status(400).json({ error: 'حالة المراجعة غير صالحة.' });
      return;
    }
    const result = db
      .prepare(
        `UPDATE recitation_submissions
         SET status = ?, supervisor_note = COALESCE(?, supervisor_note)
         WHERE id = ?`
      )
      .run(status, note || null, id);

    if (result.changes === 0) {
      res.status(404).json({ error: 'التسميع غير موجود.' });
      return;
    }
    res.json({ submissions: listRecitationSubmissions() });
  });

  app.get('/api/students', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ students: listStudents() });
  });

  app.post('/api/students', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const circle = typeof req.body?.circle === 'string' ? req.body.circle.trim() : '';
    const requestedId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const allowedStatuses = new Set(['متميز', 'منتظم', 'متابع']);
    const status =
      typeof req.body?.status === 'string' && allowedStatuses.has(req.body.status)
        ? (req.body.status as 'متميز' | 'منتظم' | 'متابع')
        : 'منتظم';

    if (name.length < 2 || name.length > 120) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للطالب (بين حرفين و١٢٠ حرفاً).' });
      return;
    }
    if (circle.length < 2 || circle.length > 120) {
      res.status(400).json({ error: 'يرجى إدخال اسم الحلقة أو المجموعة بشكل صحيح.' });
      return;
    }
    if (requestedId && (requestedId.length < 2 || requestedId.length > 40)) {
      res.status(400).json({ error: 'الرقم الأكاديمي يجب أن يكون بين حرفين و٤٠ حرفاً.' });
      return;
    }

    const totalHadiths = Math.max(
      1,
      (db.prepare('SELECT COUNT(*) as c FROM hadiths').get() as { c: number }).c
    );
    const rawMemorized = Number(req.body?.memorizedCount);
    const memorizedCount = Number.isFinite(rawMemorized)
      ? Math.min(totalHadiths, Math.max(0, Math.round(rawMemorized)))
      : 0;
    const rawAccuracy = Number(req.body?.averageAccuracy);
    const averageAccuracy = Number.isFinite(rawAccuracy)
      ? Math.min(100, Math.max(0, Math.round(rawAccuracy)))
      : 0;

    let studentId = requestedId;
    if (studentId) {
      const existingById = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
      if (existingById) {
        res.status(409).json({ error: 'الرقم الأكاديمي مسجل لطالب آخر مسبقاً.' });
        return;
      }
    } else {
      do {
        studentId = `STU-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      } while (db.prepare('SELECT id FROM students WHERE id = ?').get(studentId));
    }

    const lastActive = 'مسجل حديثاً';
    db.prepare(
      `INSERT INTO students (id, name, circle, memorized_count, average_accuracy, last_active, status, certificate_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`
    ).run(studentId, name, circle, memorizedCount, averageAccuracy, lastActive, status);

    const students = listStudents();
    const created = students.find((s) => s.id === studentId) ?? null;
    res.status(201).json({ student: created, students });
  });

  app.delete('/api/students/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const studentId = String(req.params.id || '').trim();
    if (!studentId) {
      res.status(400).json({ error: 'معرف الطالب غير صالح.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, name, certificate_id FROM students WHERE id = ?')
      .get(studentId) as { id: string; name: string; certificate_id: string | null } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'الطالب غير موجود في السجل.' });
      return;
    }

    runInTransaction(() => {
      db.prepare('DELETE FROM exam_attempts WHERE student_id = ?').run(studentId);
      db.prepare('DELETE FROM recitation_submissions WHERE student_id = ?').run(studentId);
      if (existing.certificate_id) {
        db.prepare('DELETE FROM certificates WHERE id = ? OR national_id = ?').run(
          existing.certificate_id,
          studentId
        );
      } else {
        db.prepare('DELETE FROM certificates WHERE national_id = ?').run(studentId);
      }
      db.prepare('DELETE FROM students WHERE id = ?').run(studentId);
    });

    res.json({
      ok: true,
      students: listStudents(),
      submissions: listRecitationSubmissions(),
      certificates: listCertificates(),
    });
  });

  app.get('/api/analytics/overview', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getSupervisorAnalyticsOverview());
  });

  app.get('/api/certificates', (_req: Request, res: Response) => {
    res.json({ certificates: listCertificates() });
  });

  app.post('/api/certificates', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const studentName = typeof req.body?.studentName === 'string' ? req.body.studentName.trim() : '';
    const nationalId = typeof req.body?.nationalId === 'string' ? req.body.nationalId.trim() : '';
    const trackTitle = typeof req.body?.trackTitle === 'string' ? req.body.trackTitle.trim() : '';
    const completionDateHijri =
      typeof req.body?.completionDateHijri === 'string' ? req.body.completionDateHijri.trim() : '';
    const completionDateGregorian =
      typeof req.body?.completionDateGregorian === 'string'
        ? req.body.completionDateGregorian.trim()
        : '';
    const accuracy = Math.min(100, Math.max(0, Number(req.body?.accuracy) || 95));
    const memorizedCount = Math.max(1, Number(req.body?.memorizedCount) || 84);
    const supervisorName =
      typeof req.body?.supervisorName === 'string' ? req.body.supervisorName.trim() : '';
    const issuer = typeof req.body?.issuer === 'string' ? req.body.issuer.trim() : '';

    if (!studentName || !nationalId) {
      res.status(400).json({ error: 'يرجى إدخال اسم الطالب والرقم المرجعي.' });
      return;
    }

    const id = `RSK-1446-${Math.floor(3000 + Math.random() * 6999)}`;
    runInTransaction(() => {
      db.prepare(
        `INSERT INTO certificates (id, student_name, national_id, track_title, completion_date_hijri, completion_date_gregorian, accuracy, memorized_count, supervisor_name, issuer, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'معتمدة وسارية')`
      ).run(
        id,
        studentName,
        nationalId,
        trackTitle || 'منظومة أحاديث العقيدة المعتمدة',
        completionDateHijri || '١٤٤٨هـ',
        completionDateGregorian || '٢٠٢٦م',
        accuracy,
        memorizedCount,
        supervisorName || req.supervisor!.fullName,
        issuer || 'مجموعة الرسوخ التعليمية ومركز تأصيل'
      );

      db.prepare('UPDATE students SET certificate_id = ? WHERE name = ? OR id = ?').run(
        id,
        studentName,
        nationalId
      );
    });

    const created = listCertificates().find((c) => c.id === id);
    res.status(201).json({ certificate: created, certificates: listCertificates() });
  });

  // ==========================================
  // 4. Exams Management (Supervisor + Student)
  // ==========================================
  app.get('/api/exams', (req: Request, res: Response) => {
    const supervisor = resolveAuthenticatedSupervisor(req);
    res.json({
      exams: listExamsForViewer(Boolean(supervisor)),
      serverNow: new Date().toISOString(),
    });
  });

  app.post('/api/exams', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const startsAtRaw = typeof req.body?.startsAt === 'string' ? req.body.startsAt.trim() : '';
    const endsAtRaw = typeof req.body?.endsAt === 'string' ? req.body.endsAt.trim() : '';
    const durationMinutes = Math.max(1, Math.min(360, Number(req.body?.durationMinutes) || 15));
    const questionCount = Math.max(1, Math.min(100, Number(req.body?.questionCount) || 1));
    const publishNow = Boolean(req.body?.publishNow);
    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];

    if (!title || !startsAtRaw) {
      res.status(400).json({ error: 'يرجى إدخال اسم الاختبار وتاريخ ووقت البدء.' });
      return;
    }

    const startMs = new Date(startsAtRaw).getTime();
    if (Number.isNaN(startMs)) {
      res.status(400).json({ error: 'تاريخ بدء الاختبار غير صالح.' });
      return;
    }
    const startsAt = new Date(startMs).toISOString();
    const defaultEndMs = startMs + durationMinutes * 60 * 1000;
    const parsedEndMs = endsAtRaw ? new Date(endsAtRaw).getTime() : defaultEndMs;
    const endsAt = new Date(
      !Number.isNaN(parsedEndMs) && parsedEndMs > startMs ? parsedEndMs : defaultEndMs
    ).toISOString();

    if (publishNow && rawQuestions.length !== questionCount) {
      res.status(400).json({
        error: `عدد الأسئلة المحددة (${questionCount}) يجب أن يطابق عدد الأسئلة المضافة (${rawQuestions.length}) قبل النشر.`,
      });
      return;
    }

    const questionTypesSet = new Set<ExamQuestionType>();
    for (const q of rawQuestions) {
      if (q?.type === 'mcq' || q?.type === 'true_false' || q?.type === 'essay') {
        questionTypesSet.add(q.type);
      }
    }
    const questionTypes: ExamQuestionType[] =
      questionTypesSet.size > 0
        ? Array.from(questionTypesSet)
        : Array.isArray(req.body?.questionTypes)
        ? req.body.questionTypes
        : ['mcq'];

    const examId = `EXM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const status = publishNow ? 'published' : 'draft';

    runInTransaction(() => {
      db.prepare(
        `INSERT INTO exams (id, title, description, starts_at, ends_at, duration_minutes, question_count, question_types_json, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        examId,
        title,
        description,
        startsAt,
        endsAt,
        durationMinutes,
        questionCount,
        JSON.stringify(questionTypes),
        status,
        req.supervisor!.fullName,
        now,
        now
      );

      const insertQ = db.prepare(
        `INSERT INTO exam_questions (id, exam_id, question_order, type, prompt, options_json, correct_option_index, correct_boolean, model_answer, points)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      rawQuestions.forEach((q: Record<string, unknown>, idx: number) => {
        const qType: ExamQuestionType =
          q.type === 'mcq' || q.type === 'true_false' || q.type === 'essay' ? q.type : 'mcq';
        const prompt = typeof q.prompt === 'string' ? q.prompt.trim() : '';
        const options = Array.isArray(q.options) ? q.options.map(String) : [];
        const correctOpt =
          qType === 'mcq' && q.correctOptionIndex !== undefined && q.correctOptionIndex !== null
            ? Number(q.correctOptionIndex)
            : null;
        const correctBool =
          qType === 'true_false' ? (Boolean(q.correctBoolean) ? 1 : 0) : null;
        const modelAns =
          qType === 'essay' && typeof q.modelAnswer === 'string' ? q.modelAnswer.trim() : null;
        const pts = Math.max(1, Number(q.points) || 1);

        insertQ.run(
          `EQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          examId,
          idx + 1,
          qType,
          prompt,
          JSON.stringify(options),
          correctOpt,
          correctBool,
          modelAns,
          pts
        );
      });
    });

    const created = listExamsForViewer(true).find((e) => e.id === examId);
    res.status(201).json({ exam: created });
  });

  app.put('/api/exams/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const examId = String(req.params.id);
    const existing = db.prepare('SELECT * FROM exams WHERE id = ?').get(examId) as
      | {
          id: string;
          status: 'draft' | 'published' | 'cancelled';
          starts_at: string;
          ends_at: string;
          duration_minutes: number;
          question_count: number;
          title: string;
          description: string;
          question_types_json: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'الاختبار غير موجود.' });
      return;
    }

    if (
      existing.status === 'published' &&
      Date.now() >= new Date(existing.starts_at).getTime()
    ) {
      res.status(400).json({
        error: 'لا يمكن تعديل الاختبار المنشور بعد حلول موعد بدايته.',
      });
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : existing.title;
    const description =
      typeof req.body?.description === 'string'
        ? req.body.description.trim()
        : existing.description;
    const startsAtRaw =
      typeof req.body?.startsAt === 'string' && req.body.startsAt.trim()
        ? req.body.startsAt.trim()
        : existing.starts_at;
    const durationMinutes =
      req.body?.durationMinutes !== undefined
        ? Math.max(1, Math.min(360, Number(req.body.durationMinutes) || existing.duration_minutes))
        : existing.duration_minutes;
    const questionCount =
      req.body?.questionCount !== undefined
        ? Math.max(1, Math.min(100, Number(req.body.questionCount) || existing.question_count))
        : existing.question_count;
    const endsAtRaw = typeof req.body?.endsAt === 'string' ? req.body.endsAt.trim() : '';

    const startMs = new Date(startsAtRaw).getTime();
    if (Number.isNaN(startMs)) {
      res.status(400).json({ error: 'تاريخ بدء الاختبار غير صالح.' });
      return;
    }
    const startsAt = new Date(startMs).toISOString();
    const defaultEndMs = startMs + durationMinutes * 60 * 1000;
    const parsedEndMs = endsAtRaw ? new Date(endsAtRaw).getTime() : defaultEndMs;
    const endsAt = new Date(
      !Number.isNaN(parsedEndMs) && parsedEndMs > startMs ? parsedEndMs : defaultEndMs
    ).toISOString();

    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : null;
    const now = new Date().toISOString();

    runInTransaction(() => {
      let typesJson = existing.question_types_json;
      if (rawQuestions) {
        const set = new Set<ExamQuestionType>();
        rawQuestions.forEach((q: Record<string, unknown>) => {
          if (q?.type === 'mcq' || q?.type === 'true_false' || q?.type === 'essay') set.add(q.type);
        });
        if (set.size > 0) typesJson = JSON.stringify(Array.from(set));

        db.prepare('DELETE FROM exam_questions WHERE exam_id = ?').run(examId);
        const insertQ = db.prepare(
          `INSERT INTO exam_questions (id, exam_id, question_order, type, prompt, options_json, correct_option_index, correct_boolean, model_answer, points)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        rawQuestions.forEach((q: Record<string, unknown>, idx: number) => {
          const qType: ExamQuestionType =
            q.type === 'mcq' || q.type === 'true_false' || q.type === 'essay' ? q.type : 'mcq';
          const prompt = typeof q.prompt === 'string' ? q.prompt.trim() : '';
          const options = Array.isArray(q.options) ? q.options.map(String) : [];
          const correctOpt =
            qType === 'mcq' && q.correctOptionIndex !== undefined && q.correctOptionIndex !== null
              ? Number(q.correctOptionIndex)
              : null;
          const correctBool =
            qType === 'true_false' ? (Boolean(q.correctBoolean) ? 1 : 0) : null;
          const modelAns =
            qType === 'essay' && typeof q.modelAnswer === 'string' ? q.modelAnswer.trim() : null;
          const pts = Math.max(1, Number(q.points) || 1);

          insertQ.run(
            `EQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            examId,
            idx + 1,
            qType,
            prompt,
            JSON.stringify(options),
            correctOpt,
            correctBool,
            modelAns,
            pts
          );
        });
      }

      db.prepare(
        `UPDATE exams
         SET title = ?, description = ?, starts_at = ?, ends_at = ?, duration_minutes = ?, question_count = ?, question_types_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(title, description, startsAt, endsAt, durationMinutes, questionCount, typesJson, now, examId);
    });

    const updated = listExamsForViewer(true).find((e) => e.id === examId);
    res.json({ exam: updated });
  });

  app.post('/api/exams/:id/publish', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const examId = String(req.params.id);
    const exam = db.prepare('SELECT id, question_count FROM exams WHERE id = ?').get(examId) as
      | { id: string; question_count: number }
      | undefined;
    if (!exam) {
      res.status(404).json({ error: 'الاختبار غير موجود.' });
      return;
    }

    const qCount = (
      db.prepare('SELECT COUNT(*) as c FROM exam_questions WHERE exam_id = ?').get(examId) as {
        c: number;
      }
    ).c;

    if (qCount === 0 || qCount !== exam.question_count) {
      res.status(400).json({
        error: `يجب إكمال عدد الأسئلة المطلوب (${exam.question_count}) قبل نشر الاختبار (المضاف حالياً: ${qCount}).`,
      });
      return;
    }

    db.prepare("UPDATE exams SET status = 'published', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      examId
    );
    res.json({ exam: listExamsForViewer(true).find((e) => e.id === examId) });
  });

  app.post('/api/exams/:id/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const examId = String(req.params.id);
    const result = db
      .prepare("UPDATE exams SET status = 'cancelled', updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), examId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'الاختبار غير موجود.' });
      return;
    }
    res.json({ exam: listExamsForViewer(true).find((e) => e.id === examId) });
  });

  app.delete('/api/exams/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const examId = String(req.params.id);
    const result = db.prepare('DELETE FROM exams WHERE id = ?').run(examId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'الاختبار غير موجود.' });
      return;
    }
    res.json({ ok: true });
  });

  // Student Exam Flow
  app.post('/api/exams/:id/start', (req: Request, res: Response) => {
    const examId = String(req.params.id);
    const studentName = typeof req.body?.studentName === 'string' ? req.body.studentName.trim() : '';
    const groupName = typeof req.body?.groupName === 'string' ? req.body.groupName.trim() : '';
    const rawStudentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
    const studentId = rawStudentId || (studentName && groupName ? `${studentName}::${groupName}` : '');

    if (studentName.length < 2 || (!groupName && rawStudentId.length < 2) || (groupName && groupName.length < 2)) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للطالب واسم المجموعة لبدء الاختبار.' });
      return;
    }

    const examRow = db.prepare('SELECT * FROM exams WHERE id = ?').get(examId) as
      | {
          id: string;
          status: 'draft' | 'published' | 'cancelled';
          starts_at: string;
          ends_at: string;
          duration_minutes: number;
          question_count: number;
          title: string;
          description: string;
          question_types_json: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!examRow || examRow.status !== 'published') {
      res.status(404).json({ error: 'هذا الاختبار غير متاح.' });
      return;
    }

    const existingAttempt = db
      .prepare('SELECT * FROM exam_attempts WHERE exam_id = ? AND student_id = ? ORDER BY started_at DESC LIMIT 1')
      .get(examId, studentId) as
      | { id: string; status: string; started_at: string }
      | undefined;

    if (existingAttempt) {
      if (existingAttempt.status !== 'in_progress') {
        res.json(getAttemptDetails(existingAttempt.id, false));
        return;
      }

      const startedMs = new Date(existingAttempt.started_at).getTime();
      const effectiveDeadline = Math.min(
        startedMs + examRow.duration_minutes * 60 * 1000,
        new Date(examRow.ends_at).getTime()
      );
      if (Date.now() >= effectiveDeadline) {
        finalizeExamAttempt(existingAttempt.id);
      }
      res.json(getAttemptDetails(existingAttempt.id, false));
      return;
    }

    const phase = computeExamPhase(examRow);
    if (phase === 'upcoming') {
      res.status(403).json({ error: 'لم يحن موعد بدء الاختبار بعد.' });
      return;
    }
    if (phase === 'ended') {
      res.status(403).json({ error: 'انتهى وقت هذا الاختبار ولم يعد متاحاً للبدء.' });
      return;
    }

    const attemptId = `ATT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    const maxScore = (
      db
        .prepare('SELECT SUM(points) as s FROM exam_questions WHERE exam_id = ?')
        .get(examId) as { s: number | null }
    ).s ?? 0;

    runInTransaction(() => {
      db.prepare(
        `INSERT INTO exam_attempts (id, exam_id, student_name, group_name, student_id, started_at, status, max_score)
         VALUES (?, ?, ?, ?, ?, ?, 'in_progress', ?)`
      ).run(attemptId, examId, studentName, groupName, studentId, now, maxScore);

      // Ensure student is tracked in students table for participation visibility
      const knownStudent = db
        .prepare('SELECT id FROM students WHERE id = ? OR (name = ? AND circle = ?)')
        .get(studentId, studentName, groupName || 'الطلاب المسجلون');
      if (!knownStudent) {
        db.prepare(
          `INSERT INTO students (id, name, circle, memorized_count, average_accuracy, last_active, status)
           VALUES (?, ?, ?, 0, 0, 'الآن', 'منتظم')`
        ).run(studentId, studentName, groupName || 'الطلاب المسجلون');
      }
    });

    res.status(201).json(getAttemptDetails(attemptId, false));
  });

  app.get('/api/exams/:examId/attempts/lookup', (req: Request, res: Response) => {
    const examId = String(req.params.examId);
    const rawStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
    const studentName = typeof req.query.studentName === 'string' ? req.query.studentName.trim() : '';
    const groupName = typeof req.query.groupName === 'string' ? req.query.groupName.trim() : '';
    const lookupId = rawStudentId || (studentName && groupName ? `${studentName}::${groupName}` : '');

    if (!lookupId) {
      res.json({ attempt: null });
      return;
    }
    const row = db
      .prepare('SELECT id FROM exam_attempts WHERE exam_id = ? AND student_id = ? ORDER BY started_at DESC LIMIT 1')
      .get(examId, lookupId) as { id: string } | undefined;

    if (!row) {
      res.json({ attempt: null });
      return;
    }
    res.json(getAttemptDetails(row.id, false));
  });

  app.put('/api/exams/:examId/attempts/:attemptId/progress', (req: Request, res: Response) => {
    const examId = String(req.params.examId);
    const attemptId = String(req.params.attemptId);
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];

    const details = getAttemptDetails(attemptId, false);
    if (!details || details.attempt.examId !== examId) {
      res.status(404).json({ error: 'المحاولة غير موجودة.' });
      return;
    }

    if (details.attempt.status !== 'in_progress') {
      res.json(details);
      return;
    }

    runInTransaction(() => {
      const upsert = db.prepare(
        `INSERT INTO exam_answers (id, attempt_id, question_id, answer_text, selected_option_index, selected_boolean)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(attempt_id, question_id) DO UPDATE SET
           answer_text = excluded.answer_text,
           selected_option_index = excluded.selected_option_index,
           selected_boolean = excluded.selected_boolean`
      );

      for (const item of answers) {
        const qId = typeof item?.questionId === 'string' ? item.questionId : '';
        if (!qId) continue;
        const ansText = typeof item.answerText === 'string' ? item.answerText : null;
        const selOpt =
          item.selectedOptionIndex !== undefined && item.selectedOptionIndex !== null
            ? Number(item.selectedOptionIndex)
            : null;
        const selBool =
          item.selectedBoolean !== undefined && item.selectedBoolean !== null
            ? Boolean(item.selectedBoolean)
              ? 1
              : 0
            : null;

        upsert.run(crypto.randomUUID(), attemptId, qId, ansText, selOpt, selBool);
      }
    });

    // If time ran out while saving, auto-finalize
    const refreshed = getAttemptDetails(attemptId, false);
    if (refreshed && (refreshed.attempt.remainingSeconds ?? 0) <= 0) {
      finalizeExamAttempt(attemptId);
      res.json(getAttemptDetails(attemptId, false));
      return;
    }

    res.json(refreshed);
  });

  app.post('/api/exams/:examId/attempts/:attemptId/submit', (req: Request, res: Response) => {
    const examId = String(req.params.examId);
    const attemptId = String(req.params.attemptId);
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];

    const details = getAttemptDetails(attemptId, false);
    if (!details || details.attempt.examId !== examId) {
      res.status(404).json({ error: 'المحاولة غير موجودة.' });
      return;
    }

    if (details.attempt.status === 'in_progress' && answers.length > 0) {
      runInTransaction(() => {
        const upsert = db.prepare(
          `INSERT INTO exam_answers (id, attempt_id, question_id, answer_text, selected_option_index, selected_boolean)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(attempt_id, question_id) DO UPDATE SET
             answer_text = excluded.answer_text,
             selected_option_index = excluded.selected_option_index,
             selected_boolean = excluded.selected_boolean`
        );
        for (const item of answers) {
          const qId = typeof item?.questionId === 'string' ? item.questionId : '';
          if (!qId) continue;
          const ansText = typeof item.answerText === 'string' ? item.answerText : null;
          const selOpt =
            item.selectedOptionIndex !== undefined && item.selectedOptionIndex !== null
              ? Number(item.selectedOptionIndex)
              : null;
          const selBool =
            item.selectedBoolean !== undefined && item.selectedBoolean !== null
              ? Boolean(item.selectedBoolean)
                ? 1
                : 0
              : null;
          upsert.run(crypto.randomUUID(), attemptId, qId, ansText, selOpt, selBool);
        }
      });
    }

    finalizeExamAttempt(attemptId);
    res.json(getAttemptDetails(attemptId, false));
  });

  // Supervisor Exam Results & Essay Grading
  app.get('/api/exams/:id/results', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const examId = String(req.params.id);
    const exam = listExamsForViewer(true).find((e) => e.id === examId);
    if (!exam) {
      res.status(404).json({ error: 'الاختبار غير موجود.' });
      return;
    }

    const attemptRows = db
      .prepare('SELECT id FROM exam_attempts WHERE exam_id = ? ORDER BY started_at DESC')
      .all(examId) as unknown as Array<{ id: string }>;

    const attempts = attemptRows
      .map((r) => getAttemptDetails(r.id, true)?.attempt)
      .filter((a): a is NonNullable<typeof a> => Boolean(a));

    const allStudents = listStudents();
    const takenIds = new Set(attempts.map((a) => a.studentId));
    const takenNames = new Set(attempts.map((a) => a.studentName.trim()));
    const notTakenStudents = allStudents.filter(
      (s) => !takenIds.has(s.id) && !takenNames.has(s.name.trim())
    );

    const completed = attempts.filter((a) => a.status !== 'in_progress');
    const avgScore =
      completed.length > 0
        ? Math.round(
            (completed.reduce(
              (acc, a) => acc + (a.maxScore > 0 ? (a.totalScore / a.maxScore) * 100 : 0),
              0
            ) /
              completed.length) *
              10
          ) / 10
        : 0;
    const highestPct =
      completed.length > 0
        ? Math.max(
            ...completed.map((a) =>
              a.maxScore > 0 ? Math.round((a.totalScore / a.maxScore) * 100) : 0
            )
          )
        : 0;

    res.json({
      exam,
      attempts,
      notTakenStudents,
      stats: {
        totalAttempts: attempts.length,
        submittedCount: completed.length,
        gradedCount: attempts.filter((a) => a.status === 'graded').length,
        pendingGradingCount: attempts.filter((a) => a.status === 'submitted').length,
        notTakenCount: notTakenStudents.length,
        averagePercentage: avgScore,
        highestPercentage: highestPct,
      },
    });
  });

  app.put(
    '/api/exams/:examId/attempts/:attemptId/grade',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const examId = String(req.params.examId);
      const attemptId = String(req.params.attemptId);
      const grades = Array.isArray(req.body?.grades) ? req.body.grades : [];

      const details = getAttemptDetails(attemptId, true);
      if (!details || details.attempt.examId !== examId) {
        res.status(404).json({ error: 'المحاولة غير موجودة.' });
        return;
      }

      const questionMap = new Map(details.questions.map((q) => [q.id, q]));

      runInTransaction(() => {
        for (const item of grades) {
          const qId = typeof item?.questionId === 'string' ? item.questionId : '';
          const q = questionMap.get(qId);
          if (!q) continue;

          const earned = Math.min(q.points, Math.max(0, Number(item.earnedPoints) || 0));
          const feedback =
            typeof item.supervisorFeedback === 'string' ? item.supervisorFeedback.trim() : null;

          db.prepare(
            `UPDATE exam_answers
             SET earned_points = ?, is_correct = ?, supervisor_feedback = ?
             WHERE attempt_id = ? AND question_id = ?`
          ).run(earned, earned > 0 ? 1 : 0, feedback, attemptId, qId);
        }
      });

      const updatedAttempt = finalizeExamAttempt(attemptId);
      res.json({ attempt: updatedAttempt });
    }
  );

  // ==========================================
  // Frontend Serving (Vite Dev / Production Dist)
  // ==========================================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aqidah platform server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
