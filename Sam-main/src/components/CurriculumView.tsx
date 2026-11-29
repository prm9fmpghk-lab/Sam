import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  Chapter,
  Hadith,
  HadithAudioCollection,
  HadithProgress,
  RecitationSubmission,
  ViewRoute,
} from '../types';
import {
  toArabicDigits,
  stripTashkeel,
  normalizeArabic,
  evaluateRecitationAccuracy,
  evaluateSequentialRecitation,
  formatSeconds,
  getTakhrijPublisher,
  getEndTakhrijPhrase,
} from '../data/constants';
import { StudentTrainingPanel } from './StudentTrainingPanel';
import { StudentExamsPanel } from './StudentExamsPanel';

interface CurriculumViewProps {
  chapters: Chapter[];
  hadiths: Hadith[];
  progressMap: Record<number, HadithProgress>;
  customAudios: Record<number, HadithAudioCollection>;
  initialSection?: 'curriculum' | 'training' | 'exams';
  onToggleMemorized: (hadithId: number) => void;
  onSaveRecitationScore: (hadithId: number, score: number, transcript: string) => void;
  onSubmitToSupervisor: (
    submission: Omit<RecitationSubmission, 'id' | 'submittedAt' | 'status'>
  ) => void;
  onShowToast: (title: string, description: string, icon?: string) => void;
  onNavigate: (route: ViewRoute) => void;
}

type StudyMode = 'study' | 'recite';
type StudentSection = 'curriculum' | 'training' | 'exams';

