import * as XLSX from 'xlsx';
import { toJpeg } from 'html-to-image';
import type {
  CircleAnalyticsRow,
  ExamAnalyticsRow,
  StudentAnalyticsRow,
  SupervisorAnalyticsOverview,
} from '../types';
import { toArabicDigits } from '../data/constants';

export interface AnalyticsExportContext {
  data: SupervisorAnalyticsOverview;
  filteredStudents: StudentAnalyticsRow[];
  selectedCircle: string;
  supervisorName: string;
  kpis: {
    studentCount: number;
    totalHadiths: number;
    avgMem: number;
    completionRate: number;
    completedCount: number;
    avgAccuracy: number;
    avgExamScore: number | null;
    totalExamAttempts: number;
    certCount: number;
  };
}

function sanitizeSpreadsheetCell(value: string | number): string | number {
  if (typeof value !== 'string') return value;
  const trimmed = value.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${value}`;
  }
  return value;
}

function formatIsoDateStamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatArabicReportDate(): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return formatIsoDateStamp();
  }
}

function setRtlSheet(ws: XLSX.WorkSheet, colWidths: number[]) {
  ws['!cols'] = colWidths.map((wch) => ({ wch }));
  ws['!views'] = [{ RTL: true }];
}

export function exportAnalyticsToExcel(ctx: AnalyticsExportContext): string {
  const { data, filteredStudents, selectedCircle, supervisorName, kpis } = ctx;
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };

  const scopeLabel =
    selectedCircle === 'all' ? 'جميع الحلقات والمجموعات' : selectedCircle;
  const reportDate = formatArabicReportDate();

  // Sheet 1: Executive Summary
  const summaryRows: Array<Array<string | number>> = [
    ['منصة أحاديث العقيدة — تقرير إحصائيات أداء الطلاب لجهات الاعتماد'],
    ['تاريخ إصدار التقرير', reportDate],
    ['نطاق التقرير', scopeLabel],
    ['المشرف المُصدِر', supervisorName],
    [],
    ['المؤشر الأكاديمي', 'القيمة', 'التفاصيل'],
    [
      'إجمالي الطلاب المشمولين',
      kpis.studentCount,
      `ضمن ${selectedCircle === 'all' ? data.circleBreakdown.length : 1} حلقة / مجموعة`,
    ],
    [
      'إجمالي أحاديث المقرر المعتمد',
      kpis.totalHadiths,
      `موزعة على ${data.summary.totalChapters} باباً`,
    ],
    [
      'نسبة إنجاز الأحاديث المحفوظة',
      `${kpis.completionRate}%`,
      `متوسط ${kpis.avgMem} حديثاً لكل طالب · أتمّ المقرر ${kpis.completedCount} طلاب`,
    ],
    [
      'متوسط درجات الاختبارات',
      kpis.avgExamScore !== null ? `${kpis.avgExamScore}%` : 'لا توجد محاولات مكتملة',
      kpis.totalExamAttempts > 0
        ? `من ${kpis.totalExamAttempts} محاولة مكتملة · أعلى درجة ${data.summary.highestExamScore ?? '—'}%`
        : `إجمالي الاختبارات المنشأة: ${data.summary.totalExams}`,
    ],
    [
      'متوسط دقة التسميع والإتقان',
      `${kpis.avgAccuracy}%`,
      `معتمد: ${data.summary.approvedRecitationsCount} · قيد المراجعة: ${data.summary.pendingRecitationsCount}`,
    ],
    [
      'الشهادات المعتمدة',
      kpis.certCount,
      'صادرة وموثقة في بوابة التحقق',
    ],
  ].map((row) => row.map(sanitizeSpreadsheetCell));

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  setRtlSheet(wsSummary, [32, 24, 44]);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'ملخص المؤشرات');

  // Sheet 2: Student Progress
  const studentHeader = [
    'الرقم المرجعي',
    'اسم الطالب',
    'الحلقة / المجموعة',
    'الأحاديث المحفوظة',
    'إجمالي المقرر',
    'نسبة الإنجاز (%)',
    'دقة التسميع (%)',
    'متوسط الاختبارات (%)',
    'عدد الاختبارات',
    'التصنيف',
    'شهادة معتمدة',
    'آخر نشاط',
  ];
  const studentDataRows = filteredStudents.map((s) =>
    [
      s.id,
      s.name,
      s.circle,
      s.memorizedCount,
      kpis.totalHadiths,
      s.completionRate,
      s.averageAccuracy,
      s.examAverage !== null ? s.examAverage : '—',
      s.examCount,
      s.status,
      s.hasCertificate ? 'نعم' : 'لا',
      s.lastActive,
    ].map(sanitizeSpreadsheetCell)
  );
  const wsStudents = XLSX.utils.aoa_to_sheet([studentHeader, ...studentDataRows]);
  setRtlSheet(wsStudents, [16, 28, 30, 16, 14, 16, 15, 18, 14, 12, 14, 16]);
  XLSX.utils.book_append_sheet(wb, wsStudents, 'تقدم الطلاب');

  // Sheet 3: Circle Comparison
  const circlesPool: CircleAnalyticsRow[] =
    selectedCircle === 'all'
      ? data.circleBreakdown
      : data.circleBreakdown.filter((c) => c.circle === selectedCircle);

  const circleHeader = [
    'الحلقة / المجموعة',
    'عدد الطلاب',
    'متوسط الأحاديث المحفوظة',
    'متوسط نسبة الإنجاز (%)',
    'متوسط دقة التسميع (%)',
    'متوسط درجات الاختبارات (%)',
  ];
  const circleDataRows = circlesPool.map((c) =>
    [
      c.circle,
      c.studentCount,
      c.avgMemorizedCount,
      c.avgCompletionRate,
      c.avgAccuracy,
      c.avgExamScore !== null ? c.avgExamScore : '—',
    ].map(sanitizeSpreadsheetCell)
  );
  const wsCircles = XLSX.utils.aoa_to_sheet([circleHeader, ...circleDataRows]);
  setRtlSheet(wsCircles, [34, 14, 22, 20, 20, 22]);
  XLSX.utils.book_append_sheet(wb, wsCircles, 'أداء الحلقات');

  // Sheet 4: Exam Results
  const examHeader = [
    'عنوان الاختبار',
    'الحالة',
    'عدد المحاولات',
    'المصححة',
    'متوسط الدرجة (%)',
    'أعلى درجة (%)',
    'أدنى درجة (%)',
  ];
  const examStatusAr = (st: ExamAnalyticsRow['status']) =>
    st === 'published' ? 'منشور' : st === 'draft' ? 'مسودة' : 'ملغى';

  const examDataRows =
    data.examPerformance.length > 0
      ? data.examPerformance.map((ex) =>
          [
            ex.title,
            examStatusAr(ex.status),
            ex.attemptCount,
            ex.gradedCount,
            ex.averageScore,
            ex.highestScore,
            ex.lowestScore,
          ].map(sanitizeSpreadsheetCell)
        )
      : [['لا توجد محاولات اختبارات مكتملة حتى تاريخ التقرير', '', '', '', '', '', '']];

  const wsExams = XLSX.utils.aoa_to_sheet([examHeader, ...examDataRows]);
  setRtlSheet(wsExams, [32, 12, 14, 12, 16, 14, 14]);
  XLSX.utils.book_append_sheet(wb, wsExams, 'نتائج الاختبارات');

  const fileName = `تقرير_أداء_الطلاب_${formatIsoDateStamp()}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

// --- Safe DOM Helpers for Crisp Arabic RTL A4 PDF Rendering ---
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration> = {},
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function createA4PageShell(pageNum: number, totalPages: number, reportDate: string): {
  page: HTMLDivElement;
  body: HTMLDivElement;
} {
  const page = el('div', {
    width: '794px',
    height: '1123px',
    backgroundColor: '#ffffff',
    color: '#1d1c16',
    direction: 'rtl',
    fontFamily: '"IBM Plex Sans Arabic", "Amiri", "Tahoma", sans-serif',
    boxSizing: 'border-box',
    padding: '38px 42px 30px 42px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    position: 'relative',
  });

  const body = el('div', {
    display: 'flex',
    flexDirection: 'column',
    gap: '18px',
    flex: '1',
  });

  const footer = el('div', {
    borderTop: '1px solid #ded9d1',
    paddingTop: '10px',
    marginTop: '14px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '11px',
    color: '#5a635e',
  });

  footer.appendChild(
    el('span', {}, 'منصة أحاديث العقيدة · تقرير رسمي معتمد لمتابعة الأداء الأكاديمي')
  );
  footer.appendChild(
    el(
      'span',
      { fontWeight: '600', color: '#003728' },
      `${reportDate} · صفحة ${toArabicDigits(pageNum)} من ${toArabicDigits(totalPages)}`
    )
  );

  page.appendChild(body);
  page.appendChild(footer);
  return { page, body };
}

function createSectionTitle(title: string, subtitle?: string): HTMLDivElement {
  const wrap = el('div', {
    borderBottom: '1.5px solid #e7e2d9',
    paddingBottom: '6px',
    marginBottom: '6px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  });
  wrap.appendChild(
    el('h2', { margin: '0', fontSize: '15px', fontWeight: '700', color: '#003728' }, title)
  );
  if (subtitle) {
    wrap.appendChild(el('span', { fontSize: '11px', color: '#5a635e' }, subtitle));
  }
  return wrap;
}

function createStyledTable(
  headers: string[],
  rows: string[][],
  colAligns?: Array<'right' | 'center' | 'left'>
): HTMLTableElement {
  const table = el('table', {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '11.5px',
    lineHeight: '1.5',
  });

  const thead = document.createElement('thead');
  const headerRow = el('tr', { backgroundColor: '#f2ede4' });
  headers.forEach((h, idx) => {
    const th = el(
      'th',
      {
        padding: '8px 9px',
        textAlign: colAligns?.[idx] || 'right',
        fontWeight: '700',
        color: '#003728',
        borderBottom: '1.5px solid #bfc9c2',
        whiteSpace: 'nowrap',
      },
      h
    );
    headerRow.appendChild(th);
  });
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  rows.forEach((cells, rIdx) => {
    const tr = el('tr', {
      backgroundColor: rIdx % 2 === 1 ? '#faf7f2' : '#ffffff',
    });
    cells.forEach((cellText, cIdx) => {
      const td = el(
        'td',
        {
          padding: '7.5px 9px',
          textAlign: colAligns?.[cIdx] || 'right',
          color: cIdx === 0 ? '#003728' : '#2d3330',
          fontWeight: cIdx === 0 ? '600' : '400',
          borderBottom: '1px solid #ece8df',
        },
        cellText
      );
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  return table;
}

async function capturePageJpeg(pageEl: HTMLElement): Promise<string> {
  try {
    return await toJpeg(pageEl, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      quality: 0.94,
      cacheBust: true,
    });
  } catch {
    // Fallback if external font stylesheet blocks CORS CSSRules reading
    return await toJpeg(pageEl, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      quality: 0.94,
      skipFonts: true,
    });
  }
}

function dataUrlToBytes(dataUrl: string): Uint8Array<ArrayBuffer> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  let i = 2;
  while (i < bytes.length - 8) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    while (i < bytes.length && bytes[i] === 0xff) i++;
    if (i >= bytes.length) break;
    const marker = bytes[i++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (i + 1 >= bytes.length) break;
    const segLen = (bytes[i] << 8) | bytes[i + 1];
    if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && i + 6 < bytes.length) {
      const height = (bytes[i + 3] << 8) | bytes[i + 4];
      const width = (bytes[i + 5] << 8) | bytes[i + 6];
      return { width, height };
    }
    i += segLen;
  }
  return { width: 1588, height: 2246 };
}

function buildA4PdfFromJpegs(
  pages: Array<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }>
): Blob {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  let offset = 0;

  const pushText = (text: string) => {
    const encoded = encoder.encode(text);
    chunks.push(encoded);
    offset += encoded.length;
  };

  const pushBytes = (data: Uint8Array<ArrayBuffer>) => {
    chunks.push(data);
    offset += data.length;
  };

  // A4 portrait dimensions in PDF points (210mm x 297mm)
  const pageW = '595.28';
  const pageH = '841.89';
  const pageCount = pages.length;
  const totalObjects = 2 + pageCount * 3;
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  pushText('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // 1: Catalog
  offsets[1] = offset;
  pushText('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  const pageObjNums = pages.map((_, idx) => 3 + idx * 3);
  offsets[2] = offset;
  pushText(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`
  );

  // Per-page objects: Page, Content stream, Image XObject
  pages.forEach((img, idx) => {
    const pageObj = 3 + idx * 3;
    const contentObj = pageObj + 1;
    const imageObj = pageObj + 2;
    const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;

    offsets[pageObj] = offset;
    pushText(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imageObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );

    offsets[contentObj] = offset;
    pushText(
      `${contentObj} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
    );

    offsets[imageObj] = offset;
    pushText(
      `${imageObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`
    );
    pushBytes(img.bytes);
    pushText('\nendstream\nendobj\n');
  });

  const xrefOffset = offset;
  pushText(`xref\n0 ${totalObjects + 1}\n`);
  pushText('0000000000 65535 f \n');
  for (let objNum = 1; objNum <= totalObjects; objNum++) {
    pushText(`${String(offsets[objNum]).padStart(10, '0')} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  return new Blob(chunks, { type: 'application/pdf' });
}

export async function exportAnalyticsToPdf(ctx: AnalyticsExportContext): Promise<string> {
  const { data, filteredStudents, selectedCircle, supervisorName, kpis } = ctx;
  const reportDate = formatArabicReportDate();
  const scopeLabel =
    selectedCircle === 'all' ? 'جميع الحلقات والمجموعات' : selectedCircle;

  const STUDENTS_PER_PAGE = 14;
  const studentChunks: StudentAnalyticsRow[][] = [];
  for (let i = 0; i < filteredStudents.length; i += STUDENTS_PER_PAGE) {
    studentChunks.push(filteredStudents.slice(i, i + STUDENTS_PER_PAGE));
  }
  const totalPages = 1 + Math.max(1, studentChunks.length);

  // Off-screen render host
  const host = el('div', {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    zIndex: '-1',
    pointerEvents: 'none',
  });
  document.body.appendChild(host);

  try {
    const pagesToRender: HTMLDivElement[] = [];

    // ==========================
    // PAGE 1: Executive Overview
    // ==========================
    const { page: p1, body: b1 } = createA4PageShell(1, totalPages, reportDate);

    // Institutional Banner
    const headerBox = el('div', {
      backgroundColor: '#003728',
      color: '#ffffff',
      borderRadius: '14px',
      padding: '22px 26px',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: '16px',
    });

    const headerRight = el('div', { display: 'flex', flexDirection: 'column', gap: '5px' });
    headerRight.appendChild(
      el(
        'span',
        { fontSize: '11px', color: '#fed796', fontWeight: '600' },
        'مجموعة الرسوخ التعليمية · مركز تأصيل · وثيقة تقارير الاعتماد'
      )
    );
    headerRight.appendChild(
      el(
        'h1',
        {
          margin: '0',
          fontSize: '21px',
          fontWeight: '700',
          fontFamily: '"Amiri", "IBM Plex Sans Arabic", serif',
          color: '#ffffff',
        },
        'تقرير إحصائيات أداء الطلاب والإنجاز الأكاديمي'
      )
    );
    headerRight.appendChild(
      el(
        'span',
        { fontSize: '12px', color: '#d2fae8' },
        `نطاق التقرير: ${scopeLabel} · المقرر المعتمد (${toArabicDigits(kpis.totalHadiths)} حديثاً)`
      )
    );

    const headerLeft = el('div', {
      textAlign: 'left',
      fontSize: '11px',
      color: '#d2fae8',
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      flexShrink: '0',
    });
    headerLeft.appendChild(el('span', { fontWeight: '700', color: '#ffffff' }, reportDate));
    headerLeft.appendChild(el('span', {}, `إعداد: ${supervisorName}`));

    headerBox.appendChild(headerRight);
    headerBox.appendChild(headerLeft);
    b1.appendChild(headerBox);

    // 4 Executive KPIs
    const kpiGrid = el('div', {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, 1fr)',
      gap: '12px',
    });

    const kpiItems = [
      {
        label: 'نسبة إنجاز الحفظ',
        value: `${toArabicDigits(kpis.completionRate)}٪`,
        sub: `متوسط ${toArabicDigits(Math.round(kpis.avgMem))} / ${toArabicDigits(kpis.totalHadiths)} حديثاً`,
      },
      {
        label: 'متوسط درجات الاختبارات',
        value: kpis.avgExamScore !== null ? `${toArabicDigits(kpis.avgExamScore)}٪` : '—',
        sub:
          kpis.totalExamAttempts > 0
            ? `من ${toArabicDigits(kpis.totalExamAttempts)} محاولة مكتملة`
            : 'لا توجد محاولات مكتملة بعد',
      },
      {
        label: 'متوسط دقة التسميع',
        value: `${toArabicDigits(kpis.avgAccuracy)}٪`,
        sub: `معتمد: ${toArabicDigits(data.summary.approvedRecitationsCount)} · قيد المراجعة: ${toArabicDigits(data.summary.pendingRecitationsCount)}`,
      },
      {
        label: 'الطلاب والشهادات',
        value: `${toArabicDigits(kpis.studentCount)}`,
        sub: `${toArabicDigits(kpis.completedCount)} أتمّوا المقرر · ${toArabicDigits(kpis.certCount)} شهادة`,
      },
    ];

    kpiItems.forEach((item) => {
      const card = el('div', {
        backgroundColor: '#f8f3ea',
        border: '1px solid #ded9d1',
        borderRadius: '10px',
        padding: '13px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '5px',
      });
      card.appendChild(
        el('span', { fontSize: '11px', fontWeight: '700', color: '#765a25' }, item.label)
      );
      card.appendChild(
        el('span', { fontSize: '23px', fontWeight: '700', color: '#003728' }, item.value)
      );
      card.appendChild(el('span', { fontSize: '10px', color: '#404944' }, item.sub));
      kpiGrid.appendChild(card);
    });
    b1.appendChild(kpiGrid);

    // Visual Progress Distribution Bar (Tier summary)
    const completedN = filteredStudents.filter((s) => s.completionRate >= 100).length;
    const advancedN = filteredStudents.filter(
      (s) => s.completionRate >= 50 && s.completionRate < 100
    ).length;
    const buildingN = filteredStudents.filter(
      (s) => s.completionRate > 0 && s.completionRate < 50
    ).length;
    const notStartedN = filteredStudents.filter((s) => s.completionRate === 0).length;
    const totalN = Math.max(1, filteredStudents.length);

    const tierBlock = el('div', { display: 'flex', flexDirection: 'column', gap: '8px' });
    tierBlock.appendChild(
      createSectionTitle('توزيع مستويات الإنجاز في حفظ المقرر', `${toArabicDigits(filteredStudents.length)} طالباً`)
    );

    const barTrack = el('div', {
      height: '14px',
      width: '100%',
      borderRadius: '7px',
      overflow: 'hidden',
      display: 'flex',
      backgroundColor: '#ece8df',
    });
    const segments = [
      { label: 'أتمّ المقرر (١٠٠٪)', count: completedN, color: '#0b503c' },
      { label: 'متقدم (٥٠–٩٩٪)', count: advancedN, color: '#b4832c' },
      { label: 'قيد البناء (١–٤٩٪)', count: buildingN, color: '#2b6953' },
      { label: 'لم يبدأ (٠٪)', count: notStartedN, color: '#94a3b8' },
    ];
    segments.forEach((seg) => {
      if (seg.count <= 0) return;
      const piece = el('div', {
        width: `${(seg.count / totalN) * 100}%`,
        height: '100%',
        backgroundColor: seg.color,
      });
      barTrack.appendChild(piece);
    });
    tierBlock.appendChild(barTrack);

    const tierLegend = el('div', {
      display: 'flex',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: '8px',
      fontSize: '11px',
      color: '#404944',
    });
    segments.forEach((seg) => {
      const pct = Math.round((seg.count / totalN) * 100);
      const item = el('span', { display: 'flex', alignItems: 'center', gap: '6px' });
      item.appendChild(
        el('span', {
          display: 'inline-block',
          width: '9px',
          height: '9px',
          borderRadius: '2px',
          backgroundColor: seg.color,
        })
      );
      item.appendChild(
        el(
          'span',
          {},
          `${seg.label}: ${toArabicDigits(seg.count)} (${toArabicDigits(pct)}٪)`
        )
      );
      tierLegend.appendChild(item);
    });
    tierBlock.appendChild(tierLegend);
    b1.appendChild(tierBlock);

    // Circle Comparison Section
    const circlesPool =
      selectedCircle === 'all'
        ? data.circleBreakdown
        : data.circleBreakdown.filter((c) => c.circle === selectedCircle);

    const circleBlock = el('div', { display: 'flex', flexDirection: 'column', gap: '4px' });
    circleBlock.appendChild(
      createSectionTitle(
        'مقارنة أداء الحلقات والمجموعات',
        `${toArabicDigits(circlesPool.length)} حلقة`
      )
    );
    if (circlesPool.length > 0) {
      circleBlock.appendChild(
        createStyledTable(
          ['الحلقة / المجموعة', 'الطلاب', 'متوسط المحفوظ', 'نسبة الإنجاز', 'دقة التسميع', 'الاختبارات'],
          circlesPool.slice(0, 8).map((c) => [
            c.circle,
            toArabicDigits(c.studentCount),
            `${toArabicDigits(Math.round(c.avgMemorizedCount))} حديثاً`,
            `${toArabicDigits(c.avgCompletionRate)}٪`,
            c.avgAccuracy > 0 ? `${toArabicDigits(c.avgAccuracy)}٪` : '—',
            c.avgExamScore !== null ? `${toArabicDigits(c.avgExamScore)}٪` : '—',
          ]),
          ['right', 'center', 'center', 'center', 'center', 'center']
        )
      );
    }
    b1.appendChild(circleBlock);

    // Exams Performance Section
    const examBlock = el('div', { display: 'flex', flexDirection: 'column', gap: '4px' });
    examBlock.appendChild(
      createSectionTitle(
        'ملخص نتائج الاختبارات المعتمدة',
        `${toArabicDigits(data.summary.totalExams)} اختبار مسجّل`
      )
    );
    if (data.examPerformance.length > 0) {
      examBlock.appendChild(
        createStyledTable(
          ['عنوان الاختبار', 'المحاولات', 'المصححة', 'المتوسط', 'أعلى درجة', 'أدنى درجة'],
          data.examPerformance.slice(0, 6).map((ex) => [
            ex.title,
            toArabicDigits(ex.attemptCount),
            toArabicDigits(ex.gradedCount),
            `${toArabicDigits(ex.averageScore)}٪`,
            `${toArabicDigits(ex.highestScore)}٪`,
            `${toArabicDigits(ex.lowestScore)}٪`,
          ]),
          ['right', 'center', 'center', 'center', 'center', 'center']
        )
      );
    } else {
      examBlock.appendChild(
        el(
          'div',
          {
            padding: '12px 14px',
            backgroundColor: '#f8f3ea',
            border: '1px dashed #bfc9c2',
            borderRadius: '8px',
            fontSize: '11.5px',
            color: '#404944',
          },
          'لم تُسجّل محاولات اختبارات مكتملة حتى تاريخ إصدار هذا التقرير. ستظهر نتائج الاختبارات ومتوسطاتها تلقائياً هنا فور تسليم الطلاب وتصحيحها.'
        )
      );
    }
    b1.appendChild(examBlock);

    host.appendChild(p1);
    pagesToRender.push(p1);

    // =========================================
    // PAGE 2+: Detailed Student Progress Tables
    // =========================================
    const effectiveChunks = studentChunks.length > 0 ? studentChunks : [[]];
    effectiveChunks.forEach((chunk, chunkIdx) => {
      const pageNum = chunkIdx + 2;
      const { page, body } = createA4PageShell(pageNum, totalPages, reportDate);

      const subHeader = el('div', {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '2px solid #003728',
        paddingBottom: '10px',
      });
      subHeader.appendChild(
        el(
          'div',
          { fontSize: '16px', fontWeight: '700', color: '#003728' },
          'سجل متابعة تقدم الطلاب التفصيلي'
        )
      );
      subHeader.appendChild(
        el(
          'div',
          { fontSize: '11px', color: '#765a25', fontWeight: '600' },
          `${scopeLabel} · ${toArabicDigits(filteredStudents.length)} طالباً`
        )
      );
      body.appendChild(subHeader);

      if (chunk.length === 0) {
        body.appendChild(
          el(
            'div',
            { padding: '24px', textAlign: 'center', color: '#5a635e', fontSize: '13px' },
            'لا توجد سجلات طلاب ضمن النطاق المحدد.'
          )
        );
      } else {
        body.appendChild(
          createStyledTable(
            ['#', 'اسم الطالب', 'الحلقة / المجموعة', 'المحفوظ', 'الإنجاز', 'الدقة', 'الاختبارات', 'التصنيف'],
            chunk.map((s, idx) => [
              toArabicDigits(chunkIdx * STUDENTS_PER_PAGE + idx + 1),
              s.name,
              s.circle,
              `${toArabicDigits(s.memorizedCount)} / ${toArabicDigits(kpis.totalHadiths)}`,
              `${toArabicDigits(s.completionRate)}٪`,
              s.averageAccuracy > 0 ? `${toArabicDigits(s.averageAccuracy)}٪` : '—',
              s.examAverage !== null ? `${toArabicDigits(s.examAverage)}٪` : '—',
              s.hasCertificate ? `${s.status} · مجاز` : s.status,
            ]),
            ['center', 'right', 'right', 'center', 'center', 'center', 'center', 'center']
          )
        );
      }

      // Accreditation signature footer on last page
      if (chunkIdx === effectiveChunks.length - 1) {
        const sigBox = el('div', {
          marginTop: 'auto',
          paddingTop: '18px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '24px',
        });

        const makeSig = (roleLabel: string, nameLabel: string) => {
          const box = el('div', {
            borderTop: '1px solid #bfc9c2',
            paddingTop: '8px',
            display: 'flex',
            flexDirection: 'column',
            gap: '3px',
          });
          box.appendChild(
            el('span', { fontSize: '11px', fontWeight: '700', color: '#003728' }, roleLabel)
          );
          box.appendChild(el('span', { fontSize: '11px', color: '#404944' }, nameLabel));
          return box;
        };

        sigBox.appendChild(makeSig('إعداد ومراجعة المشرف الأكاديمي', supervisorName));
        sigBox.appendChild(makeSig('اعتماد جهة التقييم والتوثيق', 'مجموعة الرسوخ التعليمية · مركز تأصيل'));
        body.appendChild(sigBox);
      }

      host.appendChild(page);
      pagesToRender.push(page);
    });

    // Wait a frame so fonts & layout settle completely
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const capturedPages: Array<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }> = [];
    for (let i = 0; i < pagesToRender.length; i++) {
      const jpegDataUrl = await capturePageJpeg(pagesToRender[i]);
      const bytes = dataUrlToBytes(jpegDataUrl);
      const { width, height } = readJpegDimensions(bytes);
      capturedPages.push({ bytes, width, height });
    }

    const pdfBlob = buildA4PdfFromJpegs(capturedPages);
    const fileName = `تقرير_أداء_الطلاب_${formatIsoDateStamp()}.pdf`;
    const downloadUrl = URL.createObjectURL(pdfBlob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    return fileName;
  } finally {
    document.body.removeChild(host);
  }
}
