import { useEffect, useRef, useState } from 'react';
import type { Hadith, HadithAudioCollection } from '../types';
import { formatSeconds, SUGGESTED_RECITERS, toArabicDigits } from '../data/constants';

export const MAX_RECITERS_PER_HADITH = 10;

interface ReciterQuickAddCardProps {
  hadith: Hadith;
  collection?: HadithAudioCollection;
  onUploadReciterFile: (
    hadithId: number,
    reciterName: string,
    file: Blob,
    fileName: string
  ) => Promise<void>;
  onSaveReciterUrl?: (
    hadithId: number,
    reciterName: string,
    url: string,
    label?: string
  ) => Promise<void>;
  onSetActiveReciter: (hadithId: number, reciterId: string) => Promise<void>;
  onDeleteReciterTrack: (hadithId: number, reciterId: string) => Promise<void>;
  onShowToast: (title: string, description: string, icon?: string) => void;
  showUrlOption?: boolean;
}

export function ReciterQuickAddCard({
  hadith,
  collection,
  onUploadReciterFile,
  onSaveReciterUrl,
  onSetActiveReciter,
  onDeleteReciterTrack,
  onShowToast,
  showUrlOption = false,
}: ReciterQuickAddCardProps) {
  const [inputMode, setInputMode] = useState<'upload' | 'record'>('upload');
  const [reciterName, setReciterName] = useState('');
  const [nameError, setNameError] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [urlDraft, setUrlDraft] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);

  const tracks = collection?.tracks || [];
  const activeTrack =
    tracks.find((t) => t.reciterId === collection?.activeReciterId) || tracks[0];
  const existingNames = new Set(tracks.map((t) => t.reciterName.trim()));
  const trimmedName = reciterName.trim();
  const isUpdatingExisting = Boolean(trimmedName && existingNames.has(trimmedName));
  const isAtCap = !isUpdatingExisting && tracks.length >= MAX_RECITERS_PER_HADITH;

  // Reset form errors & stop any active recording if supervisor switches hadith
  useEffect(() => {
    setNameError('');
    setUrlDraft('');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = true;
      mediaRecorderRef.current.stop();
    }
  }, [hadith.id]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const validateReciterName = (): string | null => {
    const clean = reciterName.trim();
    if (clean.length < 2) {
      setNameError('يرجى كتابة اسم القارئ أولاً قبل رفع الصوت أو تسجيله.');
      nameInputRef.current?.focus();
      onShowToast('اسم القارئ مطلوب', 'اكتب اسم القارئ أولاً ثم ارفع أو سجّل الصوت.', 'info');
      return null;
    }
    setNameError('');
    return clean;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const cleanName = validateReciterName();
    if (!cleanName) return;

    try {
      setIsUploading(true);
      await onUploadReciterFile(hadith.id, cleanName, file, file.name);
      setReciterName('');
      setNameError('');
    } catch (err) {
      onShowToast(
        'تعذر رفع الملف الصوتي',
        err instanceof Error ? err.message : 'يرجى المحاولة مرة أخرى.',
        'error'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleStartRecording = async () => {
    const cleanName = validateReciterName();
    if (!cleanName) return;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onShowToast('غير مدعوم', 'المتصفح الحالي لا يدعم التسجيل المباشر من الميكروفون.', 'mic_off');
      return;
    }

    const targetHadithId = hadith.id;
    const targetDispNum = hadith.displayNumber ?? hadith.id;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const chosenMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const wasCancelled = cancelRecordingRef.current;
        setIsRecording(false);
        setRecordingSeconds(0);

        if (wasCancelled) {
          recordedChunksRef.current = [];
          return;
        }

        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];

        if (blob.size > 0) {
          try {
            setIsUploading(true);
            await onUploadReciterFile(
              targetHadithId,
              cleanName,
              blob,
              `تسجيل مباشر - ${cleanName} - الحديث ${toArabicDigits(targetDispNum)}.${ext}`
            );
            setReciterName('');
            setNameError('');
          } catch (err) {
            onShowToast(
              'تعذر حفظ التسجيل المباشر',
              err instanceof Error ? err.message : 'يرجى المحاولة مرة أخرى.',
              'error'
            );
          } finally {
            setIsUploading(false);
          }
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
    } catch {
      onShowToast(
        'تعذر الوصول للميكروفون',
        'يرجى السماح بصلاحية الميكروفون في المتصفح ثم المحاولة مجدداً.',
        'mic_off'
      );
    }
  };

  const handleStopAndUploadRecording = () => {
    cancelRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleCancelRecording = () => {
    cancelRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const unusedSuggestions = SUGGESTED_RECITERS.filter((n) => !existingNames.has(n));

  return (
    <div className="space-y-4">
      {/* Assigned Reciters List */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-primary flex items-center gap-1.5">
            <span className="material-symbols-outlined text-lg text-secondary">
              record_voice_over
            </span>
            <span>القراء المتاحون للطلاب في هذا الحديث</span>
          </h4>
          <span className="text-xs font-bold text-secondary tabular-nums">
            {toArabicDigits(tracks.length)} قارئ
          </span>
        </div>

        {tracks.length > 0 ? (
          <div className="space-y-2">
            {tracks.map((track) => {
              const isActive = track.reciterId === activeTrack?.reciterId;
              return (
                <div
                  key={track.reciterId}
                  className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isActive
                      ? 'bg-primary/5 border-primary'
                      : 'bg-surface-container-low/70 border-outline-variant/25'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-primary">{track.reciterName}</span>
                      {isActive && (
                        <span className="text-[11px] font-bold bg-primary text-on-primary px-2 py-0.5 rounded-md">
                          القارئ الافتراضي عند الطلاب
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-on-surface-variant truncate mt-0.5">
                      {track.fileName}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <audio controls src={track.src} className="h-8 max-w-[210px]" />
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onSetActiveReciter(hadith.id, track.reciterId)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary hover:bg-primary-container text-on-primary cursor-pointer"
                      >
                        تعيين كافتراضي
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteReciterTrack(hadith.id, track.reciterId)}
                      title="حذف صوت القارئ"
                      className="p-1.5 rounded-lg text-error hover:bg-error-container cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-surface-container-low rounded-xl p-4 text-xs text-on-surface-variant text-center border border-dashed border-outline-variant/40">
            لا توجد أصوات قراء مضافة لهذا الحديث بعد. أضف قارئاً جديداً من النموذج أدناه ليظهر للطلاب فوراً.
          </div>
        )}
      </div>

      {/* Add New Reciter Form (Two Modes: Upload Audio or Direct Recording) */}
      <div className="bg-surface-container-low rounded-2xl p-space-md border border-primary/20 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-lg text-secondary">
                person_add
              </span>
              <span>إضافة قارئ جديد للحديث رقم {toArabicDigits(hadith.displayNumber ?? hadith.id)}</span>
            </h4>
            <p className="text-[11px] text-on-surface-variant mt-0.5">
              اكتب اسم القارئ واختر رفع ملف صوتي أو التسجيل المباشر ليُرفع فوراً ويظهر للطلاب في بوابة الطالب.
            </p>
          </div>
          {isAtCap && (
            <span className="text-xs font-bold text-error">
              تم بلوغ الحد الأقصى ({toArabicDigits(MAX_RECITERS_PER_HADITH)} قراء)
            </span>
          )}
        </div>

        {/* Step 1: Reciter Name Input */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-on-surface">
            ١. اسم القارئ الجديد <span className="text-error">*</span>
          </label>
          <input
            ref={nameInputRef}
            type="text"
            disabled={isRecording || isUploading}
            value={reciterName}
            onChange={(e) => {
              setReciterName(e.target.value);
              if (nameError) setNameError('');
            }}
            placeholder="اكتب اسم القارئ (مثال: الشيخ محمد بن صالح ...)"
            className={`w-full bg-surface-container-lowest border rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50 ${
              nameError ? 'border-error ring-1 ring-error' : 'border-outline-variant/40'
            }`}
          />
          {nameError && (
            <p className="text-xs font-semibold text-error flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">error</span>
              <span>{nameError}</span>
            </p>
          )}
          {isUpdatingExisting && (
            <p className="text-xs font-semibold text-secondary flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">info</span>
              <span>هذا القارئ مضاف مسبقاً لهذا الحديث، وسيتم تحديث تسجيله بالملف الجديد.</span>
            </p>
          )}
          {unusedSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-on-surface-variant">اقتراحات سريعة:</span>
              {unusedSuggestions.map((name) => (
                <button
                  key={name}
                  type="button"
                  disabled={isRecording || isUploading}
                  onClick={() => {
                    setReciterName(name);
                    setNameError('');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                    reciterName === name
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary border border-outline-variant/30'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Step 2: Two Modes Switcher (Upload Audio vs Direct Mic Recording) */}
        <div className="space-y-2.5">
          <span className="block text-xs font-bold text-on-surface">
            ٢. اختر طريقة إضافة الصوت:
          </span>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isRecording || isUploading}
              onClick={() => setInputMode('upload')}
              className={`px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition-all cursor-pointer disabled:opacity-50 ${
                inputMode === 'upload'
                  ? 'bg-primary text-on-primary border-primary shadow-sm'
                  : 'bg-surface-container-lowest text-primary border-outline-variant/30 hover:bg-surface-container-high'
              }`}
            >
              <span className="material-symbols-outlined text-lg">upload_file</span>
              <span>رفع ملف صوتي</span>
            </button>

            <button
              type="button"
              disabled={isUploading}
              onClick={() => setInputMode('record')}
              className={`px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition-all cursor-pointer disabled:opacity-50 ${
                inputMode === 'record'
                  ? 'bg-secondary text-on-secondary border-secondary shadow-sm'
                  : 'bg-surface-container-lowest text-primary border-outline-variant/30 hover:bg-surface-container-high'
              }`}
            >
              <span className="material-symbols-outlined text-lg">mic</span>
              <span>تسجيل صوت مباشرة</span>
            </button>
          </div>

          {/* Mode A: Upload Audio File Directly */}
          {inputMode === 'upload' && (
            <div className="bg-surface-container-lowest rounded-xl p-4 border border-dashed border-primary/35 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-center sm:text-right">
                <p className="text-xs sm:text-sm font-bold text-primary">
                  اختر ملف الصوت وسيُرفع مباشرة إلى هذا الحديث
                </p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  يدعم صيغ MP3 و M4A و WAV و OGG و WebM (حتى ٢٥ ميجابايت) ويصل للطلاب فوراً.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isAtCap || isUploading}
                onClick={() => {
                  if (!validateReciterName()) return;
                  fileInputRef.current?.click();
                }}
                className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-primary hover:bg-primary-container disabled:opacity-40 text-on-primary flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
              >
                <span className="material-symbols-outlined text-lg">
                  {isUploading ? 'progress_activity' : 'cloud_upload'}
                </span>
                <span>{isUploading ? 'جاري الرفع للحديث...' : 'اختر الصوت وارفعه فوراً'}</span>
              </button>
            </div>
          )}

          {/* Mode B: Direct Microphone Recording */}
          {inputMode === 'record' && (
            <div className="bg-surface-container-lowest rounded-xl p-4 border border-dashed border-secondary/45 space-y-3">
              {!isRecording ? (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-center sm:text-right">
                    <p className="text-xs sm:text-sm font-bold text-primary">
                      سجّل قراءة الحديث مباشرة من الميكروفون
                    </p>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      فور إيقاف التسجيل يُرفع الصوت مباشرة باسم القارئ إلى هذا الحديث ويظهر للطلاب.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isAtCap || isUploading}
                    onClick={handleStartRecording}
                    className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-secondary hover:opacity-90 disabled:opacity-40 text-on-secondary flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
                  >
                    <span className="material-symbols-outlined text-lg">
                      {isUploading ? 'progress_activity' : 'mic'}
                    </span>
                    <span>{isUploading ? 'جاري حفظ التسجيل...' : 'بدء التسجيل المباشر'}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-error animate-pulse shrink-0" />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-error">
                        جاري التسجيل بصوت «{reciterName.trim()}» — {formatSeconds(recordingSeconds)}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        اقرأ الحديث بوضوح ثم اضغط إيقاف ورفع مباشر للحديث.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleStopAndUploadRecording}
                      className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-primary hover:bg-primary-container text-on-primary flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <span className="material-symbols-outlined text-base">stop_circle</span>
                      <span>إيقاف ورفع مباشر</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelRecording}
                      className="px-3 py-2 rounded-xl text-xs font-semibold bg-surface-container-high hover:bg-error-container hover:text-on-error-container cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional Direct Audio URL (in Audio Tab) */}
          {showUrlOption && onSaveReciterUrl && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <input
                type="url"
                disabled={isAtCap || isRecording || isUploading}
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="أو ألصق رابطاً مباشراً (HTTPS) لملف MP3 / M4A لهذا القارئ..."
                className="flex-1 bg-surface-container-lowest border border-outline-variant/30 rounded-lg px-3 py-2 text-xs disabled:opacity-50"
              />
              <button
                type="button"
                disabled={isAtCap || isRecording || isUploading || !urlDraft.trim()}
                onClick={async () => {
                  const cleanName = validateReciterName();
                  if (!cleanName) return;
                  try {
                    setIsUploading(true);
                    await onSaveReciterUrl(hadith.id, cleanName, urlDraft.trim());
                    setUrlDraft('');
                    setReciterName('');
                  } catch (err) {
                    onShowToast(
                      'تعذر ربط الصوت',
                      err instanceof Error ? err.message : 'تحقق من الرابط.',
                      'error'
                    );
                  } finally {
                    setIsUploading(false);
                  }
                }}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-secondary-container text-on-secondary-fixed disabled:opacity-40 cursor-pointer"
              >
                ربط الرابط واعتماده
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
