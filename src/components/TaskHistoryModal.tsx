import React, { useState } from 'react';
import {
  History,
  CheckCircle2,
  Clock,
  Coins,
  DollarSign,
  Calculator,
  HelpCircle,
  ShieldCheck,
  Briefcase,
  Gift,
  Sparkles,
  ArrowUpRight,
  CalendarDays,
  Lock,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { Transaction, UserAccount, Language } from '../types';
import { playSound } from '../utils/audio';
import {
  computeUserHistorySummary,
  formatTransactionAmount,
  isDebitTransaction
} from '../utils/transactionHistory';

interface TaskHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions?: Transaction[];
  currentUser?: UserAccount | null;
  language?: Language;
}

export const TaskHistoryModal: React.FC<TaskHistoryModalProps> = ({
  isOpen,
  onClose,
  transactions = [],
  currentUser,
  language = 'bn'
}) => {
  const isBn = language === 'bn';
  const [filter, setFilter] = useState<'all' | 'tasks' | 'withdrawals' | 'commissions'>('all');

  if (!isOpen) return null;

  const summary = computeUserHistorySummary(transactions, currentUser?.id);
  const userOnlyTransactions = summary.activeTransactions;

  // Filter transactions within the active 30-day cycle
  const filtered = userOnlyTransactions.filter(tx => {
    if (filter === 'tasks') {
      return (
        tx.type === 'coin_reward' ||
        tx.type === 'coin_convert' ||
        tx.type === 'task_reward' ||
        tx.type === 'micro_job' ||
        tx.type === 'math_reward' ||
        tx.type === 'quiz_reward' ||
        tx.type === 'captcha_reward' ||
        tx.type === 'spin_game' ||
        tx.type === 'gift_code' ||
        tx.type === 'gift' ||
        tx.title.includes('ম্যাথ') ||
        tx.title.includes('কুইজ') ||
        tx.title.includes('ক্যাপচা') ||
        tx.title.includes('টাস্ক')
      );
    }
    if (filter === 'withdrawals') {
      return (
        tx.type === 'withdrawal' ||
        tx.type === 'withdrawal_refund' ||
        tx.title.includes('ক্যাশআউট') ||
        tx.title.includes('উইথড্র')
      );
    }
    if (filter === 'commissions') {
      return (
        tx.type === 'referral' ||
        tx.type === 'referral_bonus' ||
        tx.type === 'resell_commission' ||
        tx.title.includes('কমিশন') ||
        tx.title.includes('রেফারেল')
      );
    }
    return true;
  });

  const getTxIcon = (tx: Transaction) => {
    if (tx.title.includes('ম্যাথ')) return <Calculator className="w-4 h-4 text-teal-500" />;
    if (tx.title.includes('কুইজ')) return <HelpCircle className="w-4 h-4 text-amber-500" />;
    if (tx.title.includes('ক্যাপচা')) return <ShieldCheck className="w-4 h-4 text-indigo-500" />;
    if (tx.title.includes('স্পিন')) return <Sparkles className="w-4 h-4 text-purple-500" />;
    if (tx.title.includes('গিফট') || tx.title.includes('কোড')) return <Gift className="w-4 h-4 text-pink-500" />;
    if (tx.type === 'withdrawal' || tx.type === 'withdrawal_refund' || tx.title.includes('ক্যাশআউট') || tx.title.includes('উইথড্র')) {
      return <ArrowUpRight className="w-4 h-4 text-rose-500" />;
    }
    if (tx.type === 'resell_commission' || tx.title.includes('কমিশন')) return <DollarSign className="w-4 h-4 text-emerald-500" />;
    if (tx.type === 'task_reward' || tx.type === 'micro_job' || tx.title.includes('মাইক্রো')) {
      return <Briefcase className="w-4 h-4 text-cyan-500" />;
    }
    return <Coins className="w-4 h-4 text-amber-500" />;
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] px-3 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="relative my-auto w-full max-w-[436px] max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] flex flex-col bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">

        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-lg shadow-emerald-600/20 shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  {isBn ? 'টাস্ক ও উপার্জনের হিসেব বিবরণী' : 'Personal Income & History'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  {userOnlyTransactions.length} {isBn ? 'টি রেকর্ড' : 'records'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {isBn
                    ? `শুধুমাত্র আপনার ব্যক্তিগত ৩০ দিনের হিসেব (${summary.cycleRangeLabelBn})`
                    : `Private 30-day ledger (${summary.cycleRangeLabelEn})`}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { playSound('click'); onClose(); }}
            className="w-10 h-10 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-2xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0"
            title="বন্ধ করুন (×)"
          >
            &times;
          </button>
        </div>

        {/* Scrollable Body (Summary + Cycle Notice + Filtered Activity List) */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Structured Income Breakdown Cards */}
          <div className="p-4 space-y-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-emerald-200/80 dark:border-emerald-800/50 shadow-sm">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isBn ? 'আজকের ইনকাম' : "Today's Income"}</span>
                </div>
                <div className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-1">
                  ৳{summary.todayIncome.toFixed(2)}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 shadow-sm">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5 text-teal-500" />
                  <span>{isBn ? 'গতকালের ইনকাম' : "Yesterday's Income"}</span>
                </div>
                <div className="text-base font-black text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                  ৳{summary.yesterdayIncome.toFixed(2)}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 shadow-sm">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-cyan-500" />
                  <span>{isBn ? 'গত ৭ দিনের ইনকাম' : 'Last 7 Days'}</span>
                </div>
                <div className="text-base font-black text-cyan-700 dark:text-cyan-400 font-mono tabular-nums mt-1">
                  ৳{summary.last7DaysIncome.toFixed(2)}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-indigo-200/80 dark:border-indigo-800/50 shadow-sm">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <History className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isBn ? 'চলমান ৩০ দিনের ইনকাম' : 'Current 30-Day Cycle'}</span>
                </div>
                <div className="text-base font-black text-indigo-700 dark:text-indigo-400 font-mono tabular-nums mt-1">
                  ৳{summary.cycle30DaysIncome.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Wallet Permanence + 30-Day Auto-Cleanup Notice */}
            <div className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2.5">
              <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed text-emerald-900 dark:text-emerald-200">
                <div className="font-extrabold">
                  {isBn
                    ? `বর্তমান সুরক্ষিত ওয়ালেট ব্যালেন্স: ৳${(currentUser?.balance || 0).toFixed(2)}`
                    : `Permanent Wallet Balance: ৳${(currentUser?.balance || 0).toFixed(2)}`}
                </div>
                <p className="text-emerald-800/90 dark:text-emerald-300/90 mt-0.5">
                  {isBn
                    ? 'অটো-ক্লিনআপ নীতি: ৩০ দিনের পুরনো লেনদেন ও কাজের হিস্ট্রি লগ প্রতি ৩০ দিনে স্বয়ংক্রিয়ভাবে মুছে রিসেট হয়, তবে আপনার মূল ওয়ালেট ব্যালেন্স ও টাকা স্থায়ীভাবে সুরক্ষিত থাকে।'
                    : 'Auto-cleanup policy: Activity logs older than 30 days are automatically purged every 30 days, while your wallet balance and money stay permanently safe.'}
                </p>
              </div>
            </div>
          </div>

          {/* Filter Navigation */}
          <div className="px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-10">
            <button
              type="button"
              onClick={() => { playSound('click'); setFilter('all'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filter === 'all'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isBn ? 'সব হিস্ট্রি' : 'All'} ({userOnlyTransactions.length})
            </button>

            <button
              type="button"
              onClick={() => { playSound('click'); setFilter('tasks'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filter === 'tasks'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isBn ? 'টাস্ক ও কুইজ' : 'Tasks & Quizzes'}
            </button>

            <button
              type="button"
              onClick={() => { playSound('click'); setFilter('withdrawals'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filter === 'withdrawals'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isBn ? 'উইথড্রয়াল' : 'Withdrawals'}
            </button>

            <button
              type="button"
              onClick={() => { playSound('click'); setFilter('commissions'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filter === 'commissions'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isBn ? 'কমিশন' : 'Commissions'}
            </button>
          </div>

          {/* Itemized Activity List */}
          <div className="p-4 space-y-2.5">
            {filtered.length === 0 ? (
              <div className="text-center py-10 space-y-2 text-slate-400">
                <History className="w-10 h-10 mx-auto opacity-40 text-slate-500" />
                <div className="font-bold text-sm text-slate-700 dark:text-slate-300">
                  {isBn ? 'চলমান ৩০ দিনে কোনো লেনদেন রেকর্ড পাওয়া যায়নি' : 'No activity records in current 30-day cycle'}
                </div>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {isBn
                    ? 'ম্যাথ, কুইজ, মাইক্রো-টাস্ক বা উইথড্রয়াল করলেই শুধুমাত্র আপনার ব্যক্তিগত হিসাব এখানে যুক্ত হবে।'
                    : 'Your personal task earnings and withdrawals will appear here.'}
                </p>
              </div>
            ) : (
              filtered.map((tx) => {
                const isDebit = isDebitTransaction(tx);
                const formattedAmount = formatTransactionAmount(tx);
                return (
                  <div
                    key={tx.id}
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-3 hover:border-emerald-500/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 shadow-sm">
                        {getTxIcon(tx)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {tx.title}
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{tx.date}</span>
                          <span>•</span>
                          <span className="font-mono">{tx.id}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-extrabold font-mono tabular-nums ${
                          isDebit
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {formattedAmount}
                      </div>
                      <span
                        className={`inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full mt-0.5 ${
                          tx.status === 'completed'
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : tx.status === 'pending' || tx.status === 'processing'
                            ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {tx.status === 'completed' && <CheckCircle2 className="w-2.5 h-2.5" />}
                        {tx.status === 'completed'
                          ? 'সফল'
                          : tx.status === 'pending' || tx.status === 'processing'
                          ? 'পেন্ডিং'
                          : 'বাতিল'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer info */}
        <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>
            {isBn ? 'স্থায়ী ওয়ালেট ব্যালেন্স:' : 'Wallet Balance:'}{' '}
            <strong className="text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
              ৳{(currentUser?.balance || 0).toFixed(2)}
            </strong>
          </span>
          <span>
            {isBn ? 'কয়েন:' : 'Coins:'}{' '}
            <strong className="text-amber-500 font-mono tabular-nums">{currentUser?.coins || 0}</strong>
          </span>
        </div>

      </div>
    </div>
  );
};
