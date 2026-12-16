import React from 'react';
import {
  Home,
  ShoppingBag,
  Wallet,
  User
} from 'lucide-react';
import { AppTab, Language, UserAccount } from '../types';
import { playSound } from '../utils/audio';

interface BottomNavBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenWallet: () => void;
  onOpenProfile: () => void;
  language: Language;
  currentUser?: UserAccount | null;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenWallet,
  onOpenProfile,
  language,
  currentUser = null
}) => {
  const isBn = language === 'bn';

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 mx-auto z-50 w-full max-w-[460px] overflow-hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-x-0 sm:border-x border-slate-200/90 dark:border-slate-800 shadow-[0_-4px_25px_rgba(0,0,0,0.08)] px-2.5 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.65rem)] transition-colors duration-300"
      aria-label="Mobile Bottom Navigation"
    >
      <div className="grid grid-cols-4 items-center w-full gap-1.5 min-w-0">

        {/* 1. Home Tab */}
        <button
          type="button"
          onClick={() => {
            playSound('click');
            onSelectTab('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`min-w-0 min-h-[58px] flex flex-col items-center justify-center py-2 px-1.5 rounded-2xl transition-all cursor-pointer active:scale-[0.97] ${
            activeTab === 'home'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold bg-emerald-50/90 dark:bg-emerald-950/40'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
          }`}
        >
          <Home className="w-6 h-6 shrink-0" />
          <span className="text-[11px] min-[390px]:text-xs font-extrabold mt-1 whitespace-nowrap truncate max-w-full tracking-tight">
            {isBn ? 'হোম' : 'Home'}
          </span>
        </button>

        {/* 2. Reselling Tab */}
        <button
          type="button"
          onClick={() => {
            playSound('click');
            onSelectTab('resell');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`min-w-0 min-h-[58px] flex flex-col items-center justify-center py-2 px-1.5 rounded-2xl transition-all cursor-pointer active:scale-[0.97] ${
            activeTab === 'resell'
              ? 'text-teal-600 dark:text-teal-400 font-extrabold bg-teal-50/90 dark:bg-teal-950/40'
              : 'text-teal-700 dark:text-teal-400 hover:bg-teal-50/70 dark:hover:bg-teal-950/30'
          }`}
        >
          <ShoppingBag className="w-6 h-6 shrink-0" />
          <span className="text-[11px] min-[390px]:text-xs font-extrabold mt-1 whitespace-nowrap truncate max-w-full tracking-tight">
            {isBn ? 'রিসেলিং' : 'Reselling'}
          </span>
        </button>

        {/* 3. Wallet & Cashout Tab */}
        <button
          type="button"
          onClick={() => {
            playSound('click');
            if (!currentUser) onOpenProfile();
            else onOpenWallet();
          }}
          className="min-w-0 min-h-[58px] flex flex-col items-center justify-center py-2 px-1.5 rounded-2xl text-pink-600 dark:text-pink-400 font-bold hover:bg-pink-50/70 dark:hover:bg-pink-950/30 transition-all cursor-pointer active:scale-[0.97]"
        >
          <Wallet className="w-6 h-6 shrink-0" />
          <span className="text-[11px] min-[390px]:text-xs font-extrabold mt-1 whitespace-nowrap truncate max-w-full tracking-tight">
            {isBn ? 'ওয়ালেট' : 'Wallet'}
          </span>
        </button>

        {/* 4. Profile Tab */}
        <button
          type="button"
          onClick={() => {
            playSound('click');
            onOpenProfile();
          }}
          className="min-w-0 min-h-[58px] flex flex-col items-center justify-center py-2 px-1.5 rounded-2xl text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-all cursor-pointer active:scale-[0.97]"
        >
          <User className="w-6 h-6 shrink-0" />
          <span className="text-[11px] min-[390px]:text-xs font-extrabold mt-1 whitespace-nowrap truncate max-w-full tracking-tight">
            {isBn ? 'প্রোফাইল' : 'Profile'}
          </span>
        </button>

      </div>
    </nav>
  );
};