export function CurriculumView({
  chapters,
  hadiths,
  progressMap,
  customAudios,
  initialSection = 'curriculum',
  onToggleMemorized,
  onSaveRecitationScore,
  onSubmitToSupervisor,
  onShowToast,
  onNavigate,
}: CurriculumViewProps) {
  const [studentSection, setStudentSection] = useState<StudentSection>(initialSection);

  useEffect(() => {
    setStudentSection(initialSection);
  }, [initialSection]);

  // 3-step Student Navigation: Chapters Index -> Chapter Hadiths -> Active Hadith Studio
  const [selectedChapterId, setSelectedChapterId] = useState<number | null>(null);
  const [selectedHadithId, setSelectedHadithId] = useState<number | null>(null);

  // Local student reciter selection per Hadith (read-only playback choice across 1..3 reciters)
  const [selectedReciterByHadith, setSelectedReciterByHadith] = useState<Record<number, string>>({});

  const [chapterIndexQuery, setChapterIndexQuery] = useState('');
  const [chapterSearchQuery, setChapterSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'memorized' | 'remaining'>('all');
  const [studyMode, setStudyMode] = useState<StudyMode>('study');

  // Study display controls
  const [showTashkeel, setShowTashkeel] = useState(true);
  const [largeFont, setLargeFont] = useState(false);

  // Audio player state (read-only playback of supervisor-added recitations)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.85 | 1 | 1.2>(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [repeatMode, setRepeatMode] = useState(false);

  // Smart Recitation state (dual-engine: MediaRecorder + Gemini Arabic transcription + live Web Speech preview)
  const [studentNameInput, setStudentNameInput] = useState('طالب العلم المستفيد');
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recitationNotice, setRecitationNotice] = useState<string | null>(null);
  const [recitationInput, setRecitationInput] = useState('');
  const [hintCheckpoints, setHintCheckpoints] = useState<Record<number, number>>({});
  const [evalResult, setEvalResult] = useState<ReturnType<
    typeof evaluateRecitationAccuracy
  > | null>(null);

  const recognitionRef = useRef<{
    stop: () => void;
    abort?: () => void;
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserFrameRef = useRef<number | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const isListeningRef = useRef(false);
  const finalizedSpeechRef = useRef('');
  const sessionPrefixRef = useRef('');
  const hintCheckpointsRef = useRef<Record<number, number>>({});
  const lastMistakeAlertKeyRef = useRef<string | null>(null);
  const completedNotifiedRef = useRef(false);
  const recordedAudioUrlRef = useRef<string | null>(null);
  const activeHadithRef = useRef<Hadith | null>(null);

  const sortedChapters = useMemo(
    () => [...chapters].sort((a, b) => (a.sortOrder ?? a.id) - (b.sortOrder ?? b.id)),
    [chapters]
  );

  const sortedHadiths = useMemo(
    () =>
      [...hadiths].sort(
        (a, b) =>
          (a.sortOrder ?? a.displayNumber ?? a.id) - (b.sortOrder ?? b.displayNumber ?? b.id)
      ),
    [hadiths]
  );

  const filteredChaptersIndex = useMemo(() => {
    const raw = chapterIndexQuery.trim();
    if (!raw) return sortedChapters;
    const normQuery = normalizeArabic(raw);
    const digitQuery = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    return sortedChapters.filter((chapter) => {
      const itemsInChapter = sortedHadiths.filter((h) => h.chapterId === chapter.id);
      const matchesHadithNum = itemsInChapter.some(
        (h) => String(h.displayNumber ?? h.id) === digitQuery.trim()
      );
      return (
        matchesHadithNum ||
        normalizeArabic(chapter.title).includes(normQuery) ||
        normalizeArabic(chapter.subtitle).includes(normQuery) ||
        normalizeArabic(chapter.description).includes(normQuery) ||
        itemsInChapter.some(
          (h) =>
            normalizeArabic(h.title).includes(normQuery) ||
            normalizeArabic(h.matn).includes(normQuery)
        )
      );
    });
  }, [sortedChapters, sortedHadiths, chapterIndexQuery]);

  const selectedChapter = useMemo(
    () => sortedChapters.find((c) => c.id === selectedChapterId) || null,
    [sortedChapters, selectedChapterId]
  );

  const chapterHadiths = useMemo(() => {
    if (selectedChapterId === null) return [];
    return sortedHadiths.filter((h) => h.chapterId === selectedChapterId);
  }, [sortedHadiths, selectedChapterId]);

  const filteredChapterHadiths = useMemo(() => {
    const q = chapterSearchQuery.trim();
    return chapterHadiths.filter((h) => {
      const isMem = Boolean(progressMap[h.id]?.memorized);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'memorized' && isMem) ||
        (statusFilter === 'remaining' && !isMem);
      const numStr = String(h.displayNumber ?? h.id);
      const matchesQuery =
        !q ||
        h.title.includes(q) ||
        stripTashkeel(h.matn).includes(stripTashkeel(q)) ||
        h.narrator.includes(q) ||
        h.source.includes(q) ||
        numStr === q ||
        String(h.id) === q;
      return matchesStatus && matchesQuery;
    });
  }, [chapterHadiths, chapterSearchQuery, statusFilter, progressMap]);

  const activeHadith = useMemo(
    () =>
      selectedHadithId !== null
        ? sortedHadiths.find((h) => h.id === selectedHadithId) || null
        : null,
    [sortedHadiths, selectedHadithId]
  );

  const totalHadithsCount = sortedHadiths.length;
  const totalMemorized = useMemo(
    () => Object.values(progressMap).filter((p) => p.memorized).length,
    [progressMap]
  );

  const activeCollection = activeHadith ? customAudios[activeHadith.id] : undefined;
  const activeTracks = activeCollection?.tracks || [];
  const chosenReciterId = activeHadith
    ? selectedReciterByHadith[activeHadith.id] || activeCollection?.activeReciterId
    : undefined;
  const activeCustomAudio =
    activeTracks.find((t) => t.reciterId === chosenReciterId) || activeTracks[0];

  useEffect(() => {
    activeHadithRef.current = activeHadith;
  }, [activeHadith]);

  const stopLiveMetersAndMic = () => {
    if (analyserFrameRef.current !== null) {
      cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  };

  const abortRecitationCapture = () => {
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort ? recognitionRef.current.abort() : recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = null;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    stopLiveMetersAndMic();
  };

  // Cleanup microphone & audio URL on unmount
  useEffect(() => {
    return () => {
      abortRecitationCapture();
      if (recordedAudioUrlRef.current) {
        URL.revokeObjectURL(recordedAudioUrlRef.current);
        recordedAudioUrlRef.current = null;
      }
    };
  }, []);

  // Reset playback & practice states when switching Hadith
  useEffect(() => {
    abortRecitationCapture();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (recordedAudioUrlRef.current) {
      URL.revokeObjectURL(recordedAudioUrlRef.current);
      recordedAudioUrlRef.current = null;
    }
    setRecordedAudioUrl(null);
    setIsPlaying(false);
    setIsTranscribing(false);
    setRecordingSeconds(0);
    setElapsedSeconds(0);
    setAudioDuration(0);
    setEvalResult(null);
    setRecitationNotice(null);
    setRecitationInput('');
    setHintCheckpoints({});
    hintCheckpointsRef.current = {};
    finalizedSpeechRef.current = '';
    sessionPrefixRef.current = '';
    lastMistakeAlertKeyRef.current = null;
    completedNotifiedRef.current = false;
  }, [selectedHadithId, selectedChapterId]);

  // Sync audio playbackRate and loop
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
      audioRef.current.loop = repeatMode;
    }
  }, [playbackSpeed, repeatMode, activeCustomAudio?.src]);

  const handleSelectChapter = (chapterId: number) => {
    setSelectedChapterId(chapterId);
    setSelectedHadithId(null);
    setChapterSearchQuery('');
    setStatusFilter('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectHadith = (hadithId: number) => {
    setSelectedHadithId(hadithId);
    setStudyMode('study');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToHadith = useCallback((target: Hadith) => {
    setSelectedChapterId(target.chapterId);
    setSelectedHadithId(target.id);
    setStudyMode('study');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleAudio = async () => {
    if (!activeCustomAudio?.src) {
      onShowToast(
        'لم يُضف المشرف صوتاً بعد',
        'يُضاف الصوت وتُحدد التلاوة لهذا الحديث من خلال بوابة المعلمين والمشرفين.',
        'info'
      );
      return;
    }
    const el = audioRef.current;
    if (!el) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        el.playbackRate = playbackSpeed;
        el.loop = repeatMode;
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        onShowToast('تعذر تشغيل الصوت', 'تحقق من جاهزية الملف الصوتي المعتمد.', 'error');
      }
    }
  };

  const playSubtleMistakeCue = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(340, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.17);
      osc.onended = () => {
        ctx.close().catch(() => {});
      };
    } catch {
      // Soft audio cue is optional
    }
  }, []);

  const liveSpokenText =
    isListening && interimTranscript
      ? `${recitationInput}${recitationInput ? ' ' : ''}${interimTranscript}`
      : recitationInput;

  const finalizedSeqResult = useMemo(() => {
    if (!activeHadith) return null;
    return evaluateSequentialRecitation(activeHadith.matn, recitationInput, hintCheckpoints);
  }, [activeHadith, recitationInput, hintCheckpoints]);

  const liveSeqResult = useMemo(() => {
    if (!activeHadith) return null;
    return evaluateSequentialRecitation(activeHadith.matn, liveSpokenText, hintCheckpoints);
  }, [activeHadith, liveSpokenText, hintCheckpoints]);

  // Subtle anti-flicker mistake flag: immediate for finalized/typed words, non-flickering for partial interim words
  const showRecitationMistake = useMemo(() => {
    if (!liveSeqResult || liveSeqResult.isCompleted) return false;
    if (!isListening) return liveSeqResult.hasMistake;
    if (finalizedSeqResult?.hasMistake) return true;
    if (liveSeqResult.hasMistake && liveSeqResult.wrongSpokenWord && liveSeqResult.expectedNextWord) {
      const spokenNorm = normalizeArabic(liveSeqResult.wrongSpokenWord);
      const expectedNorm = normalizeArabic(liveSeqResult.expectedNextWord);
      if (spokenNorm.length >= 3 && !expectedNorm.startsWith(spokenNorm)) {
        return true;
      }
    }
    return false;
  }, [liveSeqResult, finalizedSeqResult, isListening]);

  // Subtle audio ping once per new mistake
  useEffect(() => {
    if (studyMode !== 'recite' || !liveSeqResult) return;
    if (showRecitationMistake && liveSeqResult.stalledTargetIndex !== null) {
      const key = `${liveSeqResult.stalledTargetIndex}:${liveSeqResult.wrongSpokenWord || ''}`;
      if (lastMistakeAlertKeyRef.current !== key) {
        lastMistakeAlertKeyRef.current = key;
        playSubtleMistakeCue();
      }
    } else {
      lastMistakeAlertKeyRef.current = null;
    }
  }, [studyMode, showRecitationMistake, liveSeqResult, playSubtleMistakeCue]);

  // Automatically finalize & save score the moment the entire hadith is completed sequentially
  useEffect(() => {
    if (studyMode !== 'recite' || !activeHadith || !liveSeqResult) return;
    if (liveSeqResult.isCompleted && !completedNotifiedRef.current) {
      completedNotifiedRef.current = true;
      const finalResult = evaluateRecitationAccuracy(activeHadith.matn, liveSpokenText);
      const adjustedAccuracy = liveSeqResult.accuracy;
      setEvalResult({
        ...finalResult,
        accuracy: adjustedAccuracy,
        matchedWords: liveSeqResult.matchedTargetCount,
        totalWords: liveSeqResult.totalTargetWords,
      });
      onSaveRecitationScore(activeHadith.id, adjustedAccuracy, liveSpokenText);
      if (isListeningRef.current) {
        handleStopRecitation();
      }
      onShowToast(
        `أحسنت! اكتمل الحديث (${toArabicDigits(adjustedAccuracy)}٪)`,
        liveSeqResult.hintedTargetCount > 0
          ? `تم إتمام الحديث بنجاح باستخدام ${toArabicDigits(liveSeqResult.hintedTargetCount)} تلميح.`
          : 'تم تسميع الحديث كاملاً بإتقان تام دون أي تلميح.',
        'verified'
      );
    } else if (!liveSeqResult.isCompleted) {
      completedNotifiedRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studyMode, activeHadith?.id, liveSeqResult?.isCompleted]);

  const runEvaluationForText = (text: string, silent = false) => {
    const targetHadith = activeHadithRef.current || activeHadith;
    if (!targetHadith) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    const seq = evaluateSequentialRecitation(
      targetHadith.matn,
      trimmed,
      hintCheckpointsRef.current
    );

    if (!seq.isCompleted) {
      setEvalResult(null);
      if (!silent) {
        if (seq.hasMistake) {
          onShowToast(
            'توقف التسميع عند خطأ بسيط',
            'لم يكتمل الحديث بعد — أعد نطق الكلمة الصحيحة أو اضغط على زر «تلميح» للمتابعة.',
            'info'
          );
        } else {
          onShowToast(
            `تقدّمك ${toArabicDigits(seq.progressPercent)}٪ من الحديث`,
            'واصل التسميع لإكمال بقية كلمات الحديث أو اضغط «تلميح» عند الحاجة.',
            'school'
          );
        }
      }
      return;
    }

    const result = evaluateRecitationAccuracy(targetHadith.matn, trimmed);
    const mergedResult = {
      ...result,
      accuracy: seq.accuracy,
      matchedWords: seq.matchedTargetCount,
      totalWords: seq.totalTargetWords,
    };
    setEvalResult(mergedResult);
    completedNotifiedRef.current = true;
    onSaveRecitationScore(targetHadith.id, seq.accuracy, trimmed);

    if (!silent) {
      onShowToast(
        `اكتمل تسميع الحديث (${toArabicDigits(seq.accuracy)}٪)`,
        'تم تسجيل نتيجة التسميع بنجاح ويمكنك إرسالها لاعتماد المعلم.',
        'verified'
      );
    }
  };

  const handleUseRecitationHint = () => {
    if (!liveSeqResult || liveSeqResult.isCompleted || liveSeqResult.stalledTargetIndex === null) {
      return;
    }
    const targetIdx = liveSeqResult.stalledTargetIndex;
    const nextCheckpoints: Record<number, number> = {
      ...hintCheckpointsRef.current,
      [targetIdx]: liveSeqResult.spokenWordCount,
    };
    hintCheckpointsRef.current = nextCheckpoints;
    setHintCheckpoints(nextCheckpoints);
    lastMistakeAlertKeyRef.current = null;
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read audio blob'));
      reader.readAsDataURL(blob);
    });

  const startLiveSpeechPreview = () => {
    const SpeechRecognitionCtor =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) return false;

    try {
      const recognition = new (SpeechRecognitionCtor as new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        maxAlternatives: number;
        onresult: (event: {
          resultIndex: number;
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void;
        onerror: (event: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
        abort: () => void;
      })();

      recognition.lang = 'ar-SA';
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let newFinals = '';
        let liveInterim = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const piece = res[0]?.transcript?.trim() || '';
          if (!piece) continue;
          if (res.isFinal) {
            newFinals += (newFinals ? ' ' : '') + piece;
          } else {
            liveInterim += (liveInterim ? ' ' : '') + piece;
          }
        }

        if (newFinals) {
          finalizedSpeechRef.current = finalizedSpeechRef.current
            ? `${finalizedSpeechRef.current} ${newFinals}`.trim()
            : newFinals;
          setRecitationInput(finalizedSpeechRef.current);
        }
        setInterimTranscript(liveInterim);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          recognitionRef.current = null;
        }
      };

      recognition.onend = () => {
        setInterimTranscript('');
        // Automatically resume continuous live speech preview if user is still recording
        if (isListeningRef.current) {
          window.setTimeout(() => {
            if (!isListeningRef.current) return;
            try {
              recognition.start();
            } catch {
              // Ignore rapid restart race
            }
          }, 150);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      return true;
    } catch {
      return false;
    }
  };

  const handleStopRecitation = () => {
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        stopLiveMetersAndMic();
      }
    } else {
      stopLiveMetersAndMic();
      if (finalizedSpeechRef.current.trim()) {
        runEvaluationForText(finalizedSpeechRef.current);
      }
    }
  };

  const handleStartSpeechRecognition = async () => {
    if (isListening) {
      handleStopRecitation();
      return;
    }
    if (isTranscribing) return;

    const isResumingMidHadith =
      Boolean(liveSeqResult && !liveSeqResult.isCompleted) &&
      (recitationInput.trim().length > 0 || Object.keys(hintCheckpointsRef.current).length > 0);

    // Reset previous audio capture; preserve progress if resuming mid-hadith
    if (recordedAudioUrlRef.current) {
      URL.revokeObjectURL(recordedAudioUrlRef.current);
      recordedAudioUrlRef.current = null;
    }
    setRecordedAudioUrl(null);
    setRecitationNotice(null);
    setInterimTranscript('');
    setRecordingSeconds(0);
    audioChunksRef.current = [];

    if (isResumingMidHadith) {
      sessionPrefixRef.current = recitationInput.trim();
      finalizedSpeechRef.current = recitationInput.trim();
    } else {
      setEvalResult(null);
      setRecitationInput('');
      setHintCheckpoints({});
      hintCheckpointsRef.current = {};
      finalizedSpeechRef.current = '';
      sessionPrefixRef.current = '';
      lastMistakeAlertKeyRef.current = null;
      completedNotifiedRef.current = false;
    }

    const hasMediaDevices =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!hasMediaDevices) {
      // Fallback to browser SpeechRecognition only
      isListeningRef.current = true;
      const started = startLiveSpeechPreview();
      if (started) {
        setIsListening(true);
        recordingTimerRef.current = window.setInterval(() => {
          setRecordingSeconds((prev) => prev + 1);
        }, 1000);
        onShowToast('الميكروفون نشط', 'ابدأ بتسميع الحديث الشريف بوضوح وتأنٍّ.', 'mic');
      } else {
        isListeningRef.current = false;
        setRecitationNotice(
          'المتصفح الحالي لا يدعم التقاط الصوت؛ يمكنك كتابة الحديث من حفظك مباشرة في المربع أدناه.'
        );
        onShowToast(
          'التسميع الكتابي البديل',
          'المتصفح الحالي لا يدعم التسجيل الصوتي؛ يمكنك كتابة المتن مباشرة.',
          'info'
        );
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;

      // Setup live microphone volume meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.7;
          source.connect(analyser);
          audioContextRef.current = ctx;

          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          let lastUpdate = 0;
          const tick = (ts: number) => {
            if (!isListeningRef.current) return;
            if (ts - lastUpdate > 65) {
              analyser.getByteTimeDomainData(dataArray);
              let sumSquares = 0;
              for (let i = 0; i < dataArray.length; i++) {
                const centered = (dataArray[i] - 128) / 128;
                sumSquares += centered * centered;
              }
              const rms = Math.sqrt(sumSquares / dataArray.length);
              const normalized = Math.min(100, Math.round(rms * 380));
              setMicLevel(normalized);
              lastUpdate = ts;
            }
            analyserFrameRef.current = requestAnimationFrame(tick);
          };
          analyserFrameRef.current = requestAnimationFrame(tick);
        } catch {
          // AudioContext optional for visual meter
        }
      }

      // Choose the best supported MIME type for broad browser/mobile support
      const preferredMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const chosenMime =
        preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopLiveMetersAndMic();
        const blobMime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: blobMime });
        audioChunksRef.current = [];
        mediaRecorderRef.current = null;

        if (blob.size < 400) {
          if (finalizedSpeechRef.current.trim()) {
            runEvaluationForText(finalizedSpeechRef.current);
          } else {
            setRecitationNotice(
              'لم يتم التقاط صوت كافٍ. تأكد من اقتراب الميكروفون ثم حاول التسميع بصوت واضح.'
            );
          }
          return;
        }

        const localUrl = URL.createObjectURL(blob);
        recordedAudioUrlRef.current = localUrl;
        setRecordedAudioUrl(localUrl);

        setIsTranscribing(true);
        setRecitationNotice('جاري تفريغ الصوت وضبط النص العربي الفصيح بدقة عالية...');

        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/recitations/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType: blobMime }),
          });
          const data = (await response.json()) as { transcript?: string; error?: string };

          if (response.ok && typeof data.transcript === 'string' && data.transcript.trim()) {
            const accurateSegment = data.transcript.trim();
            const combinedText = sessionPrefixRef.current
              ? `${sessionPrefixRef.current} ${accurateSegment}`.trim()
              : accurateSegment;
            finalizedSpeechRef.current = combinedText;
            setRecitationInput(combinedText);
            setRecitationNotice(null);
            runEvaluationForText(combinedText);
          } else if (finalizedSpeechRef.current.trim()) {
            setRecitationNotice(
              data.error ||
                'تم اعتماد النص الملتقط مباشرة من الميكروفون ويمكنك مراجعته أو تعديله.'
            );
            runEvaluationForText(finalizedSpeechRef.current);
          } else {
            setRecitationNotice(
              data.error ||
                'لم يتم التعرف على كلام واضح في التسجيل. حاول التسميع بصوت أوضح وأقرب للميكروفون.'
            );
          }
        } catch {
          if (finalizedSpeechRef.current.trim()) {
            setRecitationNotice('تم اعتماد النص الملتقط مباشرة من الميكروفون.');
            runEvaluationForText(finalizedSpeechRef.current);
          } else {
            setRecitationNotice(
              'تعذر الاتصال بخدمة التفريغ الصوتي. يمكنك إعادة المحاولة أو كتابة المتن يدوياً.'
            );
          }
        } finally {
          setIsTranscribing(false);
        }
      };

      isListeningRef.current = true;
      setIsListening(true);
      recorder.start(250);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      // Start live Web Speech preview alongside MediaRecorder when supported
      startLiveSpeechPreview();

      onShowToast(
        'جاري التقاط الصوت',
        'سمّع الحديث الشريف بوضوح، وعند الانتهاء اضغط «إيقاف التسجيل» لضبط النص تلقائياً.',
        'mic'
      );
    } catch (err) {
      abortRecitationCapture();
      const isDenied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      const msg = isDenied
        ? 'تم رفض إذن الميكروفون. يرجى السماح للموقع باستخدام الميكروفون من إعدادات المتصفح.'
        : 'تعذر الوصول إلى الميكروفون. تأكد من توصيله والسماح به، أو اكتب الحديث يدوياً.';
      setRecitationNotice(msg);
      onShowToast('تنبيه الميكروفون', msg, 'info');
    }
  };

  const handleEvaluateRecitation = () => {
    runEvaluationForText(recitationInput);
  };

  const handleClearRecitation = () => {
    abortRecitationCapture();
    if (recordedAudioUrlRef.current) {
      URL.revokeObjectURL(recordedAudioUrlRef.current);
      recordedAudioUrlRef.current = null;
    }
    setRecordedAudioUrl(null);
    setRecitationInput('');
    setInterimTranscript('');
    setHintCheckpoints({});
    hintCheckpointsRef.current = {};
    setEvalResult(null);
    setRecitationNotice(null);
    setRecordingSeconds(0);
    finalizedSpeechRef.current = '';
    sessionPrefixRef.current = '';
    lastMistakeAlertKeyRef.current = null;
    completedNotifiedRef.current = false;
  };

  const handleGuidedFillDemo = () => {
    if (!activeHadith) return;
    setHintCheckpoints({});
    hintCheckpointsRef.current = {};
    const cleanMatn = stripTashkeel(activeHadith.matn).replace(/[«»﴿﴾]/g, '').trim();
    setRecitationInput(cleanMatn);
    finalizedSpeechRef.current = cleanMatn;
    sessionPrefixRef.current = '';
    runEvaluationForText(cleanMatn, true);
  };

  const activeIndexInChapter = activeHadith
    ? chapterHadiths.findIndex((h) => h.id === activeHadith.id)
    : -1;

  // Global cross-chapter Previous / Next Hadith across the entire curriculum (1..N)
  const activeGlobalIndex = activeHadith
    ? sortedHadiths.findIndex((h) => h.id === activeHadith.id)
    : -1;
  const prevGlobalHadith =
    activeGlobalIndex > 0 ? sortedHadiths[activeGlobalIndex - 1] : null;
  const nextGlobalHadith =
    activeGlobalIndex >= 0 && activeGlobalIndex < sortedHadiths.length - 1
      ? sortedHadiths[activeGlobalIndex + 1]
      : null;

  const chapterById = useMemo(
    () => new Map(sortedChapters.map((c) => [c.id, c])),
    [sortedChapters]
  );
  const prevHadithChapter = prevGlobalHadith
    ? chapterById.get(prevGlobalHadith.chapterId) || null
    : null;
  const nextHadithChapter = nextGlobalHadith
    ? chapterById.get(nextGlobalHadith.chapterId) || null
    : null;

  // Keyboard arrow navigation (RTL: ArrowLeft -> Next Hadith, ArrowRight -> Previous Hadith)
  useEffect(() => {
    if (studentSection !== 'curriculum' || !activeHadith) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' && nextGlobalHadith) {
        e.preventDefault();
        handleJumpToHadith(nextGlobalHadith);
      } else if (e.key === 'ArrowRight' && prevGlobalHadith) {
        e.preventDefault();
        handleJumpToHadith(prevGlobalHadith);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studentSection, activeHadith, nextGlobalHadith, prevGlobalHadith, handleJumpToHadith]);

  return (
    <div className="w-full max-w-7xl mx-auto px-margin py-space-xl space-y-space-xl">
      {/* Top Progress & Curriculum Header */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-md border border-outline-variant/20 flex flex-col lg:flex-row lg:items-center justify-between gap-space-lg">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-secondary">
            <span>بوابة الطالب</span>
            <span aria-hidden="true">·</span>
            <span>{toArabicDigits(sortedChapters.length)} أبواب رئيسية</span>
            <span aria-hidden="true">·</span>
            <span>{toArabicDigits(totalHadithsCount)} حديثاً مسنداً</span>
          </div>
          <h1 className="font-headline-xl text-2xl sm:text-3xl font-bold text-primary">
            منظومة أحاديث العقيدة المعتمدة
          </h1>
          <p className="text-sm text-on-surface-variant max-w-2xl">
            اختر الباب العلمي من الفهرس الرئيسي لعرض الأحاديث، أو انتقل إلى التدريب التفاعلي أو قسم الاختبارات المعتمدة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-space-md bg-surface-container-low p-space-md rounded-xl border border-outline-variant/20">
          <div className="text-right">
            <span className="text-xs text-on-surface-variant block">إجمالي المحفوظ</span>
            <span className="font-headline-lg text-2xl font-bold text-primary tabular-nums">
              {toArabicDigits(totalMemorized)} / {toArabicDigits(totalHadithsCount)}
            </span>
          </div>
          <div className="w-32 sm:w-40">
            <div className="flex items-center justify-between text-xs font-semibold text-secondary mb-1 tabular-nums">
              <span>نسبة الإنجاز</span>
              <span>
                {toArabicDigits(
                  Math.round((totalMemorized / Math.max(1, totalHadithsCount)) * 100)
                )}
                ٪
              </span>
            </div>
            <div className="w-full h-2.5 bg-surface-container-high rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500"
                style={{
                  width: `${Math.round((totalMemorized / Math.max(1, totalHadithsCount)) * 100)}%`,
                }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('system-verification')}
            className="bg-primary text-on-primary px-space-md py-space-xs rounded-lg text-xs font-semibold hover:bg-primary-container transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-base">workspace_premium</span>
            <span>التحقق من الشهادات</span>
          </button>
        </div>
      </div>

      {/* Primary Student Section Tabs — smoothly animated & scrollable */}
      <div className="w-full overflow-x-auto no-scrollbar pb-1">
        <div className="inline-flex items-center gap-1.5 bg-surface-container-high p-1.5 rounded-xl border border-outline-variant/20 min-w-max">
          {(
            [
              { id: 'curriculum' as StudentSection, icon: 'menu_book', label: 'المنهج والأبواب' },
              { id: 'training' as StudentSection, icon: 'fitness_center', label: 'التدريب التفاعلي' },
              { id: 'exams' as StudentSection, icon: 'assignment', label: 'الاختبارات المعتمدة' },
            ] as Array<{ id: StudentSection; icon: string; label: string }>
          ).map((tab) => {
            const isActive = studentSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudentSection(tab.id)}
                className={`relative px-space-md py-space-xs rounded-lg text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 z-10 ${
                  isActive
                    ? 'text-on-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="student-section-tab"
                    transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                    className="absolute inset-0 rounded-lg bg-primary shadow-sm -z-10"
                  />
                )}
                <span className="material-symbols-outlined text-lg">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {studentSection === 'training' && (
        <StudentTrainingPanel
          hadiths={sortedHadiths}
          chapters={sortedChapters}
          onShowToast={onShowToast}
        />
      )}

      {studentSection === 'exams' && <StudentExamsPanel onShowToast={onShowToast} />}

      {studentSection === 'curriculum' && (
        <>
          {/* Navigation Breadcrumb when inside a Chapter or Hadith */}
          {selectedChapter && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-container-lowest px-space-lg py-space-sm rounded-xl border border-outline-variant/20 shadow-sm">
              <nav aria-label="مسار التنقل" className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChapterId(null);
                    setSelectedHadithId(null);
                  }}
                  className="text-secondary hover:text-primary flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-base">menu_book</span>
                  <span>فهرس الأبواب</span>
                </button>

                <span className="text-on-surface-variant" aria-hidden="true">
                  /
                </span>

                <button
                  type="button"
                  onClick={() => setSelectedHadithId(null)}
                  className={`cursor-pointer transition-colors ${
                    activeHadith ? 'text-secondary hover:text-primary' : 'text-primary font-bold'
                  }`}
                >
                  {selectedChapter.title}
                </button>

                {activeHadith && (
                  <>
                    <span className="text-on-surface-variant" aria-hidden="true">
                      /
                    </span>
                    <span className="text-primary font-bold truncate max-w-xs sm:max-w-md">
                      الحديث {toArabicDigits(activeHadith.displayNumber ?? activeHadith.id)}:{' '}
                      {activeHadith.title}
                    </span>
                  </>
                )}
              </nav>

              <button
                type="button"
                onClick={() => {
                  if (activeHadith) {
                    setSelectedHadithId(null);
                  } else {
                    setSelectedChapterId(null);
                  }
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-low hover:bg-surface-container-high text-primary flex items-center gap-1 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-base">arrow_forward</span>
                <span>{activeHadith ? 'الرجوع لأحاديث الباب' : 'الرجوع لفهرس الأبواب'}</span>
              </button>
            </div>
          )}

          {/* STAGE 1: Chapters Index ONLY (no Hadiths shown here) */}
          {selectedChapterId === null && (
            <section className="space-y-space-md">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-headline-lg text-xl sm:text-2xl font-bold text-primary">
                    فهرس أبواب العقيدة ({toArabicDigits(sortedChapters.length)}{' '}
                    {sortedChapters.length === 1
                      ? 'باب'
                      : sortedChapters.length === 2
                      ? 'بابان'
                      : sortedChapters.length <= 10
                      ? 'أبواب'
                      : 'باباً'}
                    )
                  </h2>
                  <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
                    اضغط على الباب الذي تريده لعرض الأحاديث التابعة له والبدء في التسميع والاستماع والتدريب.
                  </p>
                </div>

                <div className="relative w-full md:w-80">
                  <span className="material-symbols-outlined text-lg text-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    search
                  </span>
                  <input
                    type="search"
                    value={chapterIndexQuery}
                    onChange={(e) => setChapterIndexQuery(e.target.value)}
                    placeholder="ابحث باسم الباب أو رقم الحديث..."
                    className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl pr-10 pl-3 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              {filteredChaptersIndex.length === 0 ? (
                <div className="bg-surface-container-lowest rounded-2xl p-space-xl text-center border border-outline-variant/25 space-y-2">
                  <span className="material-symbols-outlined text-4xl text-secondary">search_off</span>
                  <p className="font-bold text-primary">لا توجد أبواب مطابقة لبحثك</p>
                  <button
                    type="button"
                    onClick={() => setChapterIndexQuery('')}
                    className="text-xs font-bold text-secondary hover:underline cursor-pointer"
                  >
                    عرض جميع الأبواب ({toArabicDigits(sortedChapters.length)})
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-lg">
                  {filteredChaptersIndex.map((chapter) => {
                    const itemsInChapter = sortedHadiths.filter((h) => h.chapterId === chapter.id);
                    const memorizedInChapter = itemsInChapter.filter(
                      (h) => progressMap[h.id]?.memorized
                    ).length;
                    const pct =
                      itemsInChapter.length > 0
                        ? Math.round((memorizedInChapter / itemsInChapter.length) * 100)
                        : 0;
                    const nums = itemsInChapter.map((h) => h.displayNumber ?? h.id);
                    const rangeLabel =
                      nums.length > 1
                        ? `${toArabicDigits(Math.min(...nums))} - ${toArabicDigits(Math.max(...nums))}`
                        : nums.length === 1
                        ? toArabicDigits(nums[0])
                        : toArabicDigits(chapter.hadithRange);

                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        onClick={() => handleSelectChapter(chapter.id)}
                        className="text-right bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm hover:shadow-xl border border-outline-variant/25 hover:border-primary/40 transition-all duration-200 flex flex-col justify-between gap-space-md cursor-pointer group"
                      >
                        <div className="space-y-space-sm">
                          <div className="flex items-start justify-between gap-3">
                            <div className="w-12 h-12 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0 group-hover:bg-primary-container transition-colors">
                              <span className="material-symbols-outlined text-2xl">{chapter.icon}</span>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <span className="text-[11px] font-bold text-primary bg-primary-fixed/30 px-2 py-1 rounded-lg tabular-nums">
                                حديث {rangeLabel}
                              </span>
                              <span className="text-xs font-bold text-secondary bg-surface-container-low px-2.5 py-1 rounded-lg tabular-nums">
                                {toArabicDigits(itemsInChapter.length)}{' '}
                                {itemsInChapter.length === 1 || itemsInChapter.length === 2
                                  ? itemsInChapter.length === 1
                                    ? 'حديث'
                                    : 'حديثان'
                                  : itemsInChapter.length <= 10
                                  ? 'أحاديث'
                                  : 'حديثاً'}
                              </span>
                            </div>
                          </div>

                          <div>
                            <h3 className="font-headline-sm text-lg font-bold text-primary group-hover:text-primary-container transition-colors leading-snug">
                              {chapter.title}
                            </h3>
                            <span className="text-xs font-semibold text-secondary block mt-0.5">
                              {chapter.subtitle}
                            </span>
                          </div>

                          <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                            {chapter.description}
                          </p>
                        </div>

                        <div className="space-y-2 pt-space-sm border-t border-outline-variant/20 w-full">
                          <div className="flex items-center justify-between text-xs font-semibold text-on-surface-variant tabular-nums">
                            <span>
                              المحفوظ: {toArabicDigits(memorizedInChapter)} /{' '}
                              {toArabicDigits(itemsInChapter.length)}
                            </span>
                            <span className="text-secondary">{toArabicDigits(pct)}٪</span>
                          </div>
                          <div className="w-full h-2 bg-surface-container-high rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between pt-1 text-xs font-bold text-primary">
                            <span>عرض أحاديث هذا الباب</span>
                            <span className="material-symbols-outlined text-base group-hover:-translate-x-1 transition-transform">
                              arrow_back
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

      {/* STAGE 2: Hadiths belonging to Selected Chapter */}
      {selectedChapter && selectedHadithId === null && (
        <section className="space-y-space-md">
          <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col md:flex-row md:items-center justify-between gap-space-md">
            <div>
              <span className="text-xs font-bold text-secondary block mb-1">
                {selectedChapter.subtitle} · {toArabicDigits(chapterHadiths.length)}{' '}
                {chapterHadiths.length <= 2
                  ? chapterHadiths.length === 1
                    ? 'حديث'
                    : 'حديثان'
                  : chapterHadiths.length <= 10
                  ? 'أحاديث'
                  : 'حديثاً'}
              </span>
              <h2 className="font-headline-lg text-xl sm:text-2xl font-bold text-primary">
                {selectedChapter.title}
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
                اختر الحديث المطلوب للدخول إلى صفحة الاستماع والتسميع والاختبار والتدريب.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute right-3 text-on-surface-variant text-lg pointer-events-none">
                  search
                </span>
                <input
                  type="search"
                  value={chapterSearchQuery}
                  onChange={(e) => setChapterSearchQuery(e.target.value)}
                  placeholder="بحث داخل الباب..."
                  className="bg-surface-container-low text-sm rounded-lg py-2 pr-9 pl-3 w-52 focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-lg">
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'memorized', label: 'المحفوظة' },
                    { id: 'remaining', label: 'المتبقية' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-primary text-on-primary shadow-sm'
                        : 'text-on-surface-variant hover:text-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredChapterHadiths.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-space-xl text-center text-sm text-on-surface-variant border border-outline-variant/20">
              لا توجد أحاديث مطابقة في هذا الباب حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
              {filteredChapterHadiths.map((hadith) => {
                const isMem = Boolean(progressMap[hadith.id]?.memorized);
                const score = progressMap[hadith.id]?.recitationScore;
                const col = customAudios[hadith.id];
                const reciterTrack =
                  col?.tracks.find((t) => t.reciterId === col.activeReciterId) || col?.tracks[0];

                return (
                  <button
                    key={hadith.id}
                    type="button"
                    onClick={() => handleSelectHadith(hadith.id)}
                    className="text-right bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm hover:shadow-lg border border-outline-variant/25 hover:border-primary/40 transition-all cursor-pointer flex flex-col justify-between gap-space-sm group"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 tabular-nums ${
                              isMem
                                ? 'bg-primary text-on-primary'
                                : 'bg-surface-container-high text-primary'
                            }`}
                          >
                            {toArabicDigits(hadith.displayNumber ?? hadith.id)}
                          </span>
                          <div>
                            <h3 className="font-headline-sm text-base font-bold text-primary group-hover:text-primary-container leading-snug">
                              {hadith.title}
                            </h3>
                            <span className="text-xs text-secondary font-semibold">
                              الراوي: {hadith.narrator}
                            </span>
                          </div>
                        </div>

                        {isMem && (
                          <span
                            className="material-symbols-outlined text-xl text-primary shrink-0"
                            title="تم الحفظ"
                          >
                            verified
                          </span>
                        )}
                      </div>

                      <p className="font-hadith-matn text-sm text-on-surface-variant line-clamp-2 leading-relaxed bg-surface-container-low/60 px-3 py-2 rounded-lg">
                        {hadith.matn}{' '}
                        <span className="font-bold text-secondary">
                          {getEndTakhrijPhrase(hadith.source)}.
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/20 text-xs">
                      <div className="space-y-0.5">
                        <div className="text-on-surface-variant">
                          <span className="font-bold text-secondary">أخرجه: </span>
                          <span>{getTakhrijPublisher(hadith.source)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {reciterTrack ? (
                            <span className="text-primary font-semibold flex items-center gap-1">
                              <span className="material-symbols-outlined text-sm text-secondary">
                                volume_up
                              </span>
                              بصوت: {reciterTrack.reciterName}
                            </span>
                          ) : (
                            <span className="text-on-surface-variant">نص وتسميع وتدريب</span>
                          )}
                          {score !== null && score !== undefined && (
                            <span className="text-secondary font-bold tabular-nums">
                              · دقة التسميع {toArabicDigits(score)}٪
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="font-bold text-primary flex items-center gap-1 shrink-0">
                        <span>فتح الحديث</span>
                        <span className="material-symbols-outlined text-base group-hover:-translate-x-1 transition-transform">
                          arrow_back
                        </span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* STAGE 3: Active Hadith Study, Listening, Recitation & Quiz Studio */}
      {selectedChapter && activeHadith && (
        <motion.section
          key={activeHadith.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="bg-surface-container-lowest rounded-2xl p-space-lg sm:p-space-xl shadow-md border border-outline-variant/20 space-y-space-lg"
        >
          {/* Hadith Header + Quick Cross-Chapter Navigation */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-space-md pb-space-md border-b border-outline-variant/30">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-secondary mb-1">
                <span>{selectedChapter.title}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  الحديث رقم {toArabicDigits(activeHadith.displayNumber ?? activeHadith.id)} من{' '}
                  {toArabicDigits(totalHadithsCount)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeHadith.grade}</span>
              </div>
              <h2 className="font-headline-lg text-xl sm:text-2xl font-bold text-primary">
                {activeHadith.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Quick Cross-Chapter Previous / Next Controls */}
              <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant/25">
                <button
                  type="button"
                  disabled={!prevGlobalHadith}
                  onClick={() => prevGlobalHadith && handleJumpToHadith(prevGlobalHadith)}
                  title={
                    prevGlobalHadith
                      ? `السابق: حديث ${toArabicDigits(prevGlobalHadith.displayNumber ?? prevGlobalHadith.id)}`
                      : 'هذا أول حديث في المقرر'
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-surface-container-high disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base">chevron_right</span>
                  <span>السابق</span>
                </button>
                <span className="px-2 text-xs font-bold text-secondary tabular-nums whitespace-nowrap">
                  {toArabicDigits(activeGlobalIndex + 1)} / {toArabicDigits(totalHadithsCount)}
                </span>
                <button
                  type="button"
                  disabled={!nextGlobalHadith}
                  onClick={() => nextGlobalHadith && handleJumpToHadith(nextGlobalHadith)}
                  title={
                    nextGlobalHadith
                      ? `التالي: حديث ${toArabicDigits(nextGlobalHadith.displayNumber ?? nextGlobalHadith.id)}`
                      : 'هذا آخر حديث في المقرر'
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-surface-container-high disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <span>التالي</span>
                  <span className="material-symbols-outlined text-base">chevron_left</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleMemorized(activeHadith.id)}
                className={`px-space-md py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  progressMap[activeHadith.id]?.memorized
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-high hover:bg-secondary-container text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-lg">
                  {progressMap[activeHadith.id]?.memorized ? 'verified' : 'bookmark_add'}
                </span>
                <span>
                  {progressMap[activeHadith.id]?.memorized ? 'تم الحفظ والإتقان' : 'تحديد كمحفوظ'}
                </span>
              </button>
            </div>
          </div>

          {/* Study Mode Tabs: استماع / تسميع / اختبار وتدريب */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-container-low p-1.5 rounded-xl">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setStudyMode('study')}
                className={`px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  studyMode === 'study'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-base">headphones</span>
                <span>الاستماع وعرض الحديث</span>
              </button>
              <button
                type="button"
                onClick={() => setStudyMode('recite')}
                className={`px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  studyMode === 'recite'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-base">mic</span>
                <span>التسميع الصوتي</span>
              </button>
            </div>

            {studyMode === 'study' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowTashkeel((prev) => !prev)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface-container-lowest border border-outline-variant/30 text-primary hover:bg-surface-container-high cursor-pointer"
                >
                  {showTashkeel ? 'إخفاء التشكيل' : 'إظهار التشكيل'}
                </button>
                <button
                  type="button"
                  onClick={() => setLargeFont((prev) => !prev)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface-container-lowest border border-outline-variant/30 text-primary hover:bg-surface-container-high cursor-pointer"
                >
                  {largeFont ? 'خط متوسط' : 'تكبير الخط'}
                </button>
              </div>
            )}
          </div>

          {/* Mode 1: Study & Listen (Read-Only Supervisor Audio) */}
          {studyMode === 'study' && (
            <div className="space-y-space-md">
              {/* Structured Hadith Presentation: الراوي + الحديث + أخرجه */}
              <div className="bg-background rounded-2xl p-space-lg sm:p-space-xl border border-outline-variant/30 space-y-space-md">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-space-sm border-b border-outline-variant/25">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-secondary">الراوي:</span>
                    <span className="text-sm font-bold text-primary">{activeHadith.narrator}</span>
                  </div>
                  <span className="text-xs text-on-surface-variant">{activeHadith.grade}</span>
                </div>

                <div className="text-center py-2">
                  <span className="text-xs font-bold text-secondary block mb-2">نص الحديث الشريف</span>
                  <p
                    className={`font-hadith-matn text-primary font-semibold leading-[2.2] ${
                      largeFont ? 'text-2xl sm:text-[26px]' : 'text-xl sm:text-[22px]'
                    }`}
                  >
                    {showTashkeel ? activeHadith.matn : stripTashkeel(activeHadith.matn)}{' '}
                    <span className="text-secondary font-bold whitespace-nowrap">
                      {getEndTakhrijPhrase(activeHadith.source)}.
                    </span>
                  </p>
                </div>

                <div className="pt-space-sm border-t border-outline-variant/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-secondary">أخرجه:</span>
                    <span className="font-bold text-primary">
                      {getTakhrijPublisher(activeHadith.source)}
                    </span>
                  </div>
                  <span className="text-on-surface-variant">{activeHadith.source}</span>
                </div>
              </div>

              {/* Hidden Audio Element */}
              {activeCustomAudio?.src && (
                <audio
                  ref={audioRef}
                  src={activeCustomAudio.src}
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) setAudioDuration(dur);
                  }}
                  onTimeUpdate={(e) => setElapsedSeconds(e.currentTarget.currentTime)}
                  onEnded={() => {
                    if (!repeatMode) setIsPlaying(false);
                  }}
                  onPause={() => setIsPlaying(false)}
                  onPlay={() => setIsPlaying(true)}
                />
              )}

              {/* Read-Only Audio Player Bar (No Add/Upload/Record Controls) */}
              <div className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/20 space-y-space-sm">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-space-md">
                  <div className="flex items-center gap-space-sm w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={handleToggleAudio}
                      className={`w-11 h-11 rounded-full flex items-center justify-center shadow-sm transition-colors cursor-pointer shrink-0 ${
                        activeCustomAudio?.src
                          ? 'bg-primary hover:bg-primary-container text-on-primary'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                      aria-label={isPlaying ? 'إيقاف الاستماع' : 'بدء الاستماع'}
                    >
                      <span className="material-symbols-outlined text-2xl">
                        {activeCustomAudio?.src
                          ? isPlaying
                            ? 'pause'
                            : 'play_arrow'
                          : 'volume_off'}
                      </span>
                    </button>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-primary block truncate max-w-[260px]">
                        {activeCustomAudio
                          ? `القارئ المعتمد: ${activeCustomAudio.reciterName}`
                          : 'بانتظار رفع الصوت من المشرف'}
                      </span>
                      <span className="text-[11px] text-on-surface-variant tabular-nums block truncate max-w-[260px]">
                        {activeCustomAudio
                          ? `${formatSeconds(elapsedSeconds)} / ${formatSeconds(
                              audioDuration || activeHadith.durationSeconds
                            )}`
                          : 'تُضاف الأصوات من بوابة المعلمين والمشرفين فقط'}
                      </span>
                    </div>
                  </div>

                  {/* Seekable Progress Bar */}
                  <div className="flex-1 w-full flex items-center">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, audioDuration || 1)}
                      step={0.1}
                      disabled={!activeCustomAudio?.src}
                      value={Math.min(elapsedSeconds, Math.max(1, audioDuration || 1))}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        setElapsedSeconds(t);
                        if (audioRef.current) audioRef.current.currentTime = t;
                      }}
                      className="w-full accent-primary cursor-pointer disabled:opacity-40"
                      aria-label="شريط تقدم الصوت"
                    />
                  </div>

                  {/* Speed & Repeat Controls */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {([0.85, 1, 1.2] as const).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`px-2 py-1 rounded-md text-xs font-semibold tabular-nums cursor-pointer ${
                          playbackSpeed === spd
                            ? 'bg-primary text-on-primary'
                            : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary'
                        }`}
                      >
                        {toArabicDigits(spd)}x
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setRepeatMode((prev) => !prev)}
                      title="تكرار التلاوة للحفظ"
                      className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                        repeatMode
                          ? 'bg-secondary text-on-secondary'
                          : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-base">repeat</span>
                    </button>
                  </div>
                </div>

                {/* Read-only Reciter Switcher for 1..3 assigned reciters */}
                {activeTracks.length >= 1 && (
                  <div className="flex flex-wrap items-center gap-2 pt-space-sm border-t border-outline-variant/25">
                    <span className="text-xs font-bold text-secondary flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">record_voice_over</span>
                      {activeTracks.length > 1
                        ? `اختر القارئ (${toArabicDigits(activeTracks.length)} قراء متاحون):`
                        : 'القارئ المسند لهذا الحديث:'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeTracks.map((track) => {
                        const isCurrent = track.reciterId === activeCustomAudio?.reciterId;
                        return (
                          <button
                            key={track.reciterId}
                            type="button"
                            onClick={() => {
                              setSelectedReciterByHadith((prev) => ({
                                ...prev,
                                [activeHadith.id]: track.reciterId,
                              }));
                              setIsPlaying(false);
                              setElapsedSeconds(0);
                            }}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-primary text-on-primary shadow-sm'
                                : 'bg-surface-container-lowest text-primary border border-outline-variant/40 hover:bg-surface-container-high'
                            }`}
                          >
                            {track.reciterName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mode 2: Smart Progressive Mistake-Gated Recitation Testing */}
          {studyMode === 'recite' && liveSeqResult && (
            <div className="space-y-space-md bg-background rounded-2xl p-space-lg border border-outline-variant/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-headline-sm text-base font-bold text-primary">
                    اختبار التسميع التتابعي الذكي
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    تُكشف كلمات الحديث تباعاً كلما سمّعت بشكل صحيح؛ وعند أي خطأ يتوقف إكمال الحديث مع تنبيه بسيط حتى تُصحّح الكلمة أو تضغط زر التلميح.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isTranscribing}
                    onClick={handleStartSpeechRecognition}
                    className={`px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 whitespace-nowrap ${
                      isListening
                        ? 'bg-error text-on-error shadow-sm'
                        : 'bg-primary text-on-primary hover:bg-primary-container shadow-sm'
                    }`}
                  >
                    <span className="material-symbols-outlined text-base">
                      {isListening ? 'stop_circle' : 'mic'}
                    </span>
                    <span>
                      {isListening
                        ? 'إيقاف التسجيل'
                        : isTranscribing
                        ? 'جاري تفريغ الصوت...'
                        : !liveSeqResult.isCompleted &&
                          (recitationInput.trim().length > 0 ||
                            liveSeqResult.hintedTargetCount > 0)
                        ? 'متابعة التسميع الصوتي'
                        : 'بدء التسميع الصوتي'}
                    </span>
                  </button>

                  {!liveSeqResult.isCompleted && (
                    <button
                      type="button"
                      disabled={isTranscribing}
                      onClick={handleUseRecitationHint}
                      className="px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-bold bg-secondary-container text-on-secondary-fixed hover:bg-secondary hover:text-on-secondary disabled:opacity-50 flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-base">lightbulb</span>
                      <span>تلميح</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleGuidedFillDemo}
                    disabled={isListening || isTranscribing}
                    className="px-space-sm py-space-xs rounded-lg text-xs font-semibold bg-surface-container-low text-on-surface-variant hover:text-primary border border-outline-variant/30 disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    محاكاة تسميع متقن
                  </button>
                </div>
              </div>

              {/* Progressive Word-by-Word Reveal Board (Stops on Mistake!) */}
              <div className="bg-surface-container-lowest rounded-xl p-space-md border border-outline-variant/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-primary">
                    <span className="material-symbols-outlined text-base text-secondary">
                      {liveSeqResult.isCompleted ? 'verified' : 'auto_stories'}
                    </span>
                    <span>
                      {liveSeqResult.isCompleted
                        ? 'تم إتمام الحديث بنجاح'
                        : 'متابعة التسميع كلمة بكلمة'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                    <span className="text-primary">
                      المنجز: {toArabicDigits(liveSeqResult.revealedTargetCount)} /{' '}
                      {toArabicDigits(liveSeqResult.totalTargetWords)} كلمة (
                      {toArabicDigits(liveSeqResult.progressPercent)}٪)
                    </span>
                    {liveSeqResult.hintedTargetCount > 0 && (
                      <span className="text-secondary">
                        تلميحات: {toArabicDigits(liveSeqResult.hintedTargetCount)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      showRecitationMistake
                        ? 'bg-error'
                        : liveSeqResult.isCompleted
                        ? 'bg-primary'
                        : 'bg-secondary'
                    }`}
                    style={{ width: `${liveSeqResult.progressPercent}%` }}
                  />
                </div>

                {/* Hadith Matn Slots — Hidden beyond stalled/current word */}
                <div
                  dir="rtl"
                  className="flex flex-wrap items-center gap-1.5 leading-loose p-3.5 rounded-xl bg-background/70 border border-outline-variant/20 min-h-[96px]"
                >
                  {liveSeqResult.words.map((item, idx) => {
                    if (item.isPunctuation) {
                      if (item.status === 'hidden') return null;
                      return (
                        <span
                          key={idx}
                          className="text-base sm:text-lg font-hadith-matn font-bold text-secondary px-0.5"
                        >
                          {item.word}
                        </span>
                      );
                    }

                    if (item.status === 'matched') {
                      return (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md text-base sm:text-lg font-hadith-matn font-semibold bg-primary-fixed/45 text-primary transition-all"
                        >
                          {item.word}
                        </span>
                      );
                    }

                    if (item.status === 'hinted') {
                      return (
                        <span
                          key={idx}
                          title="تم كشفها بزر التلميح"
                          className="px-2 py-0.5 rounded-md text-base sm:text-lg font-hadith-matn font-semibold bg-secondary-container/75 text-on-secondary-fixed border border-secondary/35 transition-all"
                        >
                          {item.word}
                        </span>
                      );
                    }

                    if (item.status === 'current') {
                      return (
                        <motion.span
                          key={`curr-${idx}-${showRecitationMistake ? 'err' : 'wait'}`}
                          animate={
                            showRecitationMistake
                              ? { x: [0, -4, 4, -3, 3, 0] }
                              : { x: 0 }
                          }
                          transition={{ duration: 0.35 }}
                          className={`inline-flex items-center justify-center min-w-[56px] h-8 px-2.5 rounded-lg border-2 border-dashed text-xs font-bold transition-colors ${
                            showRecitationMistake
                              ? 'border-error bg-error-container/50 text-error'
                              : 'border-primary/55 bg-primary-fixed/20 text-primary/80 animate-pulse'
                          }`}
                        >
                          {showRecitationMistake ? 'راجع الكلمة' : '•••'}
                        </motion.span>
                      );
                    }

                    return (
                      <span
                        key={idx}
                        aria-hidden="true"
                        className="inline-block w-11 h-7 rounded-md bg-surface-container-high/70 border border-outline-variant/20"
                      />
                    );
                  })}

                  {liveSeqResult.isCompleted && (
                    <span className="px-2 py-0.5 text-base sm:text-lg font-hadith-matn font-bold text-secondary">
                      {getEndTakhrijPhrase(activeHadith.source)}.
                    </span>
                  )}
                </div>

                {/* Subtle Inline Mistake Alert (Appears ONLY on mistake until corrected or Hint is clicked) */}
                <AnimatePresence>
                  {showRecitationMistake && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      role="status"
                      aria-live="polite"
                      className="rounded-xl px-3.5 py-2.5 bg-error-container/45 border border-error/30 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2 text-xs sm:text-sm text-on-error-container">
                        <span className="material-symbols-outlined text-lg text-error shrink-0">
                          error_outline
                        </span>
                        <span>
                          <strong className="font-bold">تنبيه بسيط:</strong> توقف إكمال الحديث عند
                          كلمة غير مطابقة
                          {liveSeqResult.wrongSpokenWord ? (
                            <>
                              {' '}
                              (المُلتقط:{' '}
                              <span className="font-bold underline decoration-error/60">
                                {liveSeqResult.wrongSpokenWord}
                              </span>
                              )
                            </>
                          ) : null}
                          . أعد نطقها بشكل صحيح للمتابعة، أو اضغط على زر التلميح.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleUseRecitationHint}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-secondary text-on-secondary hover:opacity-90 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                      >
                        <span className="material-symbols-outlined text-sm">lightbulb</span>
                        <span>تلميح (إظهار الكلمة)</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-on-surface-variant pt-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-primary-fixed/60 border border-primary/30 inline-block" />
                    كلمة صحيحة
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-secondary-container border border-secondary/40 inline-block" />
                    كُشفت بالتلميح
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-surface-container-high border border-outline-variant/30 inline-block" />
                    بانتظار التسميع الصحيح
                  </span>
                </div>
              </div>

              {/* Live Voice Capture Visualizer & Status */}
              {isListening && (
                <div className="bg-surface-container-lowest rounded-xl p-space-md border-2 border-error/40 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-error animate-pulse shrink-0" />
                      <span className="text-xs sm:text-sm font-bold text-error">
                        جاري التقاط الصوت ومطابقة الكلمات مباشرة...
                      </span>
                      <span className="text-xs font-bold text-primary bg-surface-container-low px-2 py-0.5 rounded-md tabular-nums">
                        {formatSeconds(recordingSeconds)}
                      </span>
                    </div>

                    {/* Live 10-bar audio amplitude meter */}
                    <div
                      className="flex items-end gap-1 h-6"
                      aria-label="مستوى التقاط الصوت"
                    >
                      {[0.35, 0.55, 0.8, 1, 0.7, 0.9, 0.6, 0.95, 0.75, 0.45].map((weight, idx) => {
                        const barHeight = Math.max(
                          4,
                          Math.min(24, Math.round((micLevel / 100) * 24 * weight) + 4)
                        );
                        return (
                          <span
                            key={idx}
                            className="w-1.5 rounded-full bg-primary transition-all duration-75"
                            style={{ height: `${barHeight}px` }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {interimTranscript && (
                    <div className="bg-surface-container-low/80 rounded-lg px-3 py-2 text-sm font-hadith-matn text-on-surface-variant border border-outline-variant/20">
                      <span className="text-xs font-sans font-bold text-secondary ml-1.5">
                        يُلتقط الآن:
                      </span>
                      <span>{interimTranscript}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Server-Side High-Accuracy Arabic Transcription Indicator */}
              {isTranscribing && (
                <div className="bg-primary-fixed/30 rounded-xl p-space-md border border-primary/25 flex items-center gap-3">
                  <span className="material-symbols-outlined text-2xl text-primary animate-spin">
                    progress_activity
                  </span>
                  <div className="text-xs sm:text-sm">
                    <p className="font-bold text-primary">
                      جاري معالجة الصوت واستخراج النص العربي بدقة عالية...
                    </p>
                    <p className="text-on-surface-variant text-xs mt-0.5">
                      سيتم التحقق من مطابقة كلمات الحديث تلقائياً خلال لحظات.
                    </p>
                  </div>
                </div>
              )}

              {recitationNotice && !isTranscribing && (
                <div className="bg-surface-container-low rounded-xl px-4 py-2.5 border border-outline-variant/30 text-xs sm:text-sm text-on-surface-variant flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-secondary shrink-0">
                    info
                  </span>
                  <span>{recitationNotice}</span>
                </div>
              )}

              {/* Student Voice Playback Preview */}
              {recordedAudioUrl && !isListening && (
                <div className="bg-surface-container-lowest rounded-xl px-4 py-3 border border-outline-variant/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-primary shrink-0">
                    <span className="material-symbols-outlined text-lg text-secondary">
                      graphic_eq
                    </span>
                    <span>استمع لتسجيلك الصوتي ({formatSeconds(recordingSeconds)}):</span>
                  </div>
                  <audio
                    controls
                    src={recordedAudioUrl}
                    className="h-9 w-full sm:w-80"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-on-surface-variant block mb-1">
                    اسم الطالب (لإرسال التقرير للمشرف)
                  </label>
                  <input
                    type="text"
                    value={studentNameInput}
                    onChange={(e) => setStudentNameInput(e.target.value)}
                    className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-primary">
                    النص الملتقط من التسميع (أو التسميع الكتابي المباشر):
                  </label>
                  {(recitationInput ||
                    recordedAudioUrl ||
                    liveSeqResult.hintedTargetCount > 0) &&
                    !isListening &&
                    !isTranscribing && (
                      <button
                        type="button"
                        onClick={handleClearRecitation}
                        className="text-xs font-semibold text-on-surface-variant hover:text-error flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <span className="material-symbols-outlined text-sm">delete_sweep</span>
                        <span>مسح وإعادة من البداية</span>
                      </button>
                    )}
                </div>
                <textarea
                  dir="rtl"
                  rows={3}
                  value={liveSpokenText}
                  onChange={(e) => {
                    setRecitationInput(e.target.value);
                    finalizedSpeechRef.current = e.target.value;
                  }}
                  readOnly={isListening || isTranscribing}
                  placeholder="ابدأ بالتسميع الصوتي أو اكتب الحديث من حفظك هنا لتُكشف كلماته تباعاً..."
                  className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-space-md text-base sm:text-lg font-hadith-matn leading-loose text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEvaluateRecitation}
                    disabled={!recitationInput.trim() || isListening || isTranscribing}
                    className="bg-primary disabled:opacity-50 hover:bg-primary-container text-on-primary px-space-lg py-space-xs rounded-lg text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {liveSeqResult.isCompleted ? 'تحديث تقييم الإتمام' : 'التحقق من التسميع'}
                  </button>

                  {!liveSeqResult.isCompleted && (
                    <button
                      type="button"
                      disabled={isTranscribing}
                      onClick={handleUseRecitationHint}
                      className="px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-semibold bg-secondary-container text-on-secondary-fixed hover:bg-secondary hover:text-on-secondary disabled:opacity-50 flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-base">lightbulb</span>
                      <span>تلميح الكلمة التالية</span>
                    </button>
                  )}
                </div>

                {liveSeqResult.isCompleted && (
                  <button
                    type="button"
                    onClick={() => {
                      onSubmitToSupervisor({
                        studentName: studentNameInput.trim() || 'طالب العلم',
                        studentId: 'STU-1446-NEW',
                        hadithId: activeHadith.id,
                        hadithTitle: activeHadith.title,
                        accuracy: evalResult?.accuracy ?? liveSeqResult.accuracy,
                        transcript: recitationInput,
                      });
                    }}
                    className="bg-secondary text-on-secondary px-space-md py-space-xs rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 hover:opacity-95 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-base">send</span>
                    <span>إرسال التسجيل لاعتماد المعلم</span>
                  </button>
                )}
              </div>

              {/* Completion Summary Card (Shown ONLY once the full hadith is completed) */}
              {liveSeqResult.isCompleted && (
                <div className="bg-surface-container-lowest rounded-xl p-space-md border border-primary/30 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-bold text-primary flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-primary text-lg">
                        verified
                      </span>
                      <span>تم إتمام تسميع الحديث بنجاح!</span>
                    </span>
                    <span className="font-bold text-secondary tabular-nums">
                      دقة الحفظ الذاتي: {toArabicDigits(liveSeqResult.accuracy)}٪ (
                      {toArabicDigits(liveSeqResult.matchedTargetCount)} /{' '}
                      {toArabicDigits(liveSeqResult.totalTargetWords)} كلمة
                      {liveSeqResult.hintedTargetCount > 0
                        ? ` · ${toArabicDigits(liveSeqResult.hintedTargetCount)} تلميح`
                        : ''}
                      )
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    أكملت جميع كلمات الحديث الشريف بنجاح. يمكنك الآن إرسال التسميع لاعتماد المعلم
                    أو الانتقال مباشرة إلى الحديث التالي.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Metadata & Scholarly Benefit */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm text-center">
            <div className="bg-surface-container-low p-space-sm rounded-lg">
              <span className="text-xs text-secondary font-bold block">الراوي</span>
              <span className="font-semibold text-sm text-primary">{activeHadith.narrator}</span>
            </div>
            <div className="bg-surface-container-low p-space-sm rounded-lg">
              <span className="text-xs text-secondary font-bold block">أخرجه</span>
              <span className="font-semibold text-sm text-primary">
                {getTakhrijPublisher(activeHadith.source)}
              </span>
            </div>
            <div className="bg-surface-container-low p-space-sm rounded-lg">
              <span className="text-xs text-secondary font-bold block">المصنف ودرجة الإسناد</span>
              <span className="font-semibold text-sm text-primary">
                {activeHadith.source} · {activeHadith.grade}
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/20 flex items-start gap-space-sm">
            <span className="material-symbols-outlined text-secondary text-xl shrink-0 mt-0.5">
              lightbulb
            </span>
            <div>
              <span className="text-xs font-bold text-secondary block">الفائدة العقدية المستنبطة</span>
              <p className="text-sm text-on-surface mt-0.5 leading-relaxed">{activeHadith.benefit}</p>
            </div>
          </div>

          {/* Seamless Cross-Chapter Previous / Next Hadith Navigation */}
          <div className="grid grid-cols-1 sm:grid-cols-3 items-stretch gap-3 pt-4 border-t border-outline-variant/30">
            <button
              type="button"
              disabled={!prevGlobalHadith}
              onClick={() => prevGlobalHadith && handleJumpToHadith(prevGlobalHadith)}
              className="px-4 py-3 rounded-xl text-right bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/25 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-3 cursor-pointer transition-colors group"
            >
              <span className="material-symbols-outlined text-xl text-primary group-hover:translate-x-0.5 transition-transform shrink-0">
                arrow_forward
              </span>
              <div className="min-w-0 flex-1">
                <span className="text-xs font-bold text-primary block">الحديث السابق</span>
                {prevGlobalHadith ? (
                  <span className="text-[11px] text-on-surface-variant block truncate">
                    حديث {toArabicDigits(prevGlobalHadith.displayNumber ?? prevGlobalHadith.id)}
                    {prevGlobalHadith.chapterId !== activeHadith.chapterId && prevHadithChapter
                      ? ` · ${prevHadithChapter.title}`
                      : ` · ${prevGlobalHadith.title}`}
                  </span>
                ) : (
                  <span className="text-[11px] text-on-surface-variant block">بداية المقرر</span>
                )}
              </div>
            </button>

            <div className="flex flex-col items-center justify-center text-center px-3 py-2 rounded-xl bg-surface-container-low/50">
              <span className="text-xs font-bold text-primary tabular-nums">
                الحديث {toArabicDigits(activeGlobalIndex + 1)} من {toArabicDigits(totalHadithsCount)}
              </span>
              <span className="text-[11px] text-on-surface-variant tabular-nums mt-0.5">
                في هذا الباب: {toArabicDigits(activeIndexInChapter + 1)} من{' '}
                {toArabicDigits(chapterHadiths.length)}
              </span>
            </div>

            <button
              type="button"
              disabled={!nextGlobalHadith}
              onClick={() => nextGlobalHadith && handleJumpToHadith(nextGlobalHadith)}
              className="px-4 py-3 rounded-xl text-left bg-primary hover:bg-primary-container text-on-primary disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-between gap-3 cursor-pointer transition-colors group"
            >
              <div className="min-w-0 flex-1 text-right">
                <span className="text-xs font-bold block">الحديث التالي</span>
                {nextGlobalHadith ? (
                  <span className="text-[11px] text-on-primary/80 block truncate">
                    حديث {toArabicDigits(nextGlobalHadith.displayNumber ?? nextGlobalHadith.id)}
                    {nextGlobalHadith.chapterId !== activeHadith.chapterId && nextHadithChapter
                      ? ` · ${nextHadithChapter.title}`
                      : ` · ${nextGlobalHadith.title}`}
                  </span>
                ) : (
                  <span className="text-[11px] text-on-primary/80 block">نهاية المقرر</span>
                )}
              </div>
              <span className="material-symbols-outlined text-xl group-hover:-translate-x-0.5 transition-transform shrink-0">
                arrow_back
              </span>
            </button>
          </div>
        </motion.section>
      )}
        </>
      )}
    </div>
  );
}
