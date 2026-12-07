import { SPEECH_PHRASES, type LangCode } from './i18n.ts';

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

  return raw
    .replace(/√/g, ' root ')
    .replace(/⇒/g, ', ')
    .replace(/≡/g, ' = ')
    .replace(/×/g, ' गुणा ')
    .replace(/÷/g, ' / ')
    .replace(/−/g, ' - ')
    .replace(/[_•]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildLocalizedAnchorScript(params: {
  questionNumber: number;
  prompt: string;
  options: string[];
  lang: LangCode;
  introCue?: string;
  outroCue?: string;
}): { fullText: string; segments: Array<{ text: string; pauseAfterMs: number }> } {
  const phrases = SPEECH_PHRASES[params.lang] || SPEECH_PHRASES.en;
  const cleanedPrompt = cleanTextForSpeech(params.prompt, params.lang);
  const segments: Array<{ text: string; pauseAfterMs: number }> = [];

  if (params.introCue && params.outroCue) {
    // KBC Anchor Stage Flow: Read ONLY the question TWICE while options stay hidden, then cue timer start
    segments.push({
      text: `${params.introCue}... ${cleanedPrompt}`,
      pauseAfterMs: 520,
    });
    segments.push({
      text: cleanedPrompt,
      pauseAfterMs: 420,
    });
    segments.push({
      text: params.outroCue,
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
        text: `${phrases.questionNo(params.questionNumber)}... ${cleanedPrompt}`,
        pauseAfterMs: 360,
      });
    }

    params.options.forEach((opt, idx) => {
      const isLastOpt = idx === params.options.length - 1;
      segments.push({
        text: `${phrases.optionLabel(String.fromCharCode(65 + idx))}... ${cleanTextForSpeech(opt, params.lang)}`,
        pauseAfterMs: isLastOpt ? (params.outroCue ? 280 : 0) : 210,
      });
    });

    if (params.outroCue) {
      segments.push({
        text: params.outroCue,
        pauseAfterMs: 120,
      });
    }
  }

  const fullText = segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .map((seg) => (/[.?!।]$/.test(seg) ? seg : `${seg}.`))
    .join(' ');
  return { fullText, segments };
}
