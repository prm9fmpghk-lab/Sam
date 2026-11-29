import type { Chapter, Hadith } from '../src/types.ts';
import { PARTNER_LOGOS } from '../src/data/constants.ts';

function safeJsonForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildStandaloneHtml(chapters: Chapter[], hadiths: Hadith[]): string {
  const sortedChapters = [...chapters].sort(
    (a, b) => (a.sortOrder ?? a.id) - (b.sortOrder ?? b.id)
  );
  const sortedHadiths = [...hadiths].sort(
    (a, b) =>
      (a.sortOrder ?? a.displayNumber ?? a.id) - (b.sortOrder ?? b.displayNumber ?? b.id)
  );

  const payload = {
    generatedAt: new Date().toISOString(),
    logos: {
      rusookh: PARTNER_LOGOS.rusookh,
      ithra: PARTNER_LOGOS.ithra,
      taseel: PARTNER_LOGOS.taseel,
    },
    chapters: sortedChapters.map((c) => ({
      id: c.id,
      title: c.title,
      subtitle: c.subtitle,
      description: c.description,
      hadithRange: c.hadithRange,
      count: c.count,
    })),
    hadiths: sortedHadiths.map((h, idx) => ({
      id: h.id,
      num: h.displayNumber ?? idx + 1,
      chapterId: h.chapterId,
      title: h.title,
      narrator: h.narrator,
      source: h.source,
      matn: h.matn,
      benefit: h.benefit,
      blankKeywords: h.blankKeywords || [],
      grade: h.grade,
    })),
  };

  const embeddedData = safeJsonForInlineScript(payload);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>منظومة أحاديث العقيدة المعتمدة — نسخة HTML مستقلة</title>
  <meta name="description" content="نسخة HTML مستقلة تعمل بدون خادم لمنصة حفظ ومراجعة أحاديث العقيدة المعتمدة — مجموعة الرسوخ، إثراء المعرفة، مركز تأصيل." />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Noto+Kufi+Arabic:wght@500;700;800&family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #fbf9f5;
      --surface: #ffffff;
      --surface-low: #f5f3ef;
      --surface-high: #ebe8e1;
      --primary: #0b503c;
      --primary-hover: #083d2e;
      --on-primary: #ffffff;
      --secondary: #9a6e1e;
      --secondary-soft: #f5e6c4;
      --text: #1c2420;
      --muted: #54615a;
      --border: rgba(11, 80, 60, 0.14);
      --shadow: 0 8px 26px rgba(11, 80, 60, 0.06);
      --danger: #b42318;
      --success: #0b6e4f;
    }
    html.dark {
      --bg: #101915;
      --surface: #17231e;
      --surface-low: #1d2c26;
      --surface-high: #263932;
      --primary: #57cfa5;
      --primary-hover: #72dfb9;
      --on-primary: #0a2018;
      --secondary: #e2be74;
      --secondary-soft: rgba(226, 190, 116, 0.16);
      --text: #eef3f0;
      --muted: #a9bbb2;
      --border: rgba(147, 220, 192, 0.16);
      --shadow: 0 10px 30px rgba(0, 0, 0, 0.32);
      --danger: #f97066;
      --success: #57cfa5;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Readex Pro', 'Segoe UI', Tahoma, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      line-height: 1.7;
      transition: background-color 0.2s ease, color 0.2s ease;
    }
    .font-headline { font-family: 'Noto Kufi Arabic', 'Readex Pro', sans-serif; }
    .font-matn { font-family: 'Amiri', 'Traditional Arabic', Georgia, serif; }
    a { color: inherit; text-decoration: none; }
    button, input, select { font-family: inherit; color: inherit; }

    /* Header */
    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .topbar-inner {
      max-width: 1240px;
      margin: 0 auto;
      padding: 0 16px;
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .brand-badge {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: var(--primary);
      color: var(--on-primary);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 18px;
      flex-shrink: 0;
    }
    .brand-title {
      font-size: 15px;
      font-weight: 800;
      color: var(--primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .brand-sub {
      font-size: 11px;
      color: var(--muted);
      white-space: nowrap;
    }
    .logos {
      display: none;
      align-items: center;
      gap: 6px;
      padding-right: 12px;
      border-right: 1px solid var(--border);
    }
    @media (min-width: 1024px) { .logos { display: flex; } }
    .logo-tile {
      width: 38px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: #f7f4ec;
      padding: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .logo-tile img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .nav-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
      background: var(--surface-low);
      padding: 4px;
      border-radius: 12px;
      border: 1px solid var(--border);
    }
    .nav-btn {
      border: none;
      background: transparent;
      padding: 6px 12px;
      border-radius: 9px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.18s ease;
    }
    .nav-btn.active {
      background: var(--primary);
      color: var(--on-primary);
      box-shadow: 0 2px 8px rgba(11, 80, 60, 0.22);
    }
    .nav-btn:hover:not(.active) { color: var(--primary); }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .progress-chip {
      font-size: 12px;
      font-weight: 700;
      padding: 6px 10px;
      border-radius: 9px;
      background: var(--secondary-soft);
      color: var(--secondary);
      white-space: nowrap;
    }
    .icon-btn {
      height: 36px;
      padding: 0 11px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface-low);
      color: var(--primary);
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      transition: background 0.15s ease;
    }
    .icon-btn:hover { background: var(--surface-high); }

    /* Layout */
    .container {
      max-width: 1240px;
      width: 100%;
      margin: 0 auto;
      padding: 20px 16px 40px;
      flex: 1;
    }
    .progress-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 18px 20px;
      box-shadow: var(--shadow);
      margin-bottom: 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .progress-bar-wrap {
      flex: 1;
      min-width: 240px;
    }
    .progress-bar-track {
      height: 9px;
      border-radius: 999px;
      background: var(--surface-high);
      overflow: hidden;
      margin-top: 8px;
    }
    .progress-bar-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--primary), var(--secondary));
      transition: width 0.3s ease;
    }

    .grid-layout {
      display: grid;
      grid-template-columns: 1fr;
      gap: 20px;
      align-items: start;
    }
    @media (min-width: 960px) {
      .grid-layout { grid-template-columns: 340px 1fr; }
    }

    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    .panel-head {
      padding: 14px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--surface-low);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .search-input {
      width: 100%;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 13px;
      outline: none;
    }
    .search-input:focus { border-color: var(--primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 20%, transparent); }

    .chapter-list {
      max-height: 68vh;
      overflow-y: auto;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .chapter-item {
      width: 100%;
      text-align: right;
      border: 1px solid transparent;
      background: transparent;
      border-radius: 12px;
      padding: 10px 12px;
      cursor: pointer;
      transition: all 0.15s ease;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .chapter-item:hover { background: var(--surface-low); }
    .chapter-item.active {
      background: var(--primary);
      color: var(--on-primary);
    }
    .chapter-item.active .ch-meta { color: color-mix(in srgb, var(--on-primary) 80%, transparent); }
    .ch-title { font-size: 13px; font-weight: 700; line-height: 1.45; }
    .ch-meta { font-size: 11px; color: var(--muted); margin-top: 2px; }
    .ch-badge {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 7px;
      background: var(--surface-high);
      color: var(--primary);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .chapter-item.active .ch-badge {
      background: rgba(255,255,255,0.2);
      color: var(--on-primary);
    }

    /* Hadith Detail Card */
    .hadith-card {
      padding: 22px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .hadith-top-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }
    .chapter-kicker {
      font-size: 12px;
      font-weight: 700;
      color: var(--secondary);
    }
    .hadith-title {
      font-size: 20px;
      font-weight: 800;
      color: var(--primary);
      margin-top: 4px;
      line-height: 1.4;
    }
    .quick-nav {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .btn {
      border: 1px solid var(--border);
      background: var(--surface-low);
      color: var(--primary);
      padding: 8px 13px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      transition: all 0.15s ease;
    }
    .btn:hover:not(:disabled) { background: var(--surface-high); }
    .btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .btn-primary {
      background: var(--primary);
      color: var(--on-primary);
      border-color: var(--primary);
    }
    .btn-primary:hover:not(:disabled) { background: var(--primary-hover); }
    .btn-gold {
      background: var(--secondary-soft);
      color: var(--secondary);
      border-color: color-mix(in srgb, var(--secondary) 30%, transparent);
    }

    .toolbar-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .tool-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .meta-box {
      background: var(--surface-low);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px 15px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
    }
    .matn-box {
      background: var(--bg);
      border: 1.5px solid var(--border);
      border-radius: 16px;
      padding: 24px 22px;
      line-height: 2.25;
      color: var(--text);
      font-weight: 700;
    }
    .takhrij-end {
      color: var(--secondary);
      font-weight: 700;
      white-space: nowrap;
    }
    .blank-word {
      display: inline-block;
      min-width: 68px;
      text-align: center;
      padding: 0 8px;
      margin: 0 2px;
      border-radius: 8px;
      border: 1.5px dashed var(--secondary);
      background: var(--secondary-soft);
      color: transparent;
      cursor: pointer;
      user-select: none;
      transition: all 0.18s ease;
    }
    .blank-word.revealed {
      color: var(--primary);
      border-style: solid;
      border-color: var(--primary);
      background: color-mix(in srgb, var(--primary) 12%, transparent);
    }
    .benefit-box {
      background: color-mix(in srgb, var(--primary) 6%, var(--surface));
      border-right: 4px solid var(--secondary);
      border-radius: 12px;
      padding: 14px 16px;
      font-size: 14px;
    }
    .benefit-label {
      font-size: 12px;
      font-weight: 800;
      color: var(--secondary);
      display: block;
      margin-bottom: 4px;
    }

    .chapter-hadiths-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .hadith-pill {
      border: 1px solid var(--border);
      background: var(--surface-low);
      color: var(--text);
      padding: 5px 11px;
      border-radius: 9px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .hadith-pill.active {
      background: var(--primary);
      color: var(--on-primary);
      border-color: var(--primary);
    }
    .hadith-pill.done::after { content: ' ✓'; color: var(--secondary); }
    .hadith-pill.active.done::after { color: var(--on-primary); }

    .bottom-nav {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }
    .nav-card-btn {
      text-align: right;
      border: 1px solid var(--border);
      background: var(--surface-low);
      border-radius: 12px;
      padding: 12px 14px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .nav-card-btn:hover:not(:disabled) {
      border-color: var(--primary);
      background: var(--surface-high);
    }
    .nav-card-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .nav-card-btn.next { text-align: left; }
    .nav-card-kicker { font-size: 11px; font-weight: 700; color: var(--secondary); display: block; }
    .nav-card-title { font-size: 13px; font-weight: 700; color: var(--primary); margin-top: 2px; display: block; }

    /* Quiz View */
    .quiz-card {
      max-width: 820px;
      margin: 0 auto;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .quiz-option {
      width: 100%;
      text-align: right;
      padding: 12px 16px;
      border-radius: 12px;
      border: 1.5px solid var(--border);
      background: var(--surface-low);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .quiz-option:hover:not(:disabled) { border-color: var(--primary); }
    .quiz-option.correct {
      border-color: var(--success);
      background: color-mix(in srgb, var(--success) 16%, var(--surface));
      color: var(--success);
    }
    .quiz-option.wrong {
      border-color: var(--danger);
      background: color-mix(in srgb, var(--danger) 14%, var(--surface));
      color: var(--danger);
    }

    footer {
      border-top: 1px solid var(--border);
      background: var(--surface-low);
      padding: 18px 16px;
      text-align: center;
      font-size: 12px;
      color: var(--muted);
    }
    .hidden { display: none !important; }

    @media print {
      .topbar, .sidebar-col, .toolbar-row, .quick-nav, .bottom-nav, footer, .progress-card { display: none !important; }
      .grid-layout { display: block; }
      .panel { border: none; box-shadow: none; }
      .matn-box { border: 1px solid #ccc; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <div class="brand-badge font-headline">ع</div>
        <div>
          <div class="brand-title font-headline">منظومة أحاديث العقيدة</div>
          <div class="brand-sub">نسخة HTML مستقلة · تعمل بدون إنترنت</div>
        </div>
        <div class="logos" id="partnerLogos"></div>
      </div>

      <nav class="nav-tabs" aria-label="الأقسام">
        <button type="button" class="nav-btn active" id="tabCurriculum">المنهج والأبواب</button>
        <button type="button" class="nav-btn" id="tabQuiz">التدريب التفاعلي</button>
      </nav>

      <div class="actions">
        <span class="progress-chip" id="headerProgress">٠ / ١٠٩</span>
        <button type="button" class="icon-btn" id="themeToggle" title="تبديل المظهر">الوضع الليلي</button>
      </div>
    </div>
  </header>

  <main class="container">
    <section class="progress-card">
      <div class="progress-bar-wrap">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;font-weight:700;">
          <span id="progressSummary" style="color:var(--primary)">إنجاز الحفظ الشخصي</span>
          <span id="progressPercent" style="color:var(--secondary)">٠٪</span>
        </div>
        <div class="progress-bar-track">
          <div class="progress-bar-fill" id="progressBarFill" style="width:0%"></div>
        </div>
      </div>
      <div class="tool-group">
        <button type="button" class="btn" id="filterUnmemorizedBtn">تصفية: الكل</button>
        <button type="button" class="btn" id="printBtn">طباعة الحديث</button>
      </div>
    </section>

    <!-- Curriculum Section -->
    <section id="curriculumView" class="grid-layout">
      <aside class="panel sidebar-col">
        <div class="panel-head">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <strong class="font-headline" style="font-size:14px;color:var(--primary)" id="chaptersCountLabel">فهرس الأبواب</strong>
            <span style="font-size:11px;color:var(--muted)" id="hadithsCountLabel"></span>
          </div>
          <input type="search" id="searchInput" class="search-input" placeholder="ابحث في الأبواب أو المتن أو الراوي أو رقم الحديث..." />
        </div>
        <div class="chapter-list" id="chapterList"></div>
      </aside>

      <article class="panel hadith-card" id="hadithPanel">
        <div class="hadith-top-bar">
          <div>
            <div class="chapter-kicker" id="activeChapterKicker"></div>
            <h1 class="hadith-title font-headline" id="activeHadithTitle"></h1>
          </div>
          <div class="quick-nav">
            <button type="button" class="btn" id="topPrevBtn">السابق</button>
            <span class="progress-chip" id="positionCounter"></span>
            <button type="button" class="btn btn-primary" id="topNextBtn">التالي</button>
          </div>
        </div>

        <div class="chapter-hadiths-pills" id="chapterHadithsPills"></div>

        <div class="toolbar-row">
          <div class="tool-group">
            <button type="button" class="btn btn-primary" id="toggleMemorizedBtn">تسجيل كمحفوظ</button>
            <button type="button" class="btn btn-gold" id="toggleDrillBtn">وضع إخفاء الكلمات</button>
            <button type="button" class="btn hidden" id="revealAllBtn">إظهار جميع الكلمات</button>
          </div>
          <div class="tool-group">
            <button type="button" class="btn" id="toggleTashkeelBtn">إخفاء التشكيل</button>
            <button type="button" class="btn" id="fontDecBtn">A-</button>
            <button type="button" class="btn" id="fontIncBtn">A+</button>
          </div>
        </div>

        <div class="meta-box">
          <div><strong style="color:var(--secondary)">الراوي: </strong><span id="hadithNarrator" style="font-weight:700;color:var(--primary)"></span></div>
          <div><strong style="color:var(--secondary)">أخرجه: </strong><span id="hadithPublisher" style="font-weight:700;color:var(--primary)"></span></div>
        </div>

        <div class="matn-box font-matn" id="hadithMatnBox" style="font-size:24px;"></div>

        <div class="benefit-box">
          <span class="benefit-label">الفائدة العقدية المقررة</span>
          <p id="hadithBenefit"></p>
        </div>

        <div class="bottom-nav">
          <button type="button" class="nav-card-btn" id="bottomPrevBtn">
            <span class="nav-card-kicker" id="bottomPrevKicker">الحديث السابق</span>
            <span class="nav-card-title" id="bottomPrevTitle"></span>
          </button>
          <button type="button" class="nav-card-btn next" id="bottomNextBtn">
            <span class="nav-card-kicker" id="bottomNextKicker">الحديث التالي</span>
            <span class="nav-card-title" id="bottomNextTitle"></span>
          </button>
        </div>
      </article>
    </section>

    <!-- Quiz Section -->
    <section id="quizView" class="hidden">
      <div class="panel quiz-card">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border);padding-bottom:12px;">
          <div>
            <h2 class="font-headline" style="font-size:19px;color:var(--primary)">التدريب التفاعلي الذاتي</h2>
            <p style="font-size:12px;color:var(--muted)">اختبر حفظك للرواة والتخريج وإكمال المتون دون الحاجة للاتصال بالإنترنت.</p>
          </div>
          <div class="tool-group">
            <select id="quizScopeSelect" class="search-input" style="width:auto;min-width:190px;"></select>
            <button type="button" class="btn btn-primary" id="startQuizBtn">بدء جولة جديدة (١٠ أسئلة)</button>
          </div>
        </div>
        <div id="quizBody"></div>
      </div>
    </section>
  </main>

  <footer>
    مجموعة الرسوخ التعليمية · إثراء المعرفة التعليمية بالمشعلية · مركز تأصيل للتعليم والتأهيل العلمي — نسخة HTML مستقلة صالحة للعمل دون خادم.
  </footer>

  <script>
    (function () {
      var DATA = ${embeddedData};
      var ARABIC_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
      var STORAGE_MEM = 'aqidah_offline_memorized_v1';
      var STORAGE_THEME = 'aqidah_offline_theme_v1';

      function toAr(val) {
        return String(val).replace(/\\d/g, function (d) { return ARABIC_DIGITS[Number(d)] || d; });
      }
      function stripTashkeel(s) {
        return String(s || '')
          .replace(/و\\u0670/g, 'ا')
          .replace(/ى\\u0670/g, 'ى')
          .replace(/[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]/g, '');
      }
      function normalizeAr(s) {
        return stripTashkeel(s)
          .replace(/[أإآٱ]/g, 'ا')
          .replace(/ى/g, 'ي')
          .replace(/ة/g, 'ه')
          .toLowerCase()
          .trim();
      }
      function getPublisher(src) {
        var s = String(src || '').trim();
        if (s.indexOf('متفق عليه') !== -1) return 'متفق عليه';
        if (s.indexOf('رواه مسلم') === 0) return 'مسلم';
        if (s.indexOf('رواه البخاري') === 0) return 'البخاري';
        if (s.indexOf('البخاري') !== -1 && s.indexOf('مسلم') !== -1) return 'متفق عليه';
        if (s.indexOf('البخاري') !== -1) return 'البخاري';
        if (s.indexOf('مسلم') !== -1) return 'مسلم';
        return s.replace(/\\.$/, '');
      }
      function getEndTakhrij(src) {
        var p = getPublisher(src);
        if (p === 'متفق عليه') return 'متفق عليه';
        if (p === 'البخاري') return 'رواه البخاري';
        if (p === 'مسلم') return 'رواه مسلم';
        return String(src || '').trim().replace(/\\.$/, '');
      }

      var state = {
        view: 'curriculum',
        hadithIndex: 0,
        search: '',
        onlyUnmemorized: false,
        showTashkeel: true,
        drillMode: false,
        fontSize: 24,
        memorized: {},
        quiz: null
      };

      try {
        var saved = localStorage.getItem(STORAGE_MEM);
        if (saved) state.memorized = JSON.parse(saved) || {};
      } catch (e) {}

      function saveMemorized() {
        try { localStorage.setItem(STORAGE_MEM, JSON.stringify(state.memorized)); } catch (e) {}
      }

      // Theme init
      function applyTheme(dark) {
        document.documentElement.classList.toggle('dark', dark);
        document.getElementById('themeToggle').textContent = dark ? 'الوضع النهاري' : 'الوضع الليلي';
        try { localStorage.setItem(STORAGE_THEME, dark ? 'dark' : 'light'); } catch (e) {}
      }
      try {
        applyTheme(localStorage.getItem(STORAGE_THEME) === 'dark');
      } catch (e) { applyTheme(false); }

      // Partner logos
      var logosWrap = document.getElementById('partnerLogos');
      [
        { src: DATA.logos.rusookh, alt: 'مجموعة الرسوخ' },
        { src: DATA.logos.ithra, alt: 'إثراء المعرفة' },
        { src: DATA.logos.taseel, alt: 'مركز تأصيل' }
      ].forEach(function (item) {
        var tile = document.createElement('div');
        tile.className = 'logo-tile';
        tile.title = item.alt;
        var img = document.createElement('img');
        img.src = item.src;
        img.alt = item.alt;
        img.onerror = function () { tile.textContent = item.alt.slice(0, 5); tile.style.fontSize = '10px'; tile.style.color = '#0b503c'; tile.style.fontWeight = '700'; };
        tile.appendChild(img);
        logosWrap.appendChild(tile);
      });

      var chapterById = {};
      DATA.chapters.forEach(function (ch) { chapterById[ch.id] = ch; });

      // Populate quiz scope select
      var quizScopeSelect = document.getElementById('quizScopeSelect');
      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'جميع أبواب المقرر (' + toAr(DATA.hadiths.length) + ' حديثاً)';
      quizScopeSelect.appendChild(allOpt);
      DATA.chapters.forEach(function (ch, idx) {
        var opt = document.createElement('option');
        opt.value = String(ch.id);
        opt.textContent = toAr(idx + 1) + '. ' + ch.title;
        quizScopeSelect.appendChild(opt);
      });

      function updateProgressUI() {
        var total = DATA.hadiths.length || 1;
        var count = 0;
        DATA.hadiths.forEach(function (h) { if (state.memorized[h.id]) count++; });
        var pct = Math.round((count / total) * 100);
        document.getElementById('headerProgress').textContent = toAr(count) + ' / ' + toAr(total);
        document.getElementById('progressSummary').textContent = 'تم حفظ ' + toAr(count) + ' من أصل ' + toAr(total) + ' حديثاً';
        document.getElementById('progressPercent').textContent = toAr(pct) + '٪';
        document.getElementById('progressBarFill').style.width = pct + '%';
      }

      function renderSidebar() {
        var list = document.getElementById('chapterList');
        list.textContent = '';
        var q = normalizeAr(state.search);
        var activeHadith = DATA.hadiths[state.hadithIndex];
        var matchedChapters = 0;

        DATA.chapters.forEach(function (ch, idx) {
          var chHadiths = DATA.hadiths.filter(function (h) { return h.chapterId === ch.id; });
          if (state.onlyUnmemorized) {
            chHadiths = chHadiths.filter(function (h) { return !state.memorized[h.id]; });
            if (chHadiths.length === 0) return;
          }
          if (q) {
            var chMatch = normalizeAr(ch.title).indexOf(q) !== -1;
            var hMatch = chHadiths.some(function (h) {
              return normalizeAr(h.title).indexOf(q) !== -1 ||
                normalizeAr(h.narrator).indexOf(q) !== -1 ||
                normalizeAr(h.matn).indexOf(q) !== -1 ||
                String(h.num) === q ||
                toAr(h.num) === state.search.trim();
            });
            if (!chMatch && !hMatch) return;
          }

          matchedChapters++;
          var doneCount = chHadiths.filter(function (h) { return !!state.memorized[h.id]; }).length;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'chapter-item' + (activeHadith && activeHadith.chapterId === ch.id ? ' active' : '');
          btn.onclick = function () {
            var target = chHadiths[0];
            if (target) {
              var gIdx = DATA.hadiths.findIndex(function (h) { return h.id === target.id; });
              if (gIdx !== -1) {
                state.hadithIndex = gIdx;
                renderAll();
              }
            }
          };

          var info = document.createElement('div');
          var t = document.createElement('div');
          t.className = 'ch-title';
          t.textContent = toAr(idx + 1) + '. ' + ch.title;
          var m = document.createElement('div');
          m.className = 'ch-meta';
          m.textContent = 'الأحاديث: ' + toAr(ch.hadithRange) + (doneCount > 0 ? ' · محفوظ ' + toAr(doneCount) : '');
          info.appendChild(t);
          info.appendChild(m);

          var badge = document.createElement('span');
          badge.className = 'ch-badge';
          badge.textContent = toAr(chHadiths.length);

          btn.appendChild(info);
          btn.appendChild(badge);
          list.appendChild(btn);
        });

        document.getElementById('chaptersCountLabel').textContent = 'الأبواب (' + toAr(matchedChapters) + ')';
        document.getElementById('hadithsCountLabel').textContent = toAr(DATA.hadiths.length) + ' حديثاً';

        if (matchedChapters === 0) {
          var empty = document.createElement('div');
          empty.style.padding = '24px 12px';
          empty.style.textAlign = 'center';
          empty.style.fontSize = '13px';
          empty.style.color = 'var(--muted)';
          empty.textContent = 'لا توجد أبواب أو أحاديث مطابقة للبحث الحالي.';
          list.appendChild(empty);
        }
      }

      function renderHadith() {
        var h = DATA.hadiths[state.hadithIndex];
        if (!h) return;
        var ch = chapterById[h.chapterId];

        document.getElementById('activeChapterKicker').textContent =
          (ch ? ch.title : '') + ' · الحديث رقم ' + toAr(h.num);
        document.getElementById('activeHadithTitle').textContent = h.title;
        document.getElementById('positionCounter').textContent =
          toAr(state.hadithIndex + 1) + ' / ' + toAr(DATA.hadiths.length);

        // Chapter sibling pills
        var pillsWrap = document.getElementById('chapterHadithsPills');
        pillsWrap.textContent = '';
        var siblings = DATA.hadiths.filter(function (x) { return x.chapterId === h.chapterId; });
        if (siblings.length > 1) {
          siblings.forEach(function (sib) {
            var pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'hadith-pill' +
              (sib.id === h.id ? ' active' : '') +
              (state.memorized[sib.id] ? ' done' : '');
            pill.textContent = 'حديث ' + toAr(sib.num);
            pill.onclick = function () {
              state.hadithIndex = DATA.hadiths.findIndex(function (z) { return z.id === sib.id; });
              renderAll();
            };
            pillsWrap.appendChild(pill);
          });
        }

        // Narrator & publisher
        document.getElementById('hadithNarrator').textContent = h.narrator;
        document.getElementById('hadithPublisher').textContent = getPublisher(h.source);
        document.getElementById('hadithBenefit').textContent = h.benefit || 'فائدة عقدية مقررة ضمن الباب.';

        // Memorized button
        var isMem = !!state.memorized[h.id];
        var memBtn = document.getElementById('toggleMemorizedBtn');
        memBtn.textContent = isMem ? 'تم الحفظ ✓ (إلغاء)' : 'تسجيل كمحفوظ';

        // Drill mode buttons
        document.getElementById('toggleDrillBtn').textContent = state.drillMode ? 'إغلاق وضع الإخفاء' : 'وضع إخفاء الكلمات';
        document.getElementById('revealAllBtn').classList.toggle('hidden', !state.drillMode);
        document.getElementById('toggleTashkeelBtn').textContent = state.showTashkeel ? 'إخفاء التشكيل' : 'إظهار التشكيل';

        // Render matn safely via DOM nodes
        var matnBox = document.getElementById('hadithMatnBox');
        matnBox.style.fontSize = state.fontSize + 'px';
        matnBox.textContent = '';
        var rawMatn = state.showTashkeel ? h.matn : stripTashkeel(h.matn);
        var words = rawMatn.split(/\\s+/).filter(Boolean);

        if (!state.drillMode) {
          matnBox.appendChild(document.createTextNode(rawMatn + ' '));
        } else {
          var blankSet = {};
          (h.blankKeywords || []).forEach(function (kw) { blankSet[normalizeAr(kw)] = true; });
          words.forEach(function (word, idx) {
            var norm = normalizeAr(word);
            var shouldHide = blankSet[norm] || (Object.keys(blankSet).length === 0 && idx > 2 && idx % 5 === 0);
            if (shouldHide && norm.length >= 3) {
              var span = document.createElement('span');
              span.className = 'blank-word';
              span.textContent = word;
              span.title = 'اضغط لكشف الكلمة';
              span.onclick = function () { span.classList.toggle('revealed'); };
              matnBox.appendChild(span);
              matnBox.appendChild(document.createTextNode(' '));
            } else {
              matnBox.appendChild(document.createTextNode(word + ' '));
            }
          });
        }

        var endSpan = document.createElement('span');
        endSpan.className = 'takhrij-end';
        endSpan.textContent = getEndTakhrij(h.source) + '.';
        matnBox.appendChild(endSpan);

        // Cross-chapter Prev/Next
        var prevH = state.hadithIndex > 0 ? DATA.hadiths[state.hadithIndex - 1] : null;
        var nextH = state.hadithIndex < DATA.hadiths.length - 1 ? DATA.hadiths[state.hadithIndex + 1] : null;

        document.getElementById('topPrevBtn').disabled = !prevH;
        document.getElementById('topNextBtn').disabled = !nextH;
        document.getElementById('bottomPrevBtn').disabled = !prevH;
        document.getElementById('bottomNextBtn').disabled = !nextH;

        if (prevH) {
          var prevCh = chapterById[prevH.chapterId];
          var crossPrev = prevH.chapterId !== h.chapterId;
          document.getElementById('bottomPrevKicker').textContent =
            crossPrev ? 'الحديث السابق · انتقال لباب سابق' : 'الحديث السابق';
          document.getElementById('bottomPrevTitle').textContent =
            'حديث ' + toAr(prevH.num) + ': ' + prevH.title + (crossPrev && prevCh ? ' (' + prevCh.title + ')' : '');
        } else {
          document.getElementById('bottomPrevKicker').textContent = 'الحديث السابق';
          document.getElementById('bottomPrevTitle').textContent = 'أنت في أول حديث في المقرر';
        }

        if (nextH) {
          var nextCh = chapterById[nextH.chapterId];
          var crossNext = nextH.chapterId !== h.chapterId;
          document.getElementById('bottomNextKicker').textContent =
            crossNext ? 'الحديث التالي · انتقال لباب جديد' : 'الحديث التالي';
          document.getElementById('bottomNextTitle').textContent =
            'حديث ' + toAr(nextH.num) + ': ' + nextH.title + (crossNext && nextCh ? ' (' + nextCh.title + ')' : '');
        } else {
          document.getElementById('bottomNextKicker').textContent = 'الحديث التالي';
          document.getElementById('bottomNextTitle').textContent = 'أنت في آخر حديث في المقرر';
        }
      }

      function renderAll() {
        updateProgressUI();
        renderSidebar();
        renderHadith();
      }

      // Quiz Engine
      function shuffle(arr) {
        var copy = arr.slice();
        for (var i = copy.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
        }
        return copy;
      }

      function startQuiz() {
        var scope = quizScopeSelect.value;
        var pool = scope === 'all'
          ? DATA.hadiths
          : DATA.hadiths.filter(function (h) { return String(h.chapterId) === scope; });
        if (pool.length === 0) pool = DATA.hadiths;

        var allNarrators = Array.from(new Set(DATA.hadiths.map(function (h) { return h.narrator; }).filter(Boolean)));
        var picked = shuffle(pool).slice(0, Math.min(10, pool.length));
        var questions = picked.map(function (h, idx) {
          var mode = idx % 2;
          if (mode === 0) {
            var wrongNarr = shuffle(allNarrators.filter(function (n) { return n !== h.narrator; })).slice(0, 3);
            var opts = shuffle([h.narrator].concat(wrongNarr));
            return {
              prompt: 'من هو راوي الحديث رقم (' + toAr(h.num) + ') بعنوان: «' + h.title + '»؟',
              snippet: h.matn.slice(0, 140) + (h.matn.length > 140 ? '...' : ''),
              options: opts,
              answer: h.narrator
            };
          } else {
            var pub = getPublisher(h.source);
            var basePubs = ['متفق عليه', 'البخاري', 'مسلم'];
            if (basePubs.indexOf(pub) === -1) basePubs.push(pub);
            var opts2 = shuffle(basePubs);
            return {
              prompt: 'ما هو تخريج الحديث رقم (' + toAr(h.num) + '): «' + h.title + '»؟',
              snippet: h.matn.slice(0, 140) + (h.matn.length > 140 ? '...' : ''),
              options: opts2,
              answer: pub
            };
          }
        });

        state.quiz = { questions: questions, current: 0, score: 0, answered: false };
        renderQuiz();
      }

      function renderQuiz() {
        var body = document.getElementById('quizBody');
        body.textContent = '';
        if (!state.quiz) {
          var hint = document.createElement('p');
          hint.style.fontSize = '14px';
          hint.style.color = 'var(--muted)';
          hint.textContent = 'اختر النطاق المطلوب ثم اضغط على «بدء جولة جديدة» لاختبار حفظك.';
          body.appendChild(hint);
          return;
        }
        var qz = state.quiz;
        if (qz.current >= qz.questions.length) {
          var pct = Math.round((qz.score / qz.questions.length) * 100);
          var res = document.createElement('div');
          res.style.textAlign = 'center';
          res.style.padding = '24px 12px';
          var h3 = document.createElement('h3');
          h3.className = 'font-headline';
          h3.style.fontSize = '22px';
          h3.style.color = 'var(--primary)';
          h3.textContent = 'نتيجتك: ' + toAr(qz.score) + ' من ' + toAr(qz.questions.length) + ' (' + toAr(pct) + '٪)';
          var p = document.createElement('p');
          p.style.margin = '8px 0 18px';
          p.style.color = 'var(--muted)';
          p.textContent = pct >= 85 ? 'أداء متميز وإتقان راسخ، بارك الله في علمك.' : 'جولة طيبة، واصل المراجعة لتثبيت الرواة والتخريج.';
          var again = document.createElement('button');
          again.type = 'button';
          again.className = 'btn btn-primary';
          again.textContent = 'إعادة التدريب بأسئلة جديدة';
          again.onclick = startQuiz;
          res.appendChild(h3);
          res.appendChild(p);
          res.appendChild(again);
          body.appendChild(res);
          return;
        }

        var q = qz.questions[qz.current];
        var meta = document.createElement('div');
        meta.style.display = 'flex';
        meta.style.justifyContent = 'space-between';
        meta.style.fontSize = '12px';
        meta.style.fontWeight = '700';
        meta.style.color = 'var(--secondary)';
        meta.style.marginBottom = '10px';
        meta.textContent = 'السؤال ' + toAr(qz.current + 1) + ' من ' + toAr(qz.questions.length) + ' · النقاط: ' + toAr(qz.score);
        body.appendChild(meta);

        var prompt = document.createElement('div');
        prompt.className = 'font-headline';
        prompt.style.fontSize = '16px';
        prompt.style.fontWeight = '700';
        prompt.style.color = 'var(--primary)';
        prompt.style.marginBottom = '10px';
        prompt.textContent = q.prompt;
        body.appendChild(prompt);

        var snip = document.createElement('div');
        snip.className = 'font-matn';
        snip.style.background = 'var(--bg)';
        snip.style.border = '1px solid var(--border)';
        snip.style.borderRadius = '12px';
        snip.style.padding = '12px 14px';
        snip.style.fontSize = '19px';
        snip.style.marginBottom = '14px';
        snip.textContent = '« ' + q.snippet + ' »';
        body.appendChild(snip);

        var optsWrap = document.createElement('div');
        optsWrap.style.display = 'flex';
        optsWrap.style.flexDirection = 'column';
        optsWrap.style.gap = '8px';

        q.options.forEach(function (opt) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'quiz-option';
          b.textContent = opt;
          b.onclick = function () {
            if (qz.answered) return;
            qz.answered = true;
            var allBtns = optsWrap.querySelectorAll('button');
            allBtns.forEach(function (btnEl) {
              btnEl.disabled = true;
              if (btnEl.textContent === q.answer) btnEl.classList.add('correct');
            });
            if (opt === q.answer) {
              qz.score++;
            } else {
              b.classList.add('wrong');
            }
            var nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'btn btn-primary';
            nextBtn.style.marginTop = '14px';
            nextBtn.textContent = qz.current + 1 < qz.questions.length ? 'السؤال التالي' : 'عرض النتيجة النهائية';
            nextBtn.onclick = function () {
              qz.current++;
              qz.answered = false;
              renderQuiz();
            };
            body.appendChild(nextBtn);
          };
          optsWrap.appendChild(b);
        });
        body.appendChild(optsWrap);
      }

      // Wire events
      document.getElementById('themeToggle').onclick = function () {
        applyTheme(!document.documentElement.classList.contains('dark'));
      };
      document.getElementById('tabCurriculum').onclick = function () {
        state.view = 'curriculum';
        document.getElementById('tabCurriculum').classList.add('active');
        document.getElementById('tabQuiz').classList.remove('active');
        document.getElementById('curriculumView').classList.remove('hidden');
        document.getElementById('quizView').classList.add('hidden');
      };
      document.getElementById('tabQuiz').onclick = function () {
        state.view = 'quiz';
        document.getElementById('tabQuiz').classList.add('active');
        document.getElementById('tabCurriculum').classList.remove('active');
        document.getElementById('quizView').classList.remove('hidden');
        document.getElementById('curriculumView').classList.add('hidden');
        if (!state.quiz) startQuiz();
      };
      document.getElementById('searchInput').oninput = function (e) {
        state.search = e.target.value;
        renderSidebar();
      };
      document.getElementById('filterUnmemorizedBtn').onclick = function (e) {
        state.onlyUnmemorized = !state.onlyUnmemorized;
        e.target.textContent = state.onlyUnmemorized ? 'تصفية: غير المحفوظ فقط' : 'تصفية: الكل';
        renderSidebar();
      };
      document.getElementById('printBtn').onclick = function () { window.print(); };
      document.getElementById('toggleMemorizedBtn').onclick = function () {
        var h = DATA.hadiths[state.hadithIndex];
        if (!h) return;
        state.memorized[h.id] = !state.memorized[h.id];
        if (!state.memorized[h.id]) delete state.memorized[h.id];
        saveMemorized();
        renderAll();
      };
      document.getElementById('toggleDrillBtn').onclick = function () {
        state.drillMode = !state.drillMode;
        renderHadith();
      };
      document.getElementById('revealAllBtn').onclick = function () {
        var blanks = document.querySelectorAll('#hadithMatnBox .blank-word');
        blanks.forEach(function (el) { el.classList.add('revealed'); });
      };
      document.getElementById('toggleTashkeelBtn').onclick = function () {
        state.showTashkeel = !state.showTashkeel;
        renderHadith();
      };
      document.getElementById('fontIncBtn').onclick = function () {
        state.fontSize = Math.min(36, state.fontSize + 2);
        renderHadith();
      };
      document.getElementById('fontDecBtn').onclick = function () {
        state.fontSize = Math.max(18, state.fontSize - 2);
        renderHadith();
      };
      function goPrev() {
        if (state.hadithIndex > 0) {
          state.hadithIndex--;
          renderAll();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
      function goNext() {
        if (state.hadithIndex < DATA.hadiths.length - 1) {
          state.hadithIndex++;
          renderAll();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
      document.getElementById('topPrevBtn').onclick = goPrev;
      document.getElementById('bottomPrevBtn').onclick = goPrev;
      document.getElementById('topNextBtn').onclick = goNext;
      document.getElementById('bottomNextBtn').onclick = goNext;
      document.getElementById('startQuizBtn').onclick = startQuiz;

      // Keyboard navigation (RTL: ArrowLeft = Next, ArrowRight = Prev)
      window.addEventListener('keydown', function (e) {
        if (state.view !== 'curriculum') return;
        var tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'ArrowLeft') goNext();
        if (e.key === 'ArrowRight') goPrev();
      });

      renderAll();
    })();
  </script>
</body>
</html>`;
}
