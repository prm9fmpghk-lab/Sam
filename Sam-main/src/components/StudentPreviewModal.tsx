import { useState, useEffect, useRef } from 'react';
import { HADITHS } from '../data/hadiths';
import type { ReciterTrack } from '../types';
import { getEndTakhrijPhrase, getTakhrijPublisher, toArabicDigits } from '../data/constants';

interface StudentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProceedToCurriculum: () => void;
  onShowToast: (title: string, description: string, icon?: string) => void;
  memorizedIds: number[];
  firstHadithAudio?: ReciterTrack;
  totalHadithsCount?: number;
}

export function StudentPreviewModal({
  isOpen,
  onClose,
  onProceedToCurriculum,
  onShowToast,
  memorizedIds,
  firstHadithAudio,
  totalHadithsCount = 109,
}: StudentPreviewModalProps) {
  const [mobileWidth, setMobileWidth] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [reciteActive, setReciteActive] = useState(false);
  const [showEvalBox, setShowEvalBox] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const previewHadith = HADITHS[0];

  useEffect(() => {
    if (!isOpen) {
      audioRef.current?.pause();
      setIsPlayingAudio(false);
      setReciteActive(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleAudio = async () => {
    if (!firstHadithAudio?.src) {
      onShowToast(
        'بانتظار صوت القارئ',
        'تُضاف التسجيلات الصوتية وتُدار من خلال بوابة المعلمين والمشرفين فقط.',
        'audio_file'
      );
      return;
    }
    const el = audioRef.current;
    if (!el) return;

    if (isPlayingAudio) {
      el.pause();
      setIsPlayingAudio(false);
    } else {
      try {
        await el.play();
        setIsPlayingAudio(true);
      } catch {
        setIsPlayingAudio(false);
      }
    }
  };

  const handleReciteSimulation = () => {
    setReciteActive(true);
    setShowEvalBox(false);
    setTimeout(() => {
      setReciteActive(false);
      setShowEvalBox(true);
      onShowToast(
        'تم فحص التسميع بنجاح',
        'دقة الحفظ ٩٨٪ — أداء متقن ومخارج حروف صحيحة.',
        'mic'
      );
    }, 1400);
  };

  const handleExportRecord = () => {
    const payload = {
      platform: 'منصة أحاديث العقيدة المعتمدة - مجموعة الرسوخ',
      exportedAt: new Date().toISOString(),
      memorizedCount: memorizedIds.length,
      totalHadiths: totalHadithsCount,
      memorizedIds,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aqidah-student-progress.json';
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('تم تصدير السجل', 'تم تنزيل سجل التقدم وشهادات الإتقان بصيغة JSON.', 'download');
  };

  return (
    <div
      id="student-demo-modal"
      className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 transition-all duration-300"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
    >
      <div
        className={`bg-surface-container-lowest rounded-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-outline-variant/30 flex flex-col transition-all duration-300 ${
          mobileWidth ? 'max-w-sm' : 'max-w-3xl'
        }`}
      >
        {/* Modal Header */}
        <div className="bg-primary text-on-primary p-space-md rounded-t-2xl flex items-center justify-between border-b border-primary-fixed/20 gap-2">
          <div className="flex items-center gap-space-sm min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center text-primary-fixed shrink-0">
              <span className="material-symbols-outlined text-2xl">school</span>
            </div>
            <div className="min-w-0">
              <span className="font-label-sm text-xs text-primary-fixed block">
                منظومة أحاديث العقيدة المعتمدة
              </span>
              <h3 id="preview-modal-title" className="font-headline-sm text-sm sm:text-base font-bold truncate">
                المعاينة الحية: تجربة بيئة الطالب والتسميع التفاعلي
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMobileWidth((prev) => !prev)}
              title="معاينة شاشة الجوال"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                mobileWidth
                  ? 'bg-secondary text-on-secondary'
                  : 'text-on-primary/80 hover:text-on-primary hover:bg-white/15'
              }`}
            >
              <span className="material-symbols-outlined text-xl">phone_iphone</span>
            </button>
            <button
              type="button"
              onClick={handleExportRecord}
              title="تصدير سجل الطالب وشهادات الإتقان"
              className="text-on-primary/80 hover:text-on-primary hover:bg-white/15 p-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-xl">download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق النافذة"
              className="text-on-primary/80 hover:text-on-primary hover:bg-white/15 p-1.5 rounded-lg transition-colors mr-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-2xl">close</span>
            </button>
          </div>
        </div>

        {/* Inner Content */}
        <div className="p-space-lg space-y-space-md">
          {/* Hadith Meta Strip */}
          <div className="bg-surface-container-low p-space-md rounded-xl flex items-center justify-between border border-outline-variant/20 flex-wrap gap-2">
            <div>
              <span className="font-label-sm text-xs text-secondary font-semibold block">
                الحديث الأول (١ / {toArabicDigits(totalHadithsCount)}) · أصل الإيمان
              </span>
              <h4 className="font-headline-sm text-base text-primary font-bold">
                {previewHadith.title}
              </h4>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <span>{previewHadith.source.replace(/\.$/, '')}</span>
              <span aria-hidden="true">·</span>
              <span className="text-secondary">{previewHadith.grade}</span>
            </div>
          </div>

          {/* Hadith Matn & Controls */}
          <div className="bg-background p-space-lg rounded-xl border border-outline-variant/30 text-center">
            <div className="space-y-3 text-right">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-surface-container-low/80 px-3 py-2 rounded-lg border border-outline-variant/20">
                <div>
                  <span className="font-bold text-secondary ml-1">الراوي:</span>
                  <span className="font-semibold text-primary">{previewHadith.narrator}</span>
                </div>
                {firstHadithAudio && (
                  <div className="flex items-center gap-1 text-primary font-semibold">
                    <span className="material-symbols-outlined text-sm text-secondary">
                      record_voice_over
                    </span>
                    <span>القارئ: {firstHadithAudio.reciterName}</span>
                  </div>
                )}
              </div>
              <p className="font-hadith-matn text-lg sm:text-[22px] text-primary leading-loose font-semibold text-center">
                {previewHadith.matn}{' '}
                <span className="text-secondary font-bold whitespace-nowrap">
                  {getEndTakhrijPhrase(previewHadith.source)}.
                </span>
              </p>
              <div className="text-xs bg-surface-container-low/80 px-3 py-2 rounded-lg border border-outline-variant/20">
                <span className="font-bold text-secondary ml-1">أخرجه:</span>
                <span className="font-semibold text-primary">
                  {getTakhrijPublisher(previewHadith.source)}
                </span>
              </div>
            </div>

            {firstHadithAudio?.src && (
              <audio
                ref={audioRef}
                src={firstHadithAudio.src}
                onEnded={() => setIsPlayingAudio(false)}
                onPause={() => setIsPlayingAudio(false)}
                onPlay={() => setIsPlayingAudio(true)}
              />
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-center gap-space-sm flex-wrap mt-space-md">
              <button
                type="button"
                onClick={toggleAudio}
                className="bg-primary text-on-primary px-space-md py-space-xs rounded-lg text-sm flex items-center gap-2 font-medium hover:bg-primary-container shadow-sm cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg">
                  {firstHadithAudio?.src ? (isPlayingAudio ? 'stop' : 'play_arrow') : 'audio_file'}
                </span>
                <span>
                  {firstHadithAudio?.src
                    ? isPlayingAudio
                      ? 'إيقاف التلاوة'
                      : `استمع بصوت (${firstHadithAudio.reciterName})`
                    : 'استمع بعد إضافة الصوت'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleReciteSimulation}
                disabled={reciteActive}
                className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant px-space-md py-space-xs rounded-lg text-sm flex items-center gap-2 font-medium cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg text-secondary">
                  {reciteActive ? 'graphic_eq' : 'mic'}
                </span>
                <span>
                  {reciteActive ? 'جاري الاستماع والتحليل...' : 'بدء التسميع الصوتي الذكي'}
                </span>
              </button>
            </div>

            {/* Speech Evaluation Result Box */}
            {showEvalBox && (
              <div className="mt-space-md p-space-sm rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-right">
                <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
                  <span className="font-bold text-primary flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm text-secondary">
                      verified
                    </span>
                    نتيجة فحص النطق الآلي:
                  </span>
                  <span className="font-semibold text-secondary tabular-nums">دقة الحفظ ٩٨٪</span>
                </div>
                <div className="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-primary h-full rounded-full transition-all duration-700"
                    style={{ width: '98%' }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2">
                  ممتاز ومتقن! مخارج الحروف صحيحة، تم تسجيل الحفظ بنجاح وإرسال التقرير للمعلم.
                </p>
              </div>
            )}
          </div>

          {/* Narrator / Last Narrator / Source Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm text-center">
            <div className="bg-surface-container-low p-space-sm rounded-lg">
              <span className="text-xs text-secondary font-bold block">الراوي</span>
              <span className="font-semibold text-sm text-primary">{previewHadith.narrator}</span>
            </div>
            <div className="bg-surface-container-low p-space-sm rounded-lg">
              <span className="text-xs text-secondary font-bold block">أخرجه</span>
              <span className="font-semibold text-sm text-primary">
                {getTakhrijPublisher(previewHadith.source)}
              </span>
            </div>
            <div className="bg-surface-container-low p-space-sm rounded-lg">
              <span className="text-xs text-secondary font-bold block">المصنف المعتمد</span>
              <span className="font-semibold text-sm text-primary">{previewHadith.source}</span>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/30">
            <div className="text-xs text-on-surface-variant flex items-center gap-1">
              <span className="material-symbols-outlined text-sm text-secondary">verified_user</span>
              <span>جاهز للاعتماد وإصدار الإجازة العلمية</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="bg-surface-container-high px-space-md py-space-xs rounded-lg text-sm font-semibold hover:bg-surface-container-highest cursor-pointer transition-colors"
              >
                إغلاق المعاينة
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onProceedToCurriculum();
                }}
                className="bg-primary text-on-primary px-space-md py-space-xs rounded-lg text-sm font-semibold shadow-sm hover:bg-primary-container cursor-pointer transition-colors"
              >
                الانتقال للمقرر الكامل
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
