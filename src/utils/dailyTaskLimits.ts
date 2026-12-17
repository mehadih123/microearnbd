export const DAILY_TASK_LIMIT = 50;

export type DailyTaskSource = 'math' | 'quiz' | 'captcha';

export interface DailyTaskCounters {
  date: string;
  math: number;
  quiz: number;
  captcha: number;
}

const STORAGE_PREFIX = 'microearn_daily_task_limits_v1_';

export function getTodayLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMsUntilNextMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    250
  );
  return Math.max(1000, nextMidnight.getTime() - now.getTime());
}

export function clampDailyCount(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(DAILY_TASK_LIMIT, n);
}

export function normalizeDailyCounters(
  rawDate: unknown,
  rawMath: unknown,
  rawQuiz: unknown,
  rawCaptcha: unknown,
  todayKey: string = getTodayLocalDateKey()
): DailyTaskCounters {
  if (typeof rawDate !== 'string' || rawDate !== todayKey) {
    return {
      date: todayKey,
      math: 0,
      quiz: 0,
      captcha: 0
    };
  }
  return {
    date: todayKey,
    math: clampDailyCount(rawMath),
    quiz: clampDailyCount(rawQuiz),
    captcha: clampDailyCount(rawCaptcha)
  };
}

export function readLocalDailyTaskCounters(
  userId?: string | null,
  todayKey: string = getTodayLocalDateKey()
): DailyTaskCounters {
  if (typeof window === 'undefined') {
    return { date: todayKey, math: 0, quiz: 0, captcha: 0 };
  }
  const key = `${STORAGE_PREFIX}${userId || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return { date: todayKey, math: 0, quiz: 0, captcha: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<DailyTaskCounters>;
    return normalizeDailyCounters(
      parsed.date,
      parsed.math,
      parsed.quiz,
      parsed.captcha,
      todayKey
    );
  } catch {
    return { date: todayKey, math: 0, quiz: 0, captcha: 0 };
  }
}

export function writeLocalDailyTaskCounters(
  counters: DailyTaskCounters,
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  const key = `${STORAGE_PREFIX}${userId || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(counters));
  } catch {
    // Ignore localStorage quota/restriction errors
  }
}
