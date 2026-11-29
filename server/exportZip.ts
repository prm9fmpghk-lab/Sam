import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { db } from './db.ts';

const ROOT_DIR_NAME = 'aqidah-hadith-project';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.aistudio',
  '.cache',
  '.vite',
]);

const EXCLUDED_FILE_NAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  '.DS_Store',
  'aqidah.db-wal',
  'aqidah.db-shm',
]);

const STORE_ONLY_EXTS = new Set([
  '.mp3',
  '.m4a',
  '.ogg',
  '.webm',
  '.aac',
  '.opus',
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.zip',
  '.gz',
  '.woff2',
]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { time: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const time = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { time, dosDate };
}

interface ZipEntryInput {
  archivePath: string;
  content: Buffer;
  mtime: Date;
}

function collectProjectEntries(projectRoot: string): ZipEntryInput[] {
  // Flush SQLite WAL so data/aqidah.db includes all latest updates
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Non-fatal if another reader holds a lock
  }

  const entries: ZipEntryInput[] = [];

  const walk = (currentDir: string, relPrefix: string) => {
    const dirItems = fs.readdirSync(currentDir, { withFileTypes: true });
    dirItems.sort((a, b) => a.name.localeCompare(b.name));

    for (const item of dirItems) {
      const name = item.name;
      const fullPath = path.join(currentDir, name);
      const relPath = relPrefix ? `${relPrefix}/${name}` : name;

      if (item.isDirectory()) {
        if (EXCLUDED_DIRS.has(name)) continue;
        walk(fullPath, relPath);
        continue;
      }

      if (!item.isFile()) continue;
      if (EXCLUDED_FILE_NAMES.has(name)) continue;
      if (name.startsWith('.env.') && name !== '.env.example') continue;
      if (name.toLowerCase().endsWith('.zip')) continue;

      const stat = fs.statSync(fullPath);
      entries.push({
        archivePath: `${ROOT_DIR_NAME}/${relPath}`,
        content: fs.readFileSync(fullPath),
        mtime: stat.mtime,
      });
    }
  };

  walk(projectRoot, '');

  const readmeContent = [
    'منصة أحاديث العقيدة المعتمدة — نسخة المشروع الكاملة',
    '================================================',
    '',
    'محتويات هذه الحزمة:',
    '- الكود المصدري الكامل للواجهة والخادم (src/ و server/ و server.ts)',
    '- قاعدة البيانات الكاملة بآخر التحديثات (data/aqidah.db) مع جميع الأبواب (83 باباً) والأحاديث (109 أحاديث)',
    '- جميع المقاطع الصوتية المفصلة للقراء (data/audio/)',
    '- ملفات الإعداد والاعتمادات (package.json و vite.config.ts و .env.example)',
    '',
    'طريقة التشغيل محلياً (يتطلب Node.js الإصدار 22 أو أحدث):',
    '1. فك ضغط الملف وافتح المجلد في الطرفية (Terminal).',
    '2. نفّذ الأمر: npm install',
    '3. (اختياري) انسخ .env.example إلى .env وعدّل المتغيرات حسب الحاجة.',
    '4. للتشغيل التطويري: npm run dev',
    '5. للبناء الإنتاجي ثم التشغيل: npm run build ثم npm start',
    '6. افتح المتصفح على الرابط: http://localhost:3000',
    '',
  ].join('\r\n');

  entries.push({
    archivePath: `${ROOT_DIR_NAME}/README-SETUP.txt`,
    content: Buffer.from(readmeContent, 'utf8'),
    mtime: new Date(),
  });

  return entries;
}

export function buildProjectZipBuffer(projectRoot: string = process.cwd()): Buffer {
  const entries = collectProjectEntries(projectRoot);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.archivePath.replace(/\\/g, '/'), 'utf8');
    const raw = entry.content;
    const ext = path.extname(entry.archivePath).toLowerCase();
    const shouldCompress = raw.length > 64 && !STORE_ONLY_EXTS.has(ext);
    const compressed = shouldCompress ? zlib.deflateRawSync(raw, { level: 6 }) : raw;
    const useDeflate = shouldCompress && compressed.length < raw.length;
    const dataBuf = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;

    const crc = crc32(raw);
    const { time, dosDate } = toDosTimeDate(entry.mtime);
    const utf8Flag = 0x0800;

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Signature
    localHeader.writeUInt16LE(20, 4); // Version needed (2.0)
    localHeader.writeUInt16LE(utf8Flag, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8); // Compression method
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra length

    localParts.push(localHeader, nameBuf, dataBuf);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(utf8Flag, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk number start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // Signature
  eocd.writeUInt16LE(0, 4); // Disk number
  eocd.writeUInt16LE(0, 6); // Disk with central dir
  eocd.writeUInt16LE(entries.length, 8); // Entries on disk
  eocd.writeUInt16LE(entries.length, 10); // Total entries
  eocd.writeUInt32LE(centralSize, 12); // Central dir size
  eocd.writeUInt32LE(offset, 16); // Central dir offset
  eocd.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}
