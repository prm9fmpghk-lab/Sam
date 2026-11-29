import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SupervisorAnalyticsOverview } from '../types';
import { toArabicDigits } from '../data/constants';
import { fetchSupervisorAnalyticsApi } from '../utils/api';
import { exportAnalyticsToExcel, exportAnalyticsToPdf } from '../utils/exportAnalytics';

interface SupervisorAnalyticsTabProps {
  authToken: string;
  supervisorName: string;
  onJumpToTab: (tab: 'exams' | 'reviews' | 'students') => void;
  onShowToast: (title: string, description: string, icon?: string) => void;
}

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const sync = () => setIsDark(html.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  unit?: string;
  subtitleKey?: string;
}

function ArabicChartTooltip({
  active,
  payload,
  label,
  unit = '٪',
  subtitleKey,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const firstPayload = payload[0]?.payload;
  const fullTitle =
    (typeof firstPayload?.fullName === 'string' && firstPayload.fullName) ||
    (typeof firstPayload?.title === 'string' && firstPayload.title) ||
    (typeof firstPayload?.circle === 'string' && firstPayload.circle) ||
    label;
  const subtitle =
    subtitleKey && firstPayload && typeof firstPayload[subtitleKey] === 'string'
      ? (firstPayload[subtitleKey] as string)
      : null;

  return (
    <div
      dir="rtl"
      className="bg-surface-container-lowest border border-outline-variant/40 rounded-xl px-3.5 py-2.5 shadow-lg text-right min-w-[165px]"
    >
      {fullTitle && (
        <div className="text-xs font-bold text-primary mb-1 leading-snug">{fullTitle}</div>
      )}
      {subtitle && (
        <div className="text-[11px] text-on-surface-variant mb-1.5 leading-snug">{subtitle}</div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 text-xs">
            <span className="text-on-surface-variant flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || 'var(--color-primary)' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-bold text-primary tabular-nums">
              {typeof entry.value === 'number' ? toArabicDigits(entry.value) : entry.value}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SupervisorAnalyticsTab({
  authToken,
  supervisorName,
  onJumpToTab,
  onShowToast,
}: SupervisorAnalyticsTabProps) {
  const isDark = useIsDarkMode();
  const [data, setData] = useState<SupervisorAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'excel' | null>(null);

  // Interactive dashboard filters
  const [selectedCircle, setSelectedCircle] = useState<string>('all');
  const [studentSort, setStudentSort] = useState<'completion' | 'accuracy'>('completion');
  const [donutMode, setDonutMode] = useState<'tiers' | 'status'>('tiers');

  const loadAnalytics = useCallback(
    async (isManualRefresh = false) => {
      try {
        if (isManualRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        setError(null);
        const overview = await fetchSupervisorAnalyticsApi(authToken);
        setData(overview);
        if (isManualRefresh) {
          onShowToast('تم تحديث الإحصائيات', 'تم جلب أحدث بيانات الأداء والاختبارات من الخادم.', 'monitoring');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر تحميل لوحة الإحصائيات.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authToken, onShowToast]
  );

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  const palette = useMemo(
    () => ({
      emerald: isDark ? '#52c9a0' : '#0b503c',
      emeraldSoft: isDark ? '#2b8a6c' : '#2b6953',
      gold: isDark ? '#e5c17b' : '#b4832c',
      amber: isDark ? '#f59e0b' : '#d97706',
      slate: isDark ? '#64748b' : '#94a3b8',
      muted: isDark ? '#475569' : '#cbd5e1',
      grid: isDark ? '#2b3831' : '#e7e2d9',
      axis: isDark ? '#b7c4bc' : '#404944',
    }),
    [isDark]
  );

  const circles = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.studentProgress.map((s) => s.circle)));
  }, [data]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const list =
      selectedCircle === 'all'
        ? data.studentProgress
        : data.studentProgress.filter((s) => s.circle === selectedCircle);
    return [...list].sort((a, b) =>
      studentSort === 'completion'
        ? b.completionRate - a.completionRate || b.averageAccuracy - a.averageAccuracy
        : b.averageAccuracy - a.averageAccuracy || b.completionRate - a.completionRate
    );
  }, [data, selectedCircle, studentSort]);

  // Dynamic KPIs respecting selected circle filter
  const kpis = useMemo(() => {
    if (!data) return null;
    const totalHadiths = data.summary.totalHadiths;
    const pool = filteredStudents;
    const count = pool.length;
    const sumMem = pool.reduce((acc, s) => acc + s.memorizedCount, 0);
    const avgMem = count > 0 ? Number((sumMem / count).toFixed(1)) : 0;
    const completionRate =
      count > 0 ? Math.round((sumMem / (count * Math.max(1, totalHadiths))) * 100) : 0;
    const completedCount = pool.filter((s) => s.memorizedCount >= totalHadiths).length;

    const accPool = pool.filter((s) => s.averageAccuracy > 0);
    const avgAccuracy =
      accPool.length > 0
        ? Math.round(accPool.reduce((acc, s) => acc + s.averageAccuracy, 0) / accPool.length)
        : 0;

    const examPool = pool.filter((s) => s.examAverage !== null);
    const avgExamScore =
      selectedCircle === 'all'
        ? data.summary.averageExamScore
        : examPool.length > 0
        ? Math.round(examPool.reduce((acc, s) => acc + (s.examAverage || 0), 0) / examPool.length)
        : null;

    const certCount =
      selectedCircle === 'all'
        ? data.summary.certificatesCount
        : pool.filter((s) => s.hasCertificate).length;

    return {
      studentCount: count,
      totalHadiths,
      avgMem,
      completionRate,
      completedCount,
      avgAccuracy,
      avgExamScore,
      totalExamAttempts:
        selectedCircle === 'all'
          ? data.summary.totalExamAttempts
          : pool.reduce((acc, s) => acc + s.examCount, 0),
      certCount,
    };
  }, [data, filteredStudents, selectedCircle]);

  const studentBarData = useMemo(
    () =>
      filteredStudents.slice(0, 12).map((s) => ({
        name: s.shortName,
        fullName: s.name,
        circle: s.circle,
        completionRate: s.completionRate,
        averageAccuracy: s.averageAccuracy,
        memorizedLabel: `${toArabicDigits(s.memorizedCount)} من ${toArabicDigits(
          data?.summary.totalHadiths || 109
        )} حديثاً`,
      })),
    [filteredStudents, data?.summary.totalHadiths]
  );

  const donutData = useMemo(() => {
    if (donutMode === 'tiers') {
      const completed = filteredStudents.filter((s) => s.completionRate >= 100).length;
      const advanced = filteredStudents.filter(
        (s) => s.completionRate >= 50 && s.completionRate < 100
      ).length;
      const building = filteredStudents.filter(
        (s) => s.completionRate > 0 && s.completionRate < 50
      ).length;
      const notStarted = filteredStudents.filter((s) => s.completionRate === 0).length;
      return [
        { name: 'أتمّ المقرر (١٠٠٪)', value: completed, color: palette.emerald },
        { name: 'تقدّم متقدم (٥٠–٩٩٪)', value: advanced, color: palette.gold },
        { name: 'قيد البناء (١–٤٩٪)', value: building, color: palette.emeraldSoft },
        { name: 'لم يبدأ الحفظ بعد', value: notStarted, color: palette.slate },
      ].filter((d) => d.value > 0);
    }

    const distinguished = filteredStudents.filter((s) => s.status === 'متميز').length;
    const regular = filteredStudents.filter((s) => s.status === 'منتظم').length;
    const followUp = filteredStudents.filter((s) => s.status === 'متابع').length;
    return [
      { name: 'متميز', value: distinguished, color: palette.emerald },
      { name: 'منتظم', value: regular, color: palette.gold },
      { name: 'يحتاج متابعة', value: followUp, color: palette.amber },
    ].filter((d) => d.value > 0);
  }, [donutMode, filteredStudents, palette]);

  const circleChartData = useMemo(() => {
    if (!data) return [];
    return data.circleBreakdown.map((c) => ({
      name: c.shortCircle,
      circle: c.circle,
      avgCompletionRate: c.avgCompletionRate,
      avgAccuracy: c.avgAccuracy,
      studentsLabel: `${toArabicDigits(c.studentCount)} طلاب · متوسط ${toArabicDigits(
        Math.round(c.avgMemorizedCount)
      )} حديثاً`,
    }));
  }, [data]);

  const examChartData = useMemo(() => {
    if (!data) return [];
    return data.examPerformance.map((ex) => ({
      name: ex.shortTitle,
      title: ex.title,
      averageScore: ex.averageScore,
      highestScore: ex.highestScore,
      attemptsLabel: `${toArabicDigits(ex.attemptCount)} محاولة · تم تصحيح ${toArabicDigits(
        ex.gradedCount
      )}`,
    }));
  }, [data]);

  const recitationTrendData = useMemo(() => {
    if (!data) return [];
    return data.recitationTrend.map((r) => ({
      name: r.label,
      fullName: r.studentName,
      hadithTitle: r.hadithTitle,
      accuracy: r.accuracy,
    }));
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-space-lg animate-pulse" aria-busy="true">
        <div className="h-14 bg-surface-container-lowest rounded-2xl border border-outline-variant/20" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-surface-container-lowest rounded-2xl border border-outline-variant/20"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-8 h-80 bg-surface-container-lowest rounded-2xl border border-outline-variant/20" />
          <div className="lg:col-span-4 h-80 bg-surface-container-lowest rounded-2xl border border-outline-variant/20" />
        </div>
      </div>
    );
  }

  if (error || !data || !kpis) {
    return (
      <div className="bg-surface-container-lowest rounded-2xl p-space-xl border border-outline-variant/25 text-center space-y-3">
        <span className="material-symbols-outlined text-4xl text-error">error_outline</span>
        <h3 className="text-base font-bold text-primary">تعذر تحميل الإحصائيات التحليلية</h3>
        <p className="text-sm text-on-surface-variant">{error || 'حدث خطأ غير متوقع.'}</p>
        <button
          type="button"
          onClick={() => loadAnalytics(true)}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-on-primary hover:bg-primary-container transition-colors cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const handleExportExcel = () => {
    if (!data || !kpis || exportingFormat) return;
    try {
      setExportingFormat('excel');
      const fileName = exportAnalyticsToExcel({
        data,
        filteredStudents,
        selectedCircle,
        supervisorName,
        kpis,
      });
      onShowToast(
        'تم تصدير تقرير Excel بنجاح',
        `تم تنزيل الملف (${fileName}) متضمناً ملخص المؤشرات وتقدم الطلاب والحلقات والاختبارات.`,
        'table_view'
      );
    } catch (err) {
      onShowToast(
        'تعذر تصدير ملف Excel',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportPdf = async () => {
    if (!data || !kpis || exportingFormat) return;
    try {
      setExportingFormat('pdf');
      const fileName = await exportAnalyticsToPdf({
        data,
        filteredStudents,
        selectedCircle,
        supervisorName,
        kpis,
      });
      onShowToast(
        'تم تصدير تقرير PDF بنجاح',
        `تم تنزيل التقرير المعتمد (${fileName}) جاهزاً للمشاركة مع جهات الاعتماد.`,
        'picture_as_pdf'
      );
    } catch (err) {
      onShowToast(
        'تعذر تصدير ملف PDF',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="space-y-space-lg">
      {/* Control Toolbar: Filter by Circle, Export Reports (PDF / Excel) & Live Refresh */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-md sm:p-space-lg border border-outline-variant/25 flex flex-col xl:flex-row xl:items-center justify-between gap-space-md">
        <div>
          <h2 className="font-headline-sm text-lg font-bold text-primary">
            لوحة تحكم أداء الطلاب والإنجاز الأكاديمي
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            متابعة شاملة لنسب حفظ الأحاديث ({toArabicDigits(kpis.totalHadiths)} حديثاً في المقرر)، دقة
            التسميع، ومتوسط درجات الاختبارات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="sr-only" htmlFor="analytics-circle-filter">
            تصفية حسب الحلقة
          </label>
          <select
            id="analytics-circle-filter"
            value={selectedCircle}
            onChange={(e) => setSelectedCircle(e.target.value)}
            className="bg-surface-container-low text-primary text-xs sm:text-sm font-semibold rounded-xl px-3 py-2 border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer max-w-[240px]"
          >
            <option value="all">جميع الحلقات والمجموعات ({toArabicDigits(data.summary.totalStudents)})</option>
            {circles.map((circle) => (
              <option key={circle} value={circle}>
                {circle}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={handleExportPdf}
            className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-primary hover:bg-primary-container text-on-primary transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-base">
              {exportingFormat === 'pdf' ? 'hourglass_top' : 'picture_as_pdf'}
            </span>
            <span>{exportingFormat === 'pdf' ? 'جاري التصدير...' : 'تصدير PDF'}</span>
          </button>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-secondary-container hover:opacity-90 text-on-secondary-fixed transition-opacity cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-base">
              {exportingFormat === 'excel' ? 'hourglass_top' : 'table_view'}
            </span>
            <span>{exportingFormat === 'excel' ? 'جاري التصدير...' : 'تصدير Excel'}</span>
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadAnalytics(true)}
            className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-surface-container-low hover:bg-surface-container-high text-primary border border-outline-variant/25 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-base ${refreshing ? 'animate-spin' : ''}`}
            >
              refresh
            </span>
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* 4-Column Executive KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        {/* KPI 1: Memorized Hadiths Completion Rate */}
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-secondary">نسبة إنجاز الأحاديث المحفوظة</span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {toArabicDigits(kpis.completedCount)} أتمّوا المقرر
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-headline-lg text-3xl font-bold text-primary tabular-nums">
              {toArabicDigits(kpis.completionRate)}٪
            </span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              متوسط {toArabicDigits(Math.round(kpis.avgMem))} / {toArabicDigits(kpis.totalHadiths)}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${Math.min(100, kpis.completionRate)}%` }}
            />
          </div>
        </div>

        {/* KPI 2: Average Exam Score */}
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-secondary">متوسط درجات الاختبارات</span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {toArabicDigits(data.summary.totalExams)} اختبار
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-headline-lg text-3xl font-bold text-primary tabular-nums">
              {kpis.avgExamScore !== null ? `${toArabicDigits(kpis.avgExamScore)}٪` : '—'}
            </span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {kpis.totalExamAttempts > 0
                ? `من ${toArabicDigits(kpis.totalExamAttempts)} محاولة مكتملة`
                : 'لا توجد محاولات مكتملة بعد'}
            </span>
          </div>
          <div className="text-xs text-on-surface-variant flex items-center justify-between pt-1 border-t border-outline-variant/15">
            <span>
              {data.summary.highestExamScore !== null
                ? `أعلى درجة: ${toArabicDigits(data.summary.highestExamScore)}٪`
                : 'تُحتسب تلقائياً فور تسليم الاختبارات'}
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab('exams')}
              className="text-primary font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              الاختبارات
            </button>
          </div>
        </div>

        {/* KPI 3: Average Recitation Accuracy */}
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-secondary">متوسط دقة التسميع والإتقان</span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {toArabicDigits(data.summary.approvedRecitationsCount)} معتمد
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-headline-lg text-3xl font-bold text-primary tabular-nums">
              {toArabicDigits(kpis.avgAccuracy)}٪
            </span>
            <span className="text-xs text-on-surface-variant">معدل الضبط اللفظي</span>
          </div>
          <div className="text-xs text-on-surface-variant flex items-center justify-between pt-1 border-t border-outline-variant/15">
            <span className="tabular-nums">
              بانتظار المراجعة: {toArabicDigits(data.summary.pendingRecitationsCount)}
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab('reviews')}
              className="text-primary font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              المراجعة
            </button>
          </div>
        </div>

        {/* KPI 4: Students & Certificates */}
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-secondary">الطلاب المسجلون والشهادات</span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {toArabicDigits(circles.length)} حلقات
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-headline-lg text-3xl font-bold text-primary tabular-nums">
              {toArabicDigits(kpis.studentCount)}
            </span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              طالباً · {toArabicDigits(kpis.certCount)} شهادة معتمدة
            </span>
          </div>
          <div className="text-xs text-on-surface-variant flex items-center justify-between pt-1 border-t border-outline-variant/15">
            <span>سجل المتابعة الكامل</span>
            <button
              type="button"
              onClick={() => onJumpToTab('students')}
              className="text-primary font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              عرض السجل
            </button>
          </div>
        </div>
      </div>

      {/* Primary Charts Row: Student Completion & Accuracy BarChart (8 cols) + Distribution Donut (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-stretch">
        {/* Chart 1: Student Memorization Completion vs Accuracy */}
        <div className="lg:col-span-8 bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-space-md">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-headline-sm text-base font-bold text-primary">
                نسبة إنجاز الأحاديث المحفوظة مقابل دقة الإتقان لكل طالب
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                مقارنة مباشرة بين نسبة إتمام المقرر ({toArabicDigits(kpis.totalHadiths)} حديثاً) ومعدل
                الدقة في التسميع.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-xl border border-outline-variant/20 shrink-0">
              <button
                type="button"
                onClick={() => setStudentSort('completion')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  studentSort === 'completion'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                ترتيب بالإنجاز
              </button>
              <button
                type="button"
                onClick={() => setStudentSort('accuracy')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  studentSort === 'accuracy'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                ترتيب بالدقة
              </button>
            </div>
          </div>

          {studentBarData.length === 0 ? (
            <div className="h-[290px] flex flex-col items-center justify-center text-center text-sm text-on-surface-variant">
              لا توجد بيانات طلاب ضمن التصفية الحالية.
            </div>
          ) : (
            <>
              <div dir="ltr" className="w-full h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={studentBarData}
                    margin={{ top: 12, right: 12, left: -12, bottom: 16 }}
                    barGap={4}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: palette.axis, fontSize: 11 }}
                      axisLine={{ stroke: palette.grid }}
                      tickLine={false}
                      interval={0}
                      height={42}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: palette.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${toArabicDigits(v)}٪`}
                    />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(147,220,192,0.08)' : 'rgba(11,80,60,0.05)' }}
                      content={<ArabicChartTooltip subtitleKey="memorizedLabel" />}
                    />
                    <Bar
                      dataKey="completionRate"
                      name="نسبة إنجاز الحفظ"
                      fill={palette.emerald}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={28}
                    />
                    <Bar
                      dataKey="averageAccuracy"
                      name="دقة الإتقان"
                      fill={palette.gold}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={28}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-on-surface-variant pt-2 border-t border-outline-variant/15">
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-2.5 rounded-xs"
                    style={{ backgroundColor: palette.emerald }}
                  />
                  <span>نسبة إنجاز الأحاديث المحفوظة (٪)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-2.5 rounded-xs"
                    style={{ backgroundColor: palette.gold }}
                  />
                  <span>متوسط دقة الإتقان (٪)</span>
                </span>
              </div>
            </>
          )}
        </div>

        {/* Chart 2: Student Progress / Status Distribution Donut */}
        <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-space-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-headline-sm text-base font-bold text-primary">
                توزيع مستويات الطلاب
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                تصنيف الطلاب حسب الإنجاز أو التقييم العام.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-xl border border-outline-variant/20 shrink-0">
              <button
                type="button"
                onClick={() => setDonutMode('tiers')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  donutMode === 'tiers'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                الإنجاز
              </button>
              <button
                type="button"
                onClick={() => setDonutMode('status')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  donutMode === 'status'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                التصنيف
              </button>
            </div>
          </div>

          {donutData.length === 0 ? (
            <div className="h-[210px] flex items-center justify-center text-xs text-on-surface-variant">
              لا توجد بيانات للعرض.
            </div>
          ) : (
            <>
              <div dir="ltr" className="w-full h-[210px] relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {donutData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ArabicChartTooltip unit=" طلاب" />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-headline-lg text-2xl font-bold text-primary tabular-nums">
                    {toArabicDigits(kpis.studentCount)}
                  </span>
                  <span className="text-[11px] text-on-surface-variant">إجمالي الطلاب</span>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-outline-variant/15">
                {donutData.map((item) => {
                  const pct =
                    kpis.studentCount > 0 ? Math.round((item.value / kpis.studentCount) * 100) : 0;
                  return (
                    <div
                      key={item.name}
                      className="flex items-center justify-between text-xs gap-2"
                    >
                      <span className="flex items-center gap-2 text-on-surface-variant truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-bold text-primary tabular-nums shrink-0">
                        {toArabicDigits(item.value)} · {toArabicDigits(pct)}٪
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Secondary Charts Row: Exam Scores (6 cols) + Circles & Recitation Trend (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-stretch">
        {/* Chart 3: Exam Average & Highest Scores */}
        <div className="lg:col-span-6 bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-space-md">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-headline-sm text-base font-bold text-primary">
                متوسط درجات الاختبارات وأعلى النتائج
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                تحليل متوسط وأعلى نسبة تحصيل في كل اختبار معتمد تم تسليمه.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJumpToTab('exams')}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              إدارة الاختبارات
            </button>
          </div>

          {examChartData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center px-4 py-8 rounded-xl bg-surface-container-low/60 border border-dashed border-outline-variant/35 space-y-3">
              <span className="material-symbols-outlined text-3xl text-secondary">
                assignment_turned_in
              </span>
              <div className="space-y-1 max-w-sm">
                <p className="text-sm font-bold text-primary">
                  لم تُسجّل درجات اختبارات مكتملة حتى الآن
                </p>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  بمجرد إنشاء اختبار ونشره وتسليم الطلاب لإجاباتهم، سيظهر هنا الرسم البياني لمتوسط
                  الدرجات وأعلى وأدنى تحصيل لكل اختبار تلقائياً.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onJumpToTab('exams')}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-primary hover:bg-primary-container text-on-primary transition-colors cursor-pointer whitespace-nowrap"
              >
                إنشاء أو متابعة الاختبارات
              </button>
            </div>
          ) : (
            <>
              <div dir="ltr" className="w-full h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={examChartData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 12 }}
                    barGap={6}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: palette.axis, fontSize: 11 }}
                      axisLine={{ stroke: palette.grid }}
                      tickLine={false}
                      interval={0}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: palette.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${toArabicDigits(v)}٪`}
                    />
                    <Tooltip content={<ArabicChartTooltip subtitleKey="attemptsLabel" />} />
                    <Bar
                      dataKey="averageScore"
                      name="متوسط الدرجات"
                      fill={palette.emerald}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={32}
                    />
                    <Bar
                      dataKey="highestScore"
                      name="أعلى درجة"
                      fill={palette.gold}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs text-on-surface-variant pt-2 border-t border-outline-variant/15">
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-2.5 rounded-xs"
                    style={{ backgroundColor: palette.emerald }}
                  />
                  <span>متوسط درجات الاختبار (٪)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-2.5 rounded-xs"
                    style={{ backgroundColor: palette.gold }}
                  />
                  <span>أعلى درجة محققة (٪)</span>
                </span>
              </div>
            </>
          )}
        </div>

        {/* Chart 4: Recitation Accuracy Trend (AreaChart) */}
        <div className="lg:col-span-6 bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 flex flex-col justify-between gap-space-md">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-headline-sm text-base font-bold text-primary">
                منحنى دقة التسميعات الأخيرة
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                معتمد: {toArabicDigits(data.summary.approvedRecitationsCount)} · قيد المراجعة:{' '}
                {toArabicDigits(data.summary.pendingRecitationsCount)} · يحتاج إعادة:{' '}
                {toArabicDigits(data.summary.needsRevisionRecitationsCount)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJumpToTab('reviews')}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              قائمة التسميع
            </button>
          </div>

          {recitationTrendData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center text-xs text-on-surface-variant">
              لا توجد تسميعات مسجلة بعد.
            </div>
          ) : (
            <div dir="ltr" className="w-full h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={recitationTrendData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 12 }}
                >
                  <defs>
                    <linearGradient id="recitationAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={palette.emerald} stopOpacity={0.32} />
                      <stop offset="95%" stopColor={palette.emerald} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: palette.axis, fontSize: 11 }}
                    axisLine={{ stroke: palette.grid }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: palette.axis, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${toArabicDigits(v)}٪`}
                  />
                  <Tooltip content={<ArabicChartTooltip subtitleKey="hadithTitle" />} />
                  <Area
                    type="monotone"
                    dataKey="accuracy"
                    name="نسبة دقة التسميع"
                    stroke={palette.emerald}
                    strokeWidth={2.5}
                    fill="url(#recitationAreaGrad)"
                    dot={{ r: 4, fill: palette.gold, strokeWidth: 0 }}
                    activeDot={{ r: 6, fill: palette.emerald }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Circle Performance Comparison Chart */}
      {circleChartData.length > 1 && (
        <div className="bg-surface-container-lowest rounded-2xl p-space-lg border border-outline-variant/25 space-y-space-md">
          <div>
            <h3 className="font-headline-sm text-base font-bold text-primary">
              مقارنة الإنجاز والدقة بين الحلقات والمجموعات
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              متوسط نسبة إنجاز الأحاديث المحفوظة ومتوسط دقة التسميع في كل حلقة.
            </p>
          </div>
          <div dir="ltr" className="w-full h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={circleChartData}
                margin={{ top: 8, right: 16, left: -10, bottom: 12 }}
                barGap={6}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: palette.axis, fontSize: 11 }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: palette.axis, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${toArabicDigits(v)}٪`}
                />
                <Tooltip content={<ArabicChartTooltip subtitleKey="studentsLabel" />} />
                <Bar
                  dataKey="avgCompletionRate"
                  name="متوسط نسبة الإنجاز"
                  fill={palette.emerald}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={34}
                />
                <Bar
                  dataKey="avgAccuracy"
                  name="متوسط الدقة"
                  fill={palette.gold}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={34}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* High-Density Student Progress Summary Table */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/25 overflow-hidden">
        <div className="px-space-lg py-space-md border-b border-outline-variant/20 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-headline-sm text-base font-bold text-primary">
              ملخص تقدم الطلاب التفصيلي
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              عرض {toArabicDigits(filteredStudents.length)} طالباً مرتّبين حسب{' '}
              {studentSort === 'completion' ? 'نسبة الإنجاز' : 'دقة الإتقان'}.
            </p>
          </div>
          <span className="text-xs text-on-surface-variant tabular-nums">
            المقرر المعتمد: {toArabicDigits(kpis.totalHadiths)} حديثاً
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-outline-variant/20 bg-surface-container-low/60 text-xs font-bold text-secondary">
                <th className="py-3 px-4">الطالب</th>
                <th className="py-3 px-4">الحلقة / المجموعة</th>
                <th className="py-3 px-4">إنجاز الأحاديث المحفوظة</th>
                <th className="py-3 px-4">دقة التسميع</th>
                <th className="py-3 px-4">متوسط الاختبارات</th>
                <th className="py-3 px-4">التصنيف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/15">
              {filteredStudents.map((s) => (
                <tr
                  key={s.id}
                  className="hover:bg-surface-container-low/50 transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="font-bold text-primary">{s.name}</div>
                    <div className="text-[11px] text-on-surface-variant tabular-nums">
                      {s.id} · آخر نشاط: {s.lastActive}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-on-surface-variant">{s.circle}</td>
                  <td className="py-3 px-4 min-w-[190px]">
                    <div className="flex items-center justify-between text-xs mb-1 tabular-nums">
                      <span className="font-bold text-primary">
                        {toArabicDigits(s.completionRate)}٪
                      </span>
                      <span className="text-on-surface-variant">
                        {toArabicDigits(s.memorizedCount)} / {toArabicDigits(kpis.totalHadiths)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, s.completionRate)}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 font-bold text-primary tabular-nums">
                    {s.averageAccuracy > 0 ? `${toArabicDigits(s.averageAccuracy)}٪` : '—'}
                  </td>
                  <td className="py-3 px-4 font-bold text-primary tabular-nums">
                    {s.examAverage !== null ? (
                      <span>
                        {toArabicDigits(s.examAverage)}٪{' '}
                        <span className="text-[11px] font-normal text-on-surface-variant">
                          ({toArabicDigits(s.examCount)})
                        </span>
                      </span>
                    ) : (
                      <span className="text-on-surface-variant font-normal">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-bold">
                    <span
                      className={
                        s.status === 'متميز'
                          ? 'text-primary'
                          : s.status === 'منتظم'
                          ? 'text-secondary'
                          : 'text-error'
                      }
                    >
                      {s.status}
                    </span>
                    {s.hasCertificate && (
                      <span className="text-on-surface-variant font-normal"> · مجاز</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
