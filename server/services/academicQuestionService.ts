import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../repositories/dataStore.js';
import type { DifficultyLevel, IQuestion } from '../models/schemas.js';
import {
  formatAcademicSubjectKey,
  getBoardDisplayLabel,
  type AcademicBoardId,
  type AcademicClassLevel,
} from '../../src/lib/academicCatalog.js';
import { ACADEMIC_SEED_BANK } from './academicSeedBank.js';

const inFlightPopulate = new Map<string, Promise<void>>();

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function normalizeSubjectAlias(subjectName: string): string[] {
  const s = subjectName.trim();
  const aliases = new Set<string>([s]);
  if (s === 'English Core') aliases.add('English');
  if (s === 'English') aliases.add('English Core');
  if (s === 'Social Studies') aliases.add('Social Science');
  if (s === 'Social Science') aliases.add('Social Studies');
  if (s === 'Information Technology' || s === 'Computer Applications') {
    aliases.add('Computer Science');
  }
  if (s === 'Computer Science') {
    aliases.add('Computer Applications');
    aliases.add('Information Technology');
  }
  return Array.from(aliases);
}

async function generateAcademicQuestionsWithGemini(params: {
  classLevel: AcademicClassLevel;
  boardLabel: string;
  subject: string;
  difficulty: string;
  count: number;
  existingPrompts: Set<string>;
}): Promise<Array<Omit<IQuestion, '_id' | 'createdAt'>>> {
  const ai = getAiClient();
  if (!ai) return [];

  const diffPrompt =
    params.difficulty === 'all'
      ? 'a balanced mix of beginner, intermediate, and advanced conceptual textbook questions'
      : `${params.difficulty}-level questions`;

  const avoidSample = Array.from(params.existingPrompts).slice(0, 12);
  const avoidInstruction =
    avoidSample.length > 0
      ? `\nDo NOT repeat or rephrase any of these existing questions:\n${avoidSample.map((p) => `- ${p}`).join('\n')}`
      : '';

  const promptText = `Generate exactly ${params.count} accurate, Indian school curriculum multiple-choice questions for Class ${params.classLevel} (${params.boardLabel} Board), Subject: ${params.subject}.
Include ${diffPrompt} strictly matching official Class ${params.classLevel} ${params.boardLabel} ${params.subject} textbooks and syllabus chapters.
Every question must have:
- clear prompt (if Hindi subject, write the prompt, options, and explanation in natural Devanagari Hindi; otherwise write in clear English)
- exactly 4 distinct options
- correctOptionIndex (integer 0 to 3 matching the exact right option)
- concise, accurate step-by-step textbook explanation
- topic (chapter or unit name, e.g. "Linear Equations", "Cell Structure")
- difficulty ("beginner" | "intermediate" | "advanced")${avoidInstruction}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              prompt: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctOptionIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              topic: { type: Type.STRING },
              difficulty: { type: Type.STRING },
            },
            required: ['prompt', 'options', 'correctOptionIndex', 'explanation', 'topic', 'difficulty'],
          },
        },
      },
    });

    const parsed = JSON.parse(response.text || '[]') as Array<{
      prompt?: string;
      options?: string[];
      correctOptionIndex?: number;
      explanation?: string;
      topic?: string;
      difficulty?: string;
    }>;

    const subjectKey = formatAcademicSubjectKey(params.classLevel, params.boardLabel, params.subject);
    const results: Array<Omit<IQuestion, '_id' | 'createdAt'>> = [];

    for (const item of parsed) {
      const prompt = String(item.prompt || '').trim();
      if (!prompt || params.existingPrompts.has(prompt)) continue;
      if (!Array.isArray(item.options) || item.options.length !== 4) continue;
      const options = item.options.map((o) => String(o || '').trim());
      if (options.some((o) => !o)) continue;
      const idx = Number(item.correctOptionIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx > 3) continue;

      const diff: DifficultyLevel =
        item.difficulty === 'beginner' || item.difficulty === 'advanced'
          ? item.difficulty
          : 'intermediate';

      params.existingPrompts.add(prompt);
      results.push({
        prompt,
        options,
        correctOptionIndex: idx,
        explanation: String(item.explanation || '').trim() || `Standard ${params.boardLabel} Class ${params.classLevel} ${params.subject} solution.`,
        subject: subjectKey,
        topic: `${String(item.topic || params.subject).trim()} (${params.boardLabel})`,
        difficulty: diff,
        mode: 'practice',
        marks: 4,
        negativeMarks: 0,
      });
    }

    return results;
  } catch (err) {
    console.warn('[Academic Gemini] Syllabus question generation skipped:', err);
    return [];
  }
}

export async function getOrPopulateAcademicQuestions(params: {
  classLevel: AcademicClassLevel;
  board: AcademicBoardId;
  subject: string;
  difficulty: string;
  neededCount: number;
  excludeIds?: string[];
}): Promise<{ subjectKey: string; pool: IQuestion[] }> {
  const boardLabel = getBoardDisplayLabel(params.classLevel, params.board);
  const subjectKey = formatAcademicSubjectKey(params.classLevel, boardLabel, params.subject);
  const excludeSet = new Set(params.excludeIds ?? []);

  const populate = async () => {
    const existingAll = await db.questions.find({
      subject: subjectKey,
      mode: 'practice',
    });
    const existingPrompts = new Set(existingAll.map((q) => q.prompt.trim()));

    // 1. Seed curated textbook items for this exact (classLevel, subject)
    const aliases = normalizeSubjectAlias(params.subject);
    const curatedMatches = ACADEMIC_SEED_BANK.filter(
      (q) =>
        q.classLevel === params.classLevel &&
        q.subjects.some((s) => aliases.includes(s))
    );

    const toInsertSeed: Array<Omit<IQuestion, '_id' | 'createdAt'>> = [];
    for (const item of curatedMatches) {
      if (existingPrompts.has(item.prompt.trim())) continue;
      existingPrompts.add(item.prompt.trim());
      toInsertSeed.push({
        prompt: item.prompt,
        options: [...item.options],
        correctOptionIndex: item.correctOptionIndex,
        explanation: item.explanation,
        subject: subjectKey,
        topic: `${item.topic} (${boardLabel})`,
        difficulty: item.difficulty,
        mode: 'practice',
        marks: 4,
        negativeMarks: 0,
      });
    }

    if (toInsertSeed.length > 0) {
      await db.questions.createMany(toInsertSeed);
    }

    // Check unseen count matching requested difficulty
    const afterSeed = await db.questions.find({
      subject: subjectKey,
      difficulty: params.difficulty,
      mode: 'practice',
    });
    const unseenCount = afterSeed.filter((q) => !excludeSet.has(q._id)).length;

    // 2. If user needs more syllabus questions (e.g., 10 Qs, 20 Qs, or Unlimited stream),
    // generate board-specific textbook MCQs with Gemini and persist to PostgreSQL
    if (unseenCount < params.neededCount) {
      const batchTarget = Math.min(12, Math.max(6, params.neededCount - unseenCount + 2));
      const generated = await generateAcademicQuestionsWithGemini({
        classLevel: params.classLevel,
        boardLabel,
        subject: params.subject,
        difficulty: params.difficulty,
        count: batchTarget,
        existingPrompts,
      });
      if (generated.length > 0) {
        await db.questions.createMany(generated);
      }
    }
  };

  // Deduplicate concurrent population per subjectKey
  const activeTask = inFlightPopulate.get(subjectKey);
  if (activeTask) {
    await activeTask;
  } else {
    const promise = populate().finally(() => {
      inFlightPopulate.delete(subjectKey);
    });
    inFlightPopulate.set(subjectKey, promise);
    await promise;
  }

  let pool = await db.questions.find({
    subject: subjectKey,
    difficulty: params.difficulty,
    mode: 'practice',
  });

  // If specific difficulty filter had too few items, broaden within the exact same Class+Board+Subject
  if (pool.length === 0 && params.difficulty !== 'all') {
    pool = await db.questions.find({
      subject: subjectKey,
      mode: 'practice',
    });
  }

  return { subjectKey, pool };
}
