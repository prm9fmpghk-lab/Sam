import { useState } from 'react';
import type { Certificate } from '../types';
import { PARTNER_LOGOS, toArabicDigits } from '../data/constants';
import { ResilientImage } from './ResilientImage';

interface VerificationViewProps {
  certificates: Certificate[];
  totalHadithsCount?: number;
}

export function VerificationView({ certificates, totalHadithsCount = 109 }: VerificationViewProps) {
  const [query, setQuery] = useState('');
  const [searchedQuery, setSearchedQuery] = useState('');

  const matchedCert = certificates.find(
    (c) =>
      c.id.toLowerCase() === searchedQuery.trim().toLowerCase() ||
      c.nationalId.trim() === searchedQuery.trim()
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchedQuery(query);
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-margin py-space-xl space-y-space-xl">
      {/* Search Card */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-md border border-outline-variant/20 text-center space-y-space-md no-print">
        <div className="w-14 h-14 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-3xl">verified_user</span>
        </div>
        <div>
          <h1 className="font-headline-xl text-2xl sm:text-3xl font-bold text-primary">
            بوابة التحقق من شهادات الإتقان المعتمدة
          </h1>
          <p className="text-sm text-on-surface-variant mt-1 max-w-xl mx-auto">
            أدخل الرقم المرجعي للشهادة أو رقم الهوية الأكاديمية للتحقق الفوري من صحة الإجازة
            وصلاحيتها.
          </p>
        </div>

        <form onSubmit={handleSearch} className="max-w-xl mx-auto flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="أدخل رمز الشهادة أو الرقم الأكاديمي"
            className="flex-1 bg-surface-container-low border border-outline-variant/40 rounded-xl px-4 py-3 text-sm text-center sm:text-right font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="submit"
            className="bg-primary hover:bg-primary-container text-on-primary px-space-xl py-3 rounded-xl text-sm font-semibold cursor-pointer transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-lg">search</span>
            <span>تحقق الآن</span>
          </button>
        </form>

        {/* Quick Certificates Strip (only when issued certificates exist) */}
        {certificates.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-on-surface-variant pt-1">
            <span>أحدث الشهادات المعتمدة:</span>
            {certificates.slice(0, 4).map((cert) => (
              <button
                key={cert.id}
                type="button"
                onClick={() => {
                  setQuery(cert.id);
                  setSearchedQuery(cert.id);
                }}
                className="px-2.5 py-1 rounded-md bg-surface-container-low hover:bg-secondary-container text-primary font-semibold transition-colors cursor-pointer tabular-nums"
              >
                {cert.id}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Result Display */}
      {searchedQuery.trim() && !matchedCert ? (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl border border-error/30 text-center space-y-2">
          <span className="material-symbols-outlined text-4xl text-error">error_outline</span>
          <h2 className="font-headline-sm text-lg font-bold text-primary">
            لم يتم العثور على شهادة مطابقة للرمز المدخل
          </h2>
          <p className="text-sm text-on-surface-variant">
            يرجى التأكد من صحة الرقم المرجعي ({searchedQuery}) أو مراجعة المشرف الأكاديمي.
          </p>
        </div>
      ) : matchedCert ? (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl sm:p-10 shadow-xl border-2 border-secondary/40 relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-l from-primary via-secondary to-primary" />

          {/* Logos Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-space-lg border-b border-outline-variant/30">
            <div className="flex items-center gap-3">
              <ResilientImage
                src={PARTNER_LOGOS.rusookh}
                alt="مجموعة الرسوخ"
                fallbackText="الرسوخ"
                className="w-12 h-12 object-contain rounded-lg p-1 bg-surface-container-low dark:bg-[#f5f1e8]"
              />
              <ResilientImage
                src={PARTNER_LOGOS.ithra}
                alt="إثراء المعرفة"
                fallbackText="إثراء"
                className="w-14 h-12 object-contain rounded-lg p-1 bg-surface-container-low dark:bg-[#f5f1e8]"
              />
              <ResilientImage
                src={PARTNER_LOGOS.taseel}
                alt="مركز تأصيل"
                fallbackText="تأصيل"
                className="w-12 h-12 object-contain rounded-lg p-1 bg-surface-container-low dark:bg-[#f5f1e8]"
              />
            </div>

            <div className="text-left">
              <span className="text-xs font-bold text-secondary block">الرقم المرجعي للشهادة</span>
              <span className="font-headline-sm text-base font-bold text-primary tabular-nums">
                {matchedCert.id}
              </span>
            </div>
          </div>

          {/* Certificate Body */}
          <div className="py-space-xl text-center space-y-space-md">
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-primary bg-primary-fixed/40 px-4 py-1.5 rounded-lg">
              <span className="material-symbols-outlined text-base">verified</span>
              <span>حالة الشهادة: {matchedCert.status}</span>
            </div>

            <h2 className="font-headline-xl text-2xl sm:text-3xl font-bold text-primary">
              شهادة إتقان وحفظ في أحاديث العقيدة
            </h2>

            <p className="text-sm sm:text-base text-on-surface-variant max-w-2xl mx-auto leading-relaxed">
              تشهد اللجنة العلمية بمجموعة الرسوخ ومركز تأصيل بأن الدارس / الدارسة:
            </p>

            <div className="font-headline-xl text-2xl sm:text-4xl font-bold text-secondary py-2">
              {matchedCert.studentName}
            </div>

            <p className="text-sm sm:text-base text-on-surface max-w-2xl mx-auto leading-relaxed">
              قد أتمّ حفظ واستظهار وضبط{' '}
              <span className="font-bold text-primary">{matchedCert.trackTitle}</span> بنسبة
              إتقان بلغت{' '}
              <span className="font-bold text-primary tabular-nums">
                {toArabicDigits(matchedCert.accuracy)}٪
              </span>
              .
            </p>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md pt-space-lg border-t border-outline-variant/30 text-center">
            <div className="bg-surface-container-low p-space-md rounded-xl">
              <span className="text-xs text-secondary font-bold block">تاريخ الاعتماد</span>
              <span className="text-sm font-bold text-primary block mt-0.5">
                {matchedCert.completionDateHijri}
              </span>
              <span className="text-xs text-on-surface-variant">
                ({matchedCert.completionDateGregorian})
              </span>
            </div>

            <div className="bg-surface-container-low p-space-md rounded-xl">
              <span className="text-xs text-secondary font-bold block">المشرف المجيز</span>
              <span className="text-sm font-bold text-primary block mt-0.5">
                {matchedCert.supervisorName}
              </span>
              <span className="text-xs text-on-surface-variant">{matchedCert.issuer}</span>
            </div>

            <div className="bg-surface-container-low p-space-md rounded-xl">
              <span className="text-xs text-secondary font-bold block">عدد الأحاديث المجازة</span>
              <span className="text-xl font-bold text-primary block mt-0.5 tabular-nums">
                {toArabicDigits(matchedCert.memorizedCount)} / {toArabicDigits(totalHadithsCount)}
              </span>
            </div>
          </div>

          <div className="mt-space-lg flex justify-center no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-primary hover:bg-primary-container text-on-primary px-space-lg py-space-xs rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
            >
              <span className="material-symbols-outlined text-lg">print</span>
              <span>طباعة أو حفظ الشهادة PDF</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
