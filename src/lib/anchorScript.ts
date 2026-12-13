import { SPEECH_PHRASES, type LangCode } from './i18n.ts';

const MATH_WORDS_BY_LANG: Record<
  LangCode,
  { times: string; root: string; divide: string; minus: string; squared: string; cubed: string; power: string }
> = {
  en: { times: ' times ', root: ' square root of ', divide: ' divided by ', minus: ' minus ', squared: ' squared ', cubed: ' cubed ', power: ' to the power ' },
  hi: { times: ' गुणा ', root: ' वर्गमूल ', divide: ' भाग ', minus: ' घटाव ', squared: ' वर्ग ', cubed: ' घन ', power: ' की घात ' },
  bn: { times: ' গুণ ', root: ' বর্গমূল ', divide: ' ভাগ ', minus: ' বিয়োগ ', squared: ' বর্গ ', cubed: ' ঘন ', power: ' এর ঘাত ' },
  as: { times: ' গুণ ', root: ' বৰ্গমূল ', divide: ' হৰণ ', minus: ' বিয়োগ ', squared: ' বৰ্গ ', cubed: ' ঘন ', power: ' ৰ ঘাত ' },
  or: { times: ' ଗୁଣନ ', root: ' ବର୍ଗମୂଳ ', divide: ' ହରଣ ', minus: ' ବିୟୋଗ ', squared: ' ବର୍ଗ ', cubed: ' ଘନ ', power: ' ର ଘାତ ' },
  ta: { times: ' பெருக்கல் ', root: ' வர்க்கமூலம் ', divide: ' வகுத்தல் ', minus: ' கழித்தல் ', squared: ' வர்க்கம் ', cubed: ' கனம் ', power: ' அடுக்கு ' },
  te: { times: ' గుణకారం ', root: ' వర్గమూలం ', divide: ' భాగాహారం ', minus: ' తీసివేత ', squared: ' వర్గం ', cubed: ' ఘనం ', power: ' ఘాతం ' },
  sat: { times: ' ᱜᱩᱱᱟ ', root: ' ᱵᱚᱨᱜᱚᱢᱩᱞ ', divide: ' ᱦᱟᱹᱴᱤᱧ ', minus: ' ᱵᱤᱭᱳᱜ ', squared: ' ᱵᱚᱨᱜᱚ ', cubed: ' ᱜᱷᱚᱱ ', power: ' ᱨᱮᱭᱟᱜ ᱜᱷᱟᱛ ' },
};

