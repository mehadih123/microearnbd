import { Transaction } from '../types';

export const HISTORY_RETENTION_DAYS = 30;
export const HISTORY_RETENTION_MS = HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/**
 * Determines whether a transaction represents raw Coin units rather than BDT Taka (৳).
 * Withdrawals, refunds, commissions, micro-jobs, spin game BDT transactions,
 * and coin-to-BDT conversions ALWAYS return false so they strictly display BDT (৳).
 */
export function isCoinOnlyTransaction(tx: Transaction): boolean {
  if (tx.type === 'coin_reward') {
    return true;
  }

  const bdtTypes: Transaction['type'][] = [
    'withdrawal',
    'withdrawal_refund',
    'resell_commission',
    'micro_job',
    'task_reward',
    'job_posting',
    'spin_game',
    'referral',
    'referral_bonus',
    'coin_convert'
  ];
  if (bdtTypes.includes(tx.type)) {
    return false;
  }

  const title = tx.title || '';
  if (
    title.includes('৳') ||
    title.includes('BDT') ||
    title.includes('টাকা') ||
    title.includes('উইথড্র') ||
    title.includes('ক্যাশআউট') ||
    title.includes('কনভার্ট')
  ) {
    return false;
  }

  if (title.includes('কয়েন')) {
    return true;
  }

  return false;
}

export function isDebitTransaction(tx: Transaction): boolean {
  return (
    tx.amount < 0 ||
    tx.type === 'withdrawal' ||
    tx.type === 'job_posting' ||
    (tx.type === 'spin_game' && (tx.title || '').includes('-৳'))
  );
}

export function formatTransactionAmount(tx: Transaction): string {
  const numAmount = typeof tx.amount === 'number' ? Math.abs(tx.amount) : Number(tx.amount) || 0;
  const isDebit = isDebitTransaction(tx);
  const prefix = isDebit ? '-' : '+';

  if (isCoinOnlyTransaction(tx)) {
    return `${prefix}${Math.round(numAmount).toLocaleString('en-US')} কয়েন`;
  }

  return `${prefix}৳${numAmount.toFixed(2)}`;
}

export interface UserHistorySummary {
  activeTransactions: Transaction[];
  todayIncome: number;
  yesterdayIncome: number;
  last7DaysIncome: number;
  cycle30DaysIncome: number;
  totalWithdrawn30d: number;
  completedTasks30d: number;
  completedOrders30d: number;
  cycleRangeLabelBn: string;
  cycleRangeLabelEn: string;
}

export function computeUserHistorySummary(
  transactions: Transaction[],
  currentUserId?: string | null
): UserHistorySummary {
  const now = new Date();
  const nowMs = now.getTime();
  const startOfTodayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const startOfYesterdayMs = startOfTodayMs - 24 * 60 * 60 * 1000;
  const last7DaysStartMs = startOfTodayMs - 6 * 24 * 60 * 60 * 1000;
  const cycleCutoffMs = nowMs - HISTORY_RETENTION_MS;

  // Strict per-user isolation + active 30-day cycle filtering
  const scoped = (transactions || [])
    .filter(tx => {
      if (!currentUserId || !tx.userId || tx.userId !== currentUserId) {
        return false;
      }
      if (typeof tx.createdAtMs === 'number' && tx.createdAtMs > 0) {
        return tx.createdAtMs >= cycleCutoffMs;
      }
      return true;
    })
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

  let todayIncome = 0;
  let yesterdayIncome = 0;
  let last7DaysIncome = 0;
  let cycle30DaysIncome = 0;
  let totalWithdrawn30d = 0;
  let completedTasks30d = 0;
  let completedOrders30d = 0;

  for (const tx of scoped) {
    const absAmt = Math.abs(Number(tx.amount) || 0);

    if (tx.type === 'withdrawal' && tx.status !== 'rejected') {
      totalWithdrawn30d += absAmt;
    }

    if (tx.type === 'micro_job' || tx.type === 'task_reward') {
      completedTasks30d += 1;
    }

    if (tx.type === 'resell_commission' && tx.status === 'completed') {
      completedOrders30d += 1;
    }

    const isPositiveBdtIncome =
      !isCoinOnlyTransaction(tx) &&
      !isDebitTransaction(tx) &&
      tx.status !== 'rejected' &&
      absAmt > 0;

    if (!isPositiveBdtIncome) continue;

    cycle30DaysIncome += absAmt;

    const ts = typeof tx.createdAtMs === 'number' && tx.createdAtMs > 0 ? tx.createdAtMs : 0;
    if (ts >= startOfTodayMs || (ts === 0 && (tx.date || '').includes('আজ'))) {
      todayIncome += absAmt;
      last7DaysIncome += absAmt;
    } else if (ts >= startOfYesterdayMs && ts < startOfTodayMs) {
      yesterdayIncome += absAmt;
      last7DaysIncome += absAmt;
    } else if (ts >= last7DaysStartMs) {
      last7DaysIncome += absAmt;
    }
  }

  const startDate = new Date(cycleCutoffMs);
  const cycleRangeLabelBn = `${startDate.toLocaleDateString('bn-BD', {
    day: 'numeric',
    month: 'short'
  })} – আজ`;
  const cycleRangeLabelEn = `${startDate.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short'
  })} – Today`;

  return {
    activeTransactions: scoped,
    todayIncome: Number(todayIncome.toFixed(2)),
    yesterdayIncome: Number(yesterdayIncome.toFixed(2)),
    last7DaysIncome: Number(last7DaysIncome.toFixed(2)),
    cycle30DaysIncome: Number(cycle30DaysIncome.toFixed(2)),
    totalWithdrawn30d: Number(totalWithdrawn30d.toFixed(2)),
    completedTasks30d,
    completedOrders30d,
    cycleRangeLabelBn,
    cycleRangeLabelEn
  };
}
