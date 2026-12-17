import React from 'react';
import { Sparkles, ShieldCheck, Facebook, Send } from 'lucide-react';
import { Language } from '../types';
import { playSound } from '../utils/audio';
import { PLATFORM_RULES } from '../config/platformRules';

const TikTokIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.3 6.34 6.34 0 0 0 9.49 21.64a6.34 6.34 0 0 0 6.34-6.34V8.81a8.26 8.26 0 0 0 4.76 1.52V6.88a4.82 4.82 0 0 1-1-.19Z" />
  </svg>
);

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

export const RulesModal: React.FC<RulesModalProps> = ({ isOpen, onClose, language }) => {
  if (!isOpen) return null;
  const isBn = language === 'bn';

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] px-3 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="relative my-auto w-full max-w-[444px] max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px))] flex flex-col bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-emerald-50/90 via-teal-50/60 to-cyan-50/80 dark:from-slate-800/90 dark:via-slate-900 dark:to-slate-800/70 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-md shadow-emerald-600/25 shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-lg sm:text-xl text-slate-900 dark:text-white leading-snug">
                {isBn ? 'MicroEarn BD-তে স্বাগতম!' : 'Welcome to MicroEarn BD!'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 font-medium mt-0.5 leading-snug">
                {isBn ? 'বিশ্বস্ত অনলাইন আয় ও রিসেলিং প্ল্যাটফর্ম' : 'Trusted Earning & Reselling Platform'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { playSound('click'); onClose(); }}
            className="w-11 h-11 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-2xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0"
            aria-label={isBn ? 'বন্ধ করুন' : 'Close Welcome Modal'}
            title={isBn ? 'বন্ধ করুন (×)' : 'Close (×)'}
          >
            &times;
          </button>
        </div>

        {/* Short Friendly Greeting Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4 text-slate-700 dark:text-slate-200">
          <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-50/90 to-teal-50/70 dark:from-emerald-950/35 dark:to-teal-950/25 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
            <p className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-white leading-relaxed">
              {isBn
                ? 'আসসালামু আলাইকুম! MicroEarn BD পরিবারে আপনাকে আন্তরিক স্বাগতম।'
                : 'Hello and warm welcome to MicroEarn BD!'}
            </p>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
              {isBn
                ? 'এখানে আপনি সহজ ম্যাথ, কুইজ, ক্যাপচা, মাইক্রো-জব এবং বিনা ইনভেস্টমেন্টে রিসেলিং করে নিরাপদে ও সহজেই আয় করতে পারবেন।'
                : 'Earn safely through simple Math, Quiz, Captcha tasks, Micro-Jobs, and zero-investment reselling.'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {isBn
                ? 'প্ল্যাটফর্মের নিয়মাবলী, কাজের গাইডলাইন ও প্রতিদিনের আপডেট পেতে নিচের আমাদের অফিসিয়াল চ্যানেলগুলোতে যুক্ত থাকুন।'
                : 'Join our official channels below for platform rules, helpful guides, and daily updates.'}
            </p>
          </div>
        </div>

        {/* Bottom Official Social Channels & Continue Button */}
        <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/90 space-y-3 shrink-0">
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">
              {isBn ? 'অফিসিয়াল কমিউনিটি ও আপডেট লিংক' : 'Official Community & Updates'}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <a
                href={PLATFORM_RULES.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => playSound('click')}
                className="min-h-[46px] px-2.5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98]"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>Telegram</span>
              </a>

              <a
                href={PLATFORM_RULES.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => playSound('click')}
                className="min-h-[46px] px-2.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98]"
              >
                <Facebook className="w-4 h-4 shrink-0" />
                <span>Facebook</span>
              </a>

              <a
                href={PLATFORM_RULES.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => playSound('click')}
                className="min-h-[46px] px-2.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98]"
              >
                <TikTokIcon className="w-4 h-4 shrink-0" />
                <span>TikTok</span>
              </a>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { playSound('click'); onClose(); }}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm sm:text-base shadow-lg shadow-emerald-600/20 cursor-pointer transition-all active:scale-[0.99]"
          >
            {isBn ? 'শুরু করুন' : 'Get Started'}
          </button>
        </div>

      </div>
    </div>
  );
};
