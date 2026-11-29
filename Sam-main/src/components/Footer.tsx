import type { ViewRoute } from '../types';

interface FooterProps {
  onNavigate: (route: ViewRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="w-full bg-surface-container-low py-space-lg shadow-[0_-1px_6px_rgba(0,0,0,0.02)] mt-auto no-print">
      <div className="max-w-7xl mx-auto px-margin flex flex-col md:flex-row items-center justify-between gap-space-md">
        <div className="flex flex-wrap items-center justify-center md:justify-start gap-space-md font-label-md text-label-md text-on-surface-variant">
          <button
            type="button"
            onClick={() => onNavigate('institutional-partners')}
            className="flex items-center gap-space-xs hover:text-primary transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-secondary text-sm">verified</span>
            <span>مجموعة الرسوخ</span>
          </button>
          <span className="hidden sm:inline text-outline-variant">•</span>
          <button
            type="button"
            onClick={() => onNavigate('institutional-partners')}
            className="hover:text-primary transition-colors cursor-pointer"
          >
            إثراء المعرفة التعليمية بالمشعلية
          </button>
          <span className="hidden sm:inline text-outline-variant">•</span>
          <button
            type="button"
            onClick={() => onNavigate('institutional-partners')}
            className="hover:text-primary transition-colors cursor-pointer"
          >
            مركز تأصيل للتعليم والتأهيل العلمي
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-center md:justify-end gap-3">
          <a
            href="/api/export/html"
            download="aqidah-hadith-portal.html"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-lowest hover:bg-surface-container-high text-primary border border-outline-variant/30 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base">download</span>
            <span>تحميل نسخة HTML</span>
          </a>
          <div className="font-label-sm text-label-sm text-on-surface-variant text-center md:text-left">
            © ١٤٤٦هـ - منصة حفظ ومراجعة أحاديث العقيدة. جميع الحقوق محفوظة.
          </div>
        </div>
      </div>
    </footer>
  );
}
