import { useState, useEffect, useRef } from 'react';
import type { Chapter, Hadith, HadithAudioCollection } from '../types';
import { getEndTakhrijPhrase, getTakhrijPublisher, toArabicDigits } from '../data/constants';
import { ReciterQuickAddCard } from './ReciterQuickAddCard';

interface CurriculumManagerTabProps {
  chapters: Chapter[];
  hadiths: Hadith[];
  customAudios: Record<number, HadithAudioCollection>;
  onCreateChapter: (payload: {
    title: string;
    subtitle: string;
    description: string;
    icon?: string;
  }) => Promise<void>;
  onUpdateChapter: (
    id: number,
    payload: { title: string; subtitle: string; description: string; icon?: string }
  ) => Promise<void>;
  onReorderChapters: (orderedIds: number[]) => Promise<void>;
  onDeleteChapter: (id: number, moveToChapterId?: number) => Promise<void>;
  onCreateHadith: (payload: Omit<Hadith, 'id' | 'durationSeconds'>) => Promise<void>;
  onUpdateHadith: (id: number, payload: Partial<Omit<Hadith, 'id'>>) => Promise<void>;
  onReorderHadiths: (orderedIds: number[]) => Promise<void>;
  onDeleteHadith: (id: number) => Promise<void>;
  onUploadReciterFile: (
    hadithId: number,
    reciterName: string,
    file: Blob,
    fileName: string
  ) => Promise<void>;
  onSetActiveReciter: (hadithId: number, reciterId: string) => Promise<void>;
  onDeleteReciterTrack: (hadithId: number, reciterId: string) => Promise<void>;
  onShowToast: (title: string, description: string, icon?: string) => void;
}

const CHAPTER_ICONS = [
  { id: 'auto_stories', label: 'كتاب' },
  { id: 'mosque', label: 'مسجد' },
  { id: 'menu_book', label: 'مصحف/متن' },
  { id: 'balance', label: 'ميزان' },
  { id: 'verified', label: 'توثيق' },
  { id: 'shield', label: 'درع المنهج' },
];