export function cleanTextForSpeech(raw: string, lang: LangCode): string {
  if (lang === 'en') {
    return raw
      .replace(/\^2\b/g, ' squared ')
      .replace(/\^3\b/g, ' cubed ')
      .replace(/\^/g, ' to the power ')
      .replace(/√/g, ' square root of ')
      .replace(/⇒/g, ', implies ')
      .replace(/≡/g, ' is congruent to ')
      .replace(/×/g, ' times ')
      .replace(/÷/g, ' divided by ')
      .replace(/−/g, ' minus ')
      .replace(/≤/g, ' less than or equal to ')
      .replace(/≥/g, ' greater than or equal to ')
      .replace(/≠/g, ' not equal to ')
      .replace(/O\(log\s*N\)/gi, 'big O of log N')
      .replace(/O\(N\s*log\s*N\)/gi, 'big O of N log N')
      .replace(/O\(1\)/gi, 'big O of 1')
      .replace(/O\(N\)/gi, 'big O of N')
      .replace(/[_•]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const mathWords = MATH_WORDS_BY_LANG[lang] || MATH_WORDS_BY_LANG.hi;
  return raw
    .replace(/\^2\b/g, mathWords.squared)
    .replace(/\^3\b/g, mathWords.cubed)
    .replace(/\^/g, mathWords.power)
    .replace(/√/g, mathWords.root)
    .replace(/⇒/g, ', ')
    .replace(/≡/g, ' = ')
    .replace(/×/g, mathWords.times)
    .replace(/÷/g, mathWords.divide)
    .replace(/−/g, mathWords.minus)
    .replace(/≤/g, ' <= ')
    .replace(/≥/g, ' >= ')
    .replace(/≠/g, ' != ')
    .replace(/[_•]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function ensureSentenceEnd(text: string, lang: LangCode): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (/[.?!।᱾᱿]$/.test(trimmed)) return trimmed;
  if (lang === 'sat') return `${trimmed}᱾`;
  return lang === 'hi' || lang === 'bn' || lang === 'as' || lang === 'or'
    ? `${trimmed}।`
    : `${trimmed}.`;
}

export interface StructuredAnchorParts {
  numberText: string;
  questionText: string;
  optionsAndTimerText: string;
  mainBodyText: string;
  questionRatio: number;
  fullText: string;
}

export function buildStructuredAnchorParts(params: {
  questionNumber: number;
  prompt: string;
  options: string[];
  lang: LangCode;
  introCue?: string;
  outroCue?: string;
}): StructuredAnchorParts {
  const phrases = SPEECH_PHRASES[params.lang] || SPEECH_PHRASES.hi;
  const cleanedPrompt = cleanTextForSpeech(params.prompt, params.lang);
  const numberText = ensureSentenceEnd(phrases.questionNo(params.questionNumber), params.lang);
  const promptOnce = ensureSentenceEnd(cleanedPrompt, params.lang);
  const questionText = `${promptOnce} ${promptOnce}`.trim();

  const optionParts = params.options.map((opt, idx) =>
    ensureSentenceEnd(
      `${phrases.optionLabel(String.fromCharCode(65 + idx))}, ${cleanTextForSpeech(opt, params.lang)}`,
      params.lang
    )
  );
  const outro = params.outroCue ? ensureSentenceEnd(params.outroCue, params.lang) : '';
  const optionsAndTimerText = [...optionParts, outro].filter(Boolean).join(' ');
  const mainBodyText = [questionText, optionsAndTimerText].filter(Boolean).join(' ... ');
  const questionRatio =
    mainBodyText.length > 0
      ? Math.max(0.18, Math.min(0.75, questionText.length / mainBodyText.length))
      : 0.45;
  const fullText = [numberText, mainBodyText].filter(Boolean).join(' ');

  return {
    numberText,
    questionText,
    optionsAndTimerText,
    mainBodyText,
    questionRatio,
    fullText,
  };
}

export function buildLocalizedAnchorScript(params: {
  questionNumber: number;
  prompt: string;
  options: string[];
  lang: LangCode;
  introCue?: string;
  outroCue?: string;
}): { fullText: string; segments: Array<{ text: string; pauseAfterMs: number }> } {
  const phrases = SPEECH_PHRASES[params.lang] || SPEECH_PHRASES.hi;
  const cleanedPrompt = cleanTextForSpeech(params.prompt, params.lang);
  const segments: Array<{ text: string; pauseAfterMs: number }> = [];

  if (params.introCue && params.outroCue) {
    // KBC Anchor Stage Flow: Question Number -> 2s pause -> question x2 -> options A-D -> timer cue
    segments.push({
      text: ensureSentenceEnd(phrases.questionNo(params.questionNumber), params.lang),
      pauseAfterMs: 2000,
    });
    segments.push({
      text: ensureSentenceEnd(cleanedPrompt, params.lang),
      pauseAfterMs: 360,
    });
    segments.push({
      text: ensureSentenceEnd(cleanedPrompt, params.lang),
      pauseAfterMs: 380,
    });
    params.options.forEach((opt, idx) => {
      const isLastOpt = idx === params.options.length - 1;
      segments.push({
        text: ensureSentenceEnd(
          `${phrases.optionLabel(String.fromCharCode(65 + idx))}: ${cleanTextForSpeech(opt, params.lang)}`,
          params.lang
        ),
        pauseAfterMs: isLastOpt ? 300 : 220,
      });
    });
    segments.push({
      text: ensureSentenceEnd(params.outroCue, params.lang),
      pauseAfterMs: 60,
    });
  } else {
    if (params.introCue) {
      segments.push({
        text: `${params.introCue}... ${cleanedPrompt}`,
        pauseAfterMs: 380,
      });
    } else {
      segments.push({
        text: ensureSentenceEnd(phrases.questionNo(params.questionNumber), params.lang),
        pauseAfterMs: 2000,
      });
      segments.push({
        text: ensureSentenceEnd(cleanedPrompt, params.lang),
        pauseAfterMs: 360,
      });
    }

    params.options.forEach((opt, idx) => {
      const isLastOpt = idx === params.options.length - 1;
      segments.push({
        text: ensureSentenceEnd(
          `${phrases.optionLabel(String.fromCharCode(65 + idx))}: ${cleanTextForSpeech(opt, params.lang)}`,
          params.lang
        ),
        pauseAfterMs: isLastOpt ? (params.outroCue ? 280 : 0) : 210,
      });
    });

    if (params.outroCue) {
      segments.push({
        text: ensureSentenceEnd(params.outroCue, params.lang),
        pauseAfterMs: 120,
      });
    }
  }

  const fullText = segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ');
  return { fullText, segments };
}
