export const DAILY_TASK_LIMIT = 50;

export type DailyTaskSource = 'math' | 'quiz' | 'captcha';

export interface DailyTaskCounters {
  date: string;
  math: number;
  quiz: number;
  captcha: number;
}

const STORAGE_PREFIX = 'microearn_daily_task_limits_v1_';

const PLATFORM_TIMEZONE = 'Asia/Dhaka';
const DHAKA_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function getTodayLocalDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: PLATFORM_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);
    const year = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to device local calendar date if Intl timeZone is unavailable
  }
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMsUntilNextMidnight(now: Date = new Date()): number {
  const dhakaNowMs = now.getTime() + DHAKA_UTC_OFFSET_MS;
  const msIntoDay = ((dhakaNowMs % ONE_DAY_MS) + ONE_DAY_MS) % ONE_DAY_MS;
  return Math.max(1000, ONE_DAY_MS - msIntoDay + 250);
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