export function CurriculumManagerTab({
  chapters,
  hadiths,
  customAudios,
  onCreateChapter,
  onUpdateChapter,
  onReorderChapters,
  onDeleteChapter,
  onCreateHadith,
  onUpdateHadith,
  onReorderHadiths,
  onDeleteHadith,
  onUploadReciterFile,
  onSetActiveReciter,
  onDeleteReciterTrack,
  onShowToast,
}: CurriculumManagerTabProps) {
  const [subMode, setSubMode] = useState<'hadiths_edit' | 'hadiths_add' | 'chapters'>('hadiths_edit');

  // --- Hadith Edit State ---
  const [hadithSearch, setHadithSearch] = useState('');
  const [filterChapterId, setFilterChapterId] = useState<number | 'all'>('all');
  const [selectedHadithId, setSelectedHadithId] = useState<number>(hadiths[0]?.id ?? 1);
  const [isSavingHadith, setIsSavingHadith] = useState(false);
  const matnTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const benefitTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNarrator, setEditNarrator] = useState('');
  const [editMatn, setEditMatn] = useState('');
  const [editSource, setEditSource] = useState('');
  const [editGrade, setEditGrade] = useState('');
  const [editBenefit, setEditBenefit] = useState('');
  const [editChapterId, setEditChapterId] = useState<number>(chapters[0]?.id ?? 1);
  const [editDisplayNumber, setEditDisplayNumber] = useState<number>(1);
  const [confirmDeleteHadithId, setConfirmDeleteHadithId] = useState<number | null>(null);

  // --- Add Hadith State ---
  const [newChapterId, setNewChapterId] = useState<number>(chapters[0]?.id ?? 1);
  const [newTitle, setNewTitle] = useState('');
  const [newNarrator, setNewNarrator] = useState('');
  const [newMatn, setNewMatn] = useState('');
  const [newSource, setNewSource] = useState('متفق عليه');
  const [newGrade, setNewGrade] = useState('سند محقق');
  const [newBenefit, setNewBenefit] = useState('');

  // --- Chapters State ---
  const [editingChapterId, setEditingChapterId] = useState<number | null>(null);
  const [chTitle, setChTitle] = useState('');
  const [chSubtitle, setChSubtitle] = useState('');
  const [chDescription, setChDescription] = useState('');
  const [chIcon, setChIcon] = useState('auto_stories');

  const [newChTitle, setNewChTitle] = useState('');
  const [newChSubtitle, setNewChSubtitle] = useState('');
  const [newChDescription, setNewChDescription] = useState('');
  const [newChIcon, setNewChIcon] = useState('auto_stories');

  const [deletingChapterId, setDeletingChapterId] = useState<number | null>(null);
  const [moveTargetChapterId, setMoveTargetChapterId] = useState<number>(chapters[0]?.id ?? 1);

  const selectedHadith = hadiths.find((h) => h.id === selectedHadithId) || hadiths[0];

  useEffect(() => {
    if (selectedHadith) {
      setEditChapterId(selectedHadith.chapterId);
      setEditTitle(selectedHadith.title);
      setEditNarrator(selectedHadith.narrator);
      setEditMatn(selectedHadith.matn);
      setEditSource(selectedHadith.source);
      setEditGrade(selectedHadith.grade);
      setEditBenefit(selectedHadith.benefit);
      setEditDisplayNumber(selectedHadith.displayNumber ?? selectedHadith.id);
    }
  }, [selectedHadith]);

  // Auto-resize the full hadith text & benefit textareas so the entire text is always visible
  useEffect(() => {
    const el = matnTextareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.max(160, el.scrollHeight + 8)}px`;
    }
  }, [editMatn, selectedHadith?.id, subMode]);

  useEffect(() => {
    const el = benefitTextareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.max(76, el.scrollHeight + 6)}px`;
    }
  }, [editBenefit, selectedHadith?.id, subMode]);

  const hasUnsavedHadithChanges = Boolean(
    selectedHadith &&
      (editChapterId !== selectedHadith.chapterId ||
        editTitle !== selectedHadith.title ||
        editNarrator !== selectedHadith.narrator ||
        editMatn !== selectedHadith.matn ||
        editSource !== selectedHadith.source ||
        editGrade !== selectedHadith.grade ||
        editBenefit !== selectedHadith.benefit ||
        editDisplayNumber !== (selectedHadith.displayNumber ?? selectedHadith.id))
  );

  const editMatnWordCount = editMatn.trim() ? editMatn.trim().split(/\s+/).length : 0;

  const filteredHadiths = hadiths.filter((h) => {
    const matchesCh = filterChapterId === 'all' || h.chapterId === filterChapterId;
    const q = hadithSearch.trim();
    if (!q) return matchesCh;
    const numStr = String(h.displayNumber ?? h.id);
    return (
      matchesCh &&
      (h.title.includes(q) ||
        h.narrator.includes(q) ||
        h.matn.includes(q) ||
        numStr === q)
    );
  });

  const handleSaveEditHadith = async () => {
    if (!selectedHadith) return;
    if (!editTitle.trim() || !editNarrator.trim() || !editMatn.trim()) {
      onShowToast('حقول مطلوبة', 'أدخل العنوان والراوي ونص الحديث.', 'info');
      return;
    }
    try {
      setIsSavingHadith(true);
      await onUpdateHadith(selectedHadith.id, {
        chapterId: editChapterId,
        title: editTitle.trim(),
        narrator: editNarrator.trim(),
        matn: editMatn.trim(),
        source: editSource.trim() || 'متفق عليه',
        grade: editGrade.trim() || 'سند محقق',
        benefit: editBenefit.trim(),
        displayNumber: editDisplayNumber,
        blankKeywords: selectedHadith.blankKeywords || [],
      });
      onShowToast(
        'تم حفظ تعديلات الحديث',
        'تم تحديث نص الحديث وبياناته وأصبح ظاهراً للطلاب مباشرة.',
        'check_circle'
      );
    } catch (err) {
      onShowToast(
        'تعذر حفظ التعديلات',
        err instanceof Error ? err.message : 'يرجى المحاولة مرة أخرى.',
        'error'
      );
    } finally {
      setIsSavingHadith(false);
    }
  };

  const handleMoveHadithOrder = async (hadithId: number, direction: -1 | 1) => {
    const idx = hadiths.findIndex((h) => h.id === hadithId);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= hadiths.length) return;
    const nextIds = hadiths.map((h) => h.id);
    [nextIds[idx], nextIds[targetIdx]] = [nextIds[targetIdx], nextIds[idx]];
    await onReorderHadiths(nextIds);
  };

  const handleMoveChapterOrder = async (chapterId: number, direction: -1 | 1) => {
    const idx = chapters.findIndex((c) => c.id === chapterId);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= chapters.length) return;
    const nextIds = chapters.map((c) => c.id);
    [nextIds[idx], nextIds[targetIdx]] = [nextIds[targetIdx], nextIds[idx]];
    await onReorderChapters(nextIds);
  };

  const handleAddHadithSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newNarrator.trim() || !newMatn.trim()) {
      onShowToast('حقول مطلوبة', 'أدخل عنوان الحديث والراوي ونص الحديث.', 'info');
      return;
    }
    const autoKw = newMatn
      .replace(/[«».,،؛:!؟()]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4)
      .slice(0, 4);

    await onCreateHadith({
      chapterId: newChapterId,
      title: newTitle.trim(),
      narrator: newNarrator.trim(),
      matn: newMatn.trim(),
      source: newSource.trim() || 'متفق عليه',
      grade: newGrade.trim() || 'سند محقق',
      benefit: newBenefit.trim() || 'فائدة عقدية مقررة ضمن الباب.',
      blankKeywords: autoKw,
    });

    setNewTitle('');
    setNewNarrator('');
    setNewMatn('');
    setNewBenefit('');
    setSubMode('hadiths_edit');
  };

  return (
    <div className="space-y-space-md">
      {/* Sub-mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-outline-variant/20">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubMode('hadiths_edit')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer flex items-center gap-1.5 ${
              subMode === 'hadiths_edit'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-base">edit_note</span>
            <span>تعديل وترتيب الأحاديث ({toArabicDigits(hadiths.length)})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubMode('hadiths_add')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer flex items-center gap-1.5 ${
              subMode === 'hadiths_add'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-base">add_circle</span>
            <span>إضافة حديث جديد</span>
          </button>

          <button
            type="button"
            onClick={() => setSubMode('chapters')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer flex items-center gap-1.5 ${
              subMode === 'chapters'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-base">folder_managed</span>
            <span>إدارة الأبواب وترتيبها ({toArabicDigits(chapters.length)})</span>
          </button>
        </div>

        <span className="text-xs text-on-surface-variant">
          تنعكس جميع التعديلات مباشرة في بوابة الطالب دون إعادة بناء.
        </span>
      </div>

      {/* Mode 1: Edit, Move, Reorder & Delete Hadiths */}
      {subMode === 'hadiths_edit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Hadith Selector + Reorder */}
          <div className="lg:col-span-5 bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-outline-variant/20 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="search"
                value={hadithSearch}
                onChange={(e) => setHadithSearch(e.target.value)}
                placeholder="بحث برقم أو نص الحديث..."
                className="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <select
                value={filterChapterId}
                onChange={(e) =>
                  setFilterChapterId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="bg-surface-container-low border border-outline-variant/40 rounded-lg px-2 py-2 text-xs font-semibold"
              >
                <option value="all">جميع الأبواب</option>
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 max-h-[580px] overflow-y-auto custom-scrollbar pr-1">
              {filteredHadiths.map((h) => {
                const isSelected = selectedHadith?.id === h.id;
                const dispNum = h.displayNumber ?? h.id;
                const recitersCount = customAudios[h.id]?.tracks?.length || 0;

                return (
                  <div
                    key={h.id}
                    className={`rounded-xl border p-2.5 transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-primary text-on-primary border-primary shadow-sm'
                        : 'bg-surface-container-low/60 border-outline-variant/20 hover:bg-surface-container-low'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedHadithId(h.id)}
                      className="flex items-start gap-2.5 min-w-0 flex-1 text-right cursor-pointer"
                    >
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                          isSelected
                            ? 'bg-secondary-container text-on-secondary-fixed'
                            : 'bg-primary text-on-primary'
                        }`}
                      >
                        {toArabicDigits(dispNum)}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-xs sm:text-sm font-bold truncate ${
                            isSelected ? 'text-on-primary' : 'text-primary'
                          }`}
                        >
                          {h.title}
                        </div>
                        <div
                          className={`text-[11px] truncate flex items-center gap-1.5 ${
                            isSelected ? 'text-primary-fixed' : 'text-on-surface-variant'
                          }`}
                        >
                          <span className="truncate">الراوي: {h.narrator}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0 font-semibold">
                            {toArabicDigits(recitersCount)} قارئ
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveHadithOrder(h.id, -1)}
                        title="تقديم رقم الحديث"
                        className={`p-0.5 rounded cursor-pointer ${
                          isSelected ? 'hover:bg-white/20 text-on-primary' : 'hover:bg-surface-container-high text-primary'
                        }`}
                      >
                        <span className="material-symbols-outlined text-sm">keyboard_arrow_up</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveHadithOrder(h.id, 1)}
                        title="تأخير رقم الحديث"
                        className={`p-0.5 rounded cursor-pointer ${
                          isSelected ? 'hover:bg-white/20 text-on-primary' : 'hover:bg-surface-container-high text-primary'
                        }`}
                      >
                        <span className="material-symbols-outlined text-sm">keyboard_arrow_down</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Editor Panel */}
          {selectedHadith && (
            <div className="lg:col-span-7 bg-surface-container-lowest rounded-2xl p-space-xl shadow-sm border border-outline-variant/20 space-y-space-md">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-variant/20">
                <div>
                  <span className="text-xs font-bold text-secondary block">
                    تحرير الحديث رقم {toArabicDigits(selectedHadith.displayNumber ?? selectedHadith.id)}
                  </span>
                  <h3 className="font-headline-sm text-lg font-bold text-primary">
                    {selectedHadith.title}
                  </h3>
                </div>

                {confirmDeleteHadithId === selectedHadith.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteHadith(selectedHadith.id);
                        setConfirmDeleteHadithId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-error text-on-error cursor-pointer"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteHadithId(null)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-high cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteHadithId(selectedHadith.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-error bg-error-container/50 hover:bg-error-container cursor-pointer flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-sm">delete</span>
                    <span>حذف الحديث</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    نقل / تعيين الباب
                  </label>
                  <select
                    value={editChapterId}
                    onChange={(e) => setEditChapterId(Number(e.target.value))}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-xs font-semibold"
                  >
                    {chapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    الترتيب / الرقم الظاهر
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={hadiths.length}
                    value={editDisplayNumber}
                    onChange={(e) => setEditDisplayNumber(Number(e.target.value) || 1)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">عنوان الحديث</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">اسم الراوي</label>
                  <input
                    type="text"
                    value={editNarrator}
                    onChange={(e) => setEditNarrator(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-secondary">menu_book</span>
                    <span>نص الحديث الشريف كاملاً (قابل للتعديل المباشر)</span>
                  </label>
                  <div className="flex items-center gap-2 text-[11px] text-secondary font-semibold tabular-nums">
                    <span>{toArabicDigits(editMatnWordCount)} كلمة</span>
                    {hasUnsavedHadithChanges && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditChapterId(selectedHadith.chapterId);
                          setEditTitle(selectedHadith.title);
                          setEditNarrator(selectedHadith.narrator);
                          setEditMatn(selectedHadith.matn);
                          setEditSource(selectedHadith.source);
                          setEditGrade(selectedHadith.grade);
                          setEditBenefit(selectedHadith.benefit);
                          setEditDisplayNumber(selectedHadith.displayNumber ?? selectedHadith.id);
                        }}
                        className="text-error hover:underline cursor-pointer"
                      >
                        استعادة النص الأصلي
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  ref={matnTextareaRef}
                  value={editMatn}
                  onChange={(e) => setEditMatn(e.target.value)}
                  placeholder="نص الحديث الشريف كاملاً بالتشكيل..."
                  className="w-full min-h-[160px] bg-background border-2 border-outline-variant/40 focus:border-primary focus:outline-none rounded-xl p-4 font-hadith-matn text-lg leading-loose text-primary font-semibold resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    تخريج الحديث ومصدره
                  </label>
                  <input
                    type="text"
                    value={editSource}
                    onChange={(e) => setEditSource(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                  />
                  <span className="text-[11px] text-secondary mt-1 block">
                    أخرجه: {getTakhrijPublisher(editSource)} · نهاية الحديث: {getEndTakhrijPhrase(editSource)}.
                  </span>
                </div>
                <div>
                  <label className="text-xs font-bold text-on-surface block mb-1">
                    درجة الإسناد والمعلومات
                  </label>
                  <input
                    type="text"
                    value={editGrade}
                    onChange={(e) => setEditGrade(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">
                  الفائدة العقدية ومعاني الغريب
                </label>
                <textarea
                  ref={benefitTextareaRef}
                  value={editBenefit}
                  onChange={(e) => setEditBenefit(e.target.value)}
                  className="w-full min-h-[76px] bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm leading-relaxed resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-on-surface-variant">
                  {hasUnsavedHadithChanges
                    ? 'لديك تعديلات غير محفوظة على هذا الحديث.'
                    : 'جميع بيانات ونص الحديث متطابقة مع بوابة الطالب.'}
                </span>
                <button
                  type="button"
                  disabled={isSavingHadith}
                  onClick={handleSaveEditHadith}
                  className="bg-primary hover:bg-primary-container disabled:opacity-50 text-on-primary font-bold px-space-xl py-space-sm rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">
                    {isSavingHadith ? 'progress_activity' : 'save'}
                  </span>
                  <span>{isSavingHadith ? 'جاري الحفظ...' : 'حفظ تعديلات الحديث'}</span>
                </button>
              </div>

              {/* Integrated Reciter Management & Add New Reciter (Upload or Live Record) */}
              <div className="pt-space-md mt-space-md border-t border-outline-variant/30">
                <ReciterQuickAddCard
                  hadith={selectedHadith}
                  collection={customAudios[selectedHadith.id]}
                  onUploadReciterFile={onUploadReciterFile}
                  onSetActiveReciter={onSetActiveReciter}
                  onDeleteReciterTrack={onDeleteReciterTrack}
                  onShowToast={onShowToast}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Add New Hadith */}
      {subMode === 'hadiths_add' && (
        <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-sm border border-outline-variant/20 max-w-3xl space-y-space-md">
          <h3 className="font-headline-sm text-lg font-bold text-primary">
            إضافة حديث جديد إلى المنهج
          </h3>

          <form onSubmit={handleAddHadithSubmit} className="space-y-space-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">الباب</label>
                <select
                  value={newChapterId}
                  onChange={(e) => setNewChapterId(Number(e.target.value))}
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                >
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">عنوان الحديث</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثال: حديث النية وأثرها في العمل"
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">الراوي</label>
                <input
                  type="text"
                  required
                  value={newNarrator}
                  onChange={(e) => setNewNarrator(e.target.value)}
                  placeholder="مثال: عمر بن الخطاب رضي الله عنه"
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">
                  التخريج والمصدر
                </label>
                <input
                  type="text"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">نص الحديث الشريف</label>
              <textarea
                rows={4}
                required
                value={newMatn}
                onChange={(e) => setNewMatn(e.target.value)}
                placeholder="أدخل متن الحديث كاملاً بالتشكيل..."
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-xl p-3 font-hadith-matn text-base"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">درجة الإسناد</label>
              <input
                type="text"
                value={newGrade}
                onChange={(e) => setNewGrade(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">الفائدة العقدية</label>
              <textarea
                rows={2}
                value={newBenefit}
                onChange={(e) => setNewBenefit(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              className="bg-primary hover:bg-primary-container text-on-primary font-bold px-space-xl py-space-sm rounded-xl shadow-md cursor-pointer"
            >
              حفظ وإضافة الحديث
            </button>
          </form>
        </div>
      )}

      {/* Mode 3: Manage Chapters (Add, Edit, Reorder, Safe Delete) */}
      {subMode === 'chapters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <div className="lg:col-span-7 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-3">
            <h3 className="font-headline-sm text-lg font-bold text-primary">
              الأبواب الحالية وترتيبها ({toArabicDigits(chapters.length)})
            </h3>

            {chapters.map((ch, idx) => {
              const isEditing = editingChapterId === ch.id;
              const isDeleting = deletingChapterId === ch.id;
              const linkedCount = hadiths.filter((h) => h.chapterId === ch.id).length;
              const otherChapters = chapters.filter((o) => o.id !== ch.id);

              return (
                <div
                  key={ch.id}
                  className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/20 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-lg">{ch.icon}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-primary">{ch.title}</div>
                        <div className="text-xs text-secondary font-semibold">
                          {ch.subtitle} · {toArabicDigits(linkedCount)} حديثاً
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveChapterOrder(ch.id, -1)}
                        className="p-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-primary disabled:opacity-40 cursor-pointer"
                        title="تحريك لأعلى"
                      >
                        <span className="material-symbols-outlined text-base">arrow_upward</span>
                      </button>
                      <button
                        type="button"
                        disabled={idx === chapters.length - 1}
                        onClick={() => handleMoveChapterOrder(ch.id, 1)}
                        className="p-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-primary disabled:opacity-40 cursor-pointer"
                        title="تحريك لأسفل"
                      >
                        <span className="material-symbols-outlined text-base">arrow_downward</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const firstInChapter = hadiths.find((h) => h.chapterId === ch.id);
                          setFilterChapterId(ch.id);
                          setHadithSearch('');
                          if (firstInChapter) setSelectedHadithId(firstInChapter.id);
                          setSubMode('hadiths_edit');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/10 hover:bg-primary hover:text-on-primary text-primary cursor-pointer flex items-center gap-1 transition-colors"
                      >
                        <span className="material-symbols-outlined text-sm">menu_book</span>
                        <span>تعديل أحاديث الباب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingChapterId(null);
                          } else {
                            setEditingChapterId(ch.id);
                            setChTitle(ch.title);
                            setChSubtitle(ch.subtitle);
                            setChDescription(ch.description);
                            setChIcon(ch.icon);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-lowest border border-outline-variant/40 text-primary cursor-pointer"
                      >
                        {isEditing ? 'إلغاء' : 'تعديل الباب'}
                      </button>
                      {chapters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingChapterId(isDeleting ? null : ch.id);
                            if (otherChapters[0]) setMoveTargetChapterId(otherChapters[0].id);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-error-container text-on-error-container cursor-pointer"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="bg-surface-container-lowest p-3 rounded-xl border border-primary/25 space-y-2.5">
                      <input
                        type="text"
                        value={chTitle}
                        onChange={(e) => setChTitle(e.target.value)}
                        placeholder="اسم الباب"
                        className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-1.5 text-sm font-bold"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={chSubtitle}
                          onChange={(e) => setChSubtitle(e.target.value)}
                          placeholder="العنوان الفرعي"
                          className="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-1.5 text-xs"
                        />
                        <select
                          value={chIcon}
                          onChange={(e) => setChIcon(e.target.value)}
                          className="bg-surface-container-low border border-outline-variant/40 rounded-lg px-2 py-1.5 text-xs"
                        >
                          {CHAPTER_ICONS.map((ic) => (
                            <option key={ic.id} value={ic.id}>
                              {ic.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={chDescription}
                        onChange={(e) => setChDescription(e.target.value)}
                        placeholder="وصف الباب"
                        className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateChapter(ch.id, {
                              title: chTitle,
                              subtitle: chSubtitle,
                              description: chDescription,
                              icon: chIcon,
                            });
                            setEditingChapterId(null);
                            onShowToast(
                              'تم تحديث الباب',
                              'تم حفظ تعديلات الباب بنجاح وانعكست في بوابة الطالب.',
                              'check_circle'
                            );
                          }}
                          className="px-4 py-1.5 rounded-lg text-xs font-bold bg-primary text-on-primary cursor-pointer"
                        >
                          حفظ التعديلات
                        </button>
                      </div>
                    </div>
                  )}

                  {isDeleting && (
                    <div className="bg-error-container/40 p-3 rounded-xl border border-error/30 space-y-2 text-xs">
                      {linkedCount > 0 ? (
                        <>
                          <p className="font-bold text-on-error-container">
                            يحتوي هذا الباب على {toArabicDigits(linkedCount)} حديثاً. اختر الباب
                            الذي ستُنقل إليه الأحاديث قبل الحذف لضمان عدم فقدانها:
                          </p>
                          <select
                            value={moveTargetChapterId}
                            onChange={(e) => setMoveTargetChapterId(Number(e.target.value))}
                            className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-1.5"
                          >
                            {otherChapters.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.title}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <p className="font-bold text-on-error-container">
                          تأكيد حذف هذا الباب الفارغ نهائياً؟
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDeletingChapterId(null)}
                          className="px-3 py-1 rounded-lg bg-surface-container-high font-semibold cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteChapter(
                              ch.id,
                              linkedCount > 0 ? moveTargetChapterId : undefined
                            );
                            setDeletingChapterId(null);
                          }}
                          className="px-3 py-1 rounded-lg bg-error text-on-error font-bold cursor-pointer"
                        >
                          تأكيد الحذف الآمن
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add New Chapter */}
          <div className="lg:col-span-5 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-3">
            <h3 className="font-headline-sm text-lg font-bold text-primary">إضافة باب جديد</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newChTitle.trim()) return;
                await onCreateChapter({
                  title: newChTitle.trim(),
                  subtitle: newChSubtitle.trim(),
                  description: newChDescription.trim(),
                  icon: newChIcon,
                });
                setNewChTitle('');
                setNewChSubtitle('');
                setNewChDescription('');
              }}
              className="space-y-3"
            >
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">اسم الباب</label>
                <input
                  type="text"
                  required
                  value={newChTitle}
                  onChange={(e) => setNewChTitle(e.target.value)}
                  placeholder="مثال: الباب السابع: الإيمان بالرسل"
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">العنوان الفرعي</label>
                <input
                  type="text"
                  value={newChSubtitle}
                  onChange={(e) => setNewChSubtitle(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">الأيقونة</label>
                <select
                  value={newChIcon}
                  onChange={(e) => setNewChIcon(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                >
                  {CHAPTER_ICONS.map((ic) => (
                    <option key={ic.id} value={ic.id}>
                      {ic.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">وصف الباب</label>
                <textarea
                  rows={3}
                  value={newChDescription}
                  onChange={(e) => setNewChDescription(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-primary hover:bg-primary-container text-on-primary py-2.5 rounded-xl font-bold text-sm cursor-pointer"
              >
                إضافة الباب للمنهج
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
