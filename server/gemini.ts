import { GoogleGenAI } from '@google/genai';

const ALLOWED_TRANSCRIBE_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
]);

export function sanitizeAudioMimeType(rawMime?: string): string {
  const base = (rawMime || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (ALLOWED_TRANSCRIBE_MIMES.has(base)) {
    return base === 'audio/m4a' ? 'audio/mp4' : base;
  }
  return 'audio/webm';
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function transcribeArabicRecitationAudio(
  audioBase64: string,
  rawMimeType?: string
): Promise<string> {
  const ai = createGeminiClient();
  const mimeType = sanitizeAudioMimeType(rawMimeType);

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: audioBase64,
          },
        },
        {
          text: 'فرّغ هذا التسجيل الصوتي باللغة العربية الفصحى بدقة تامة كما نُطق تماماً (تسميع حديث نبوي شريف). اكتب النص العربي المنطوق فقط دون أي مقدمات أو شروحات أو علامات إضافية. إن لم يوجد كلام واضح فأعد نصاً فارغاً.',
        },
      ],
    },
  });

  const text = (response.text ?? '').trim();
  return text.replace(/^["«]+|["»]+$/g, '').trim();
}

