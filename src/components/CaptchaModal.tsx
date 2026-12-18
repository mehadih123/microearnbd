import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheck, Coins, CheckCircle2, AlertCircle, RefreshCw, Loader2 } from 'lucide-react';
import { Language } from '../types';
import { generateCaptchaChallenge, GeneratedCaptchaChallenge } from '../utils/taskGenerators';
import { playSound } from '../utils/audio';

interface CaptchaModalProps {
  isOpen: boolean;
  onClose: () => void;
  coins: number;
  balance: number;
  onWinCaptchaCoins: (coinsWon: number) => Promise<boolean | void> | boolean | void;
  onRecordAttempt?: (isCorrect: boolean, coinsWon: number, attemptId?: string) => Promise<boolean | void> | boolean | void;
  onConvertCoins: () => Promise<void> | void;
  onShowToast: (msg: string) => void;
  onTaskSubmitted?: () => void;
  language?: Language;
  dailyUsedCount?: number;
  dailyLimit?: number;
}

export const CaptchaModal: React.FC<CaptchaModalProps> = ({
  isOpen,
  onClose,
  coins,
  balance,
  onWinCaptchaCoins,
  onRecordAttempt,
  onConvertCoins,
  onShowToast,
  onTaskSubmitted,
  language = 'bn',
  dailyUsedCount = 0,
  dailyLimit = 50
}) => {
  const isBn = language === 'bn';
  const [challenge, setChallenge] = useState<GeneratedCaptchaChallenge>(() => generateCaptchaChallenge());
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [solvedCount, setSolvedCount] = useState(0);
  const [isProcessingReward, setIsProcessingReward] = useState(false);
  const isMountedRef = useRef(true);
  const submissionLockRef = useRef(false);
  const createAttemptId = (cid: number) =>
    `cap-${cid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const currentAttemptIdRef = useRef<string>(createAttemptId(challenge.id));

  const safeUsed = Math.max(0, Math.min(dailyLimit, Math.floor(dailyUsedCount)));
  const remainingToday = Math.max(0, dailyLimit - safeUsed);
  const isLimitReached = remainingToday <= 0;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  if (!isOpen) return null;

  const canConvert = coins >= 1000;
  const progressPct = Math.min(100, Math.round((coins / 1000) * 100));

  const limitReachedMessage = isBn
    ? `আজকের ${dailyLimit}টি ক্যাপচা সলভিং সম্পন্ন হয়ে গেছে! রাত ১২:০০ টায় আবার শুরু হবে।`
    : `Today's limit of ${dailyLimit} Captchas reached! Resets at 12:00 AM midnight.`;

  const handleOptionClick = async (idx: number) => {
    if (isProcessingReward || submissionLockRef.current) return;

    if (isLimitReached) {
      playSound('error');
      setFeedback({ type: 'error', text: limitReachedMessage });
      onShowToast(limitReachedMessage);
      return;
    }

    const isCorrect = idx === challenge.correctIndex;
    submissionLockRef.current = true;
    setIsProcessingReward(true);

    try {
      const attemptId = currentAttemptIdRef.current;
      const allowed = onRecordAttempt
        ? await onRecordAttempt(isCorrect, isCorrect ? 20 : 0, attemptId)
        : isCorrect
          ? await onWinCaptchaCoins(20)
          : true;

      if (!isMountedRef.current) return;
      if (allowed === false) {
        playSound('error');
        setFeedback({ type: 'error', text: limitReachedMessage });
        return;
      }

      if (isCorrect) {
        playSound('coin');
        setSolvedCount(prev => prev + 1);
        setFeedback({
          type: 'success',
          text: isBn
            ? 'সঠিক ক্যাপচা! +২০ কয়েন আপনার কয়েন ওয়ালেটে যোগ হয়েছে!'
            : 'Correct Captcha! +20 Coins added to your Coin Wallet!'
        });
        onShowToast(isBn ? '+২০ কয়েন যোগ হয়েছে!' : '+20 Coins earned!');
      } else {
        // WRONG ANSWER PENALTY: Count attempt toward daily limit, skip to a brand new captcha without coins
        playSound('error');
        setFeedback({
          type: 'error',
          text: isBn
            ? 'ভুল ক্যাপচা! একই ক্যাপচা পুনরায় করার সুযোগ নেই — নতুন ক্যাপচা দেওয়া হয়েছে।'
            : 'Wrong selection! Penalty: skipped immediately to a brand new captcha.'
        });
      }
      const nextChallenge = generateCaptchaChallenge();
      currentAttemptIdRef.current = createAttemptId(nextChallenge.id);
      setChallenge(nextChallenge);
      onTaskSubmitted?.();
    } finally {
      submissionLockRef.current = false;
      if (isMountedRef.current) {
        setIsProcessingReward(false);
      }
    }
  };

  const handleRefreshCaptcha = () => {
    if (isProcessingReward || submissionLockRef.current || isLimitReached) return;
    playSound('click');
    const nextChallenge = generateCaptchaChallenge();
    currentAttemptIdRef.current = createAttemptId(nextChallenge.id);
    setChallenge(nextChallenge);
    setFeedback(null);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] px-3 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="relative my-auto w-full max-w-[436px] max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] flex flex-col bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        
        {/* Header with Prominent Top-Right Close (×) Button */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-slate-900 dark:text-white truncate">
                  {isBn ? 'ক্যাপচা সলভিং (Captcha)' : 'Captcha Solving'}
                </h3>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 shrink-0">
                  +২০ কয়েন
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessingReward}
            onClick={() => {
              playSound('click');
              onClose();
            }}
            className="w-10 h-10 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-2xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0 disabled:opacity-40"
            aria-label="Close Captcha Modal"
            title={isBn ? 'বন্ধ করুন (×)' : 'Close (×)'}
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 flex-1 min-h-0 overflow-y-auto">
          
          {/* Unified Coin Wallet & Instant 1,000 Coin Conversion */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-emerald-500/10 border border-amber-300/70 dark:border-amber-700/60 space-y-3">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Coins className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isBn ? 'কয়েন ওয়ালেট' : 'Coin Wallet'}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                      ১,০০০ কয়েন = ৳১.০০
                    </span>
                  </div>
                  <div className="text-lg font-black text-amber-600 dark:text-amber-400">
                    {coins.toLocaleString('bn-BD')} {isBn ? 'কয়েন' : 'Coins'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!canConvert || isProcessingReward}
                onClick={() => {
                  playSound('click');
                  void onConvertCoins();
                }}
                className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm ${
                  canConvert && !isProcessingReward
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 text-white cursor-pointer'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isBn ? 'কনভার্ট করুন (৳১.০০)' : 'Convert Coins (৳1.00)'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                <span>
                  {isBn ? 'মূল ওয়ালেট ব্যালেন্স:' : 'Main Wallet:'}{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    ৳{balance.toFixed(2)} BDT
                  </strong>
                </span>
                <span>{Math.min(coins, 1000)} / 1000</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Daily Task Limit Bar */}
          <div
            className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-xs font-bold ${
              isLimitReached
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : 'bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/70 text-indigo-800 dark:text-indigo-300'
            }`}
          >
            <span>
              {isBn
                ? `আজকের লিমিট: ${safeUsed} / ${dailyLimit} টি`
                : `Daily Limit: ${safeUsed} / ${dailyLimit}`}
            </span>
            <span className="text-[11px] opacity-90">
              {isLimitReached
                ? isBn
                  ? 'রাত ১২:০০ টায় রিসেট'
                  : 'Resets at 12:00 AM'
                : isBn
                  ? `বাকি ${remainingToday}টি • ১২:০০ AM রিসেট`
                  : `${remainingToday} left • 12 AM reset`}
            </span>
          </div>

          {/* Captcha Visual Plate & Button Options */}
          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                {isBn ? 'সহজ ক্যাপচা' : 'Easy Captcha'}
              </span>
              <div className="flex items-center gap-3">
                <span>{isBn ? `সমাধান: ${solvedCount}টি` : `Solved: ${solvedCount}`}</span>
                <button
                  type="button"
                  disabled={isProcessingReward || isLimitReached}
                  onClick={handleRefreshCaptcha}
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  title={isBn ? 'নতুন ক্যাপচা' : 'New Captcha'}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isLimitReached ? (
              <div className="py-6 px-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-center space-y-2">
                <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                <p className="text-sm font-black text-rose-700 dark:text-rose-300">
                  {limitReachedMessage}
                </p>
              </div>
            ) : (
              <>
                {/* Clean High-Contrast SVG Captcha Plate */}
                <div className="relative rounded-2xl bg-slate-900 border-2 border-indigo-500/40 p-4 overflow-hidden select-none shadow-inner">
                  <svg viewBox="0 0 280 76" className="w-full h-20">
                    <defs>
                      <pattern id="captchaGrid" width="16" height="16" patternUnits="userSpaceOnUse">
                        <path d="M 16 0 L 0 0 0 16" fill="none" stroke="rgba(148,163,184,0.1)" strokeWidth="1" />
                      </pattern>
                    </defs>
                    <rect width="280" height="76" fill="url(#captchaGrid)" />
                    <path d="M 16 40 Q 140 24, 264 40" fill="none" stroke="rgba(99,102,241,0.18)" strokeWidth="1.5" />
                    {challenge.glyphs.map((g, idx) => {
                      const total = Math.max(1, challenge.glyphs.length);
                      const spacing = total <= 4 ? 54 : 46;
                      const startX = 140 - ((total - 1) * spacing) / 2;
                      const x = startX + idx * spacing;
                      const y = 48 + g.dy;
                      return (
                        <text
                          key={idx}
                          x={x}
                          y={y}
                          fill={g.color}
                          fontSize="36"
                          fontWeight="900"
                          fontFamily="monospace"
                          textAnchor="middle"
                          transform={`rotate(${g.rotate} ${x} ${y})`}
                        >
                          {g.char}
                        </text>
                      );
                    })}
                  </svg>
                </div>

                <p className="text-xs font-bold text-center text-slate-600 dark:text-slate-300">
                  {isBn
                    ? 'উপরের ছবির সঠিক কোডটি নিচের বাটন থেকে নির্বাচন করুন:'
                    : 'Select the matching code button below:'}
                </p>

                {/* 4 Clean Button Options */}
                <div className="grid grid-cols-2 gap-3">
                  {challenge.options.map((opt, idx) => (
                    <button
                      key={`${challenge.id}-${idx}`}
                      type="button"
                      disabled={isProcessingReward || isLimitReached}
                      onClick={() => { void handleOptionClick(idx); }}
                      className="py-3.5 px-4 rounded-xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-900 dark:text-white font-mono font-black text-base tracking-widest transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {opt}
                    </button>
                  ))}
                </div>

                {feedback && (
                  <div
                    className={`p-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 text-center ${
                      feedback.type === 'success'
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                        : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                    }`}
                  >
                    {isProcessingReward ? (
                      <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                    ) : feedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}
              </>
            )}
          </div>

          <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
            {isBn
              ? 'শুধুমাত্র সঠিক উত্তরের জন্যই কয়েন প্রদান করা হয়'
              : 'Coins are awarded for accurate selections'}
          </p>

        </div>
      </div>
    </div>
  );
};
