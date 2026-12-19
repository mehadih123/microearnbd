import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where
} from 'firebase/firestore';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { ProductsSection } from './components/ProductsSection';
import { OrderModal } from './components/OrderModal';
import { MicroJobsSection } from './components/MicroJobsSection';
import { MathTaskModal } from './components/MathTaskModal';
import { QuizJobModal } from './components/QuizJobModal';
import { CaptchaModal } from './components/CaptchaModal';
import { DashboardAnalytics } from './components/DashboardAnalytics';
import { WalletModal } from './components/WalletModal';
import { UserProfileModal } from './components/UserProfileModal';
import { OfficialChannelModal } from './components/OfficialChannelModal';
import { SideDrawer } from './components/SideDrawer';
import { CreateJobModal } from './components/CreateJobModal';
import { SecretAdminModal } from './components/SecretAdminModal';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { RulesModal } from './components/RulesModal';
import { SupportFeedbackSection } from './components/SupportFeedbackSection';
import { Footer } from './components/Footer';
import { NotificationToast } from './components/NotificationToast';
import { AuthModal } from './components/AuthModal';
import { BottomNavBar } from './components/BottomNavBar';
import { SpinWinModal } from './components/SpinWinModal';
import { PolicyTrustModal, PolicyPageType } from './components/PolicyTrustModal';
import { SupportChatbotWidget } from './components/SupportChatbotWidget';
import {
  AdsterraBanner,
  AdsterraGlobalScripts,
  TaskSubmissionAdModal,
  resolveTaskSubmissionAdUnit
} from './components/AdsterraBanner';

import {
  auth,
  authPersistenceReady,
  db,
  BOOTSTRAPPED_ADMIN_EMAIL,
  isAuthorizedAdminUser,
  isOfflineOrUnavailableError,
  OperationType,
  handleFirestoreError,
  ensureFirestoreUserProfile,
  createFirestoreProduct,
  updateFirestoreProduct,
  deleteFirestoreProduct,
  incrementFirestoreUserCoins,
  convertFirestoreUserCoins,
  subscribeUserFavorites,
  toggleUserFavorite,
  purchaseSpinPackAtomic,
  commitSpinTicketAtomic,
  settlePendingSpinAtomic,
  adminToggleFirestoreUserBlock,
  createFirestoreOrderAtomic,
  adminShipOrderAtomic,
  adminApproveEscrowOrderAtomic,
  adminCancelOrderAtomic,
  submitAtomicWithdrawal,
  adminResolveWithdrawalAtomic,
  createFirestoreMicroJob,
  adminUpdateFirestoreJobStatus,
  adminDeleteFirestoreJob,
  adminDeleteAllFirestoreJobs,
  createFirestoreTaskProof,
  adminApproveTaskProofAtomic,
  adminRejectTaskProofAtomic,
  adminArchiveFirestoreProof,
  createFirestoreFeedback,
  adminReplyFirestoreFeedback,
  createFirestoreSupportMessage,
  adminUpdateSupportMessageStatus,
  adminArchiveSupportMessage,
  adminDeleteSupportMessage,
  createFirestoreUserJobWithTx,
  cleanupExpiredUserTransactions,
  getAdminPinFromFirestore,
  saveAdminPinToFirestore,
  deleteCurrentUserAccount,
  DEFAULT_ADS_CONFIG,
  subscribeAdsConfig,
  saveAdsConfigToFirestore,
  formatFirebaseAuthErrorMessage,
  syncLegacyUniqueRegistriesForAdmin
} from './firebase';

import {
  INITIAL_MICRO_JOBS,
  INITIAL_NOTIFICATIONS
} from './data/mockData';
import {
  Product,
  Order,
  MicroJob,
  Transaction,
  NotificationItem,
  UserAccount,
  Language,
  TaskProofSubmission,
  WithdrawalRequest,
  FeedbackItem,
  SupportMessageItem,
  AppTab,
  QuizQuestion,
  AdsConfig
} from './types';
import { toggleMute, playSound } from './utils/audio';
import { fetchQuizQuestions } from './utils/quizApi';
import {
  captureAndSanitizeReferralParamFromUrl,
  getPendingReferralCode
} from './utils/referralSecurity';
import {
  DAILY_TASK_LIMIT,
  DailyTaskCounters,
  DailyTaskSource,
  getTodayLocalDateKey,
  getMsUntilNextMidnight,
  normalizeDailyCounters,
  readLocalDailyTaskCounters,
  writeLocalDailyTaskCounters
} from './utils/dailyTaskLimits';

const EXIT_LOGOUT_FLAG_KEY = 'microearn_exited_session';

export default function App() {
  // UI Theme preference
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  // Language state (Bangla & English)
  const [language, setLanguage] = useState<Language>('bn');

  // Sound state
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Active Tab state
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  // Firebase Auth & Real-Time Firestore State (NO localStorage account/product dependence!)
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [jobs, setJobs] = useState<MicroJob[]>(INITIAL_MICRO_JOBS);
  const [orders, setOrders] = useState<Order[]>([]);
  const [proofs, setProofs] = useState<TaskProofSubmission[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessageItem[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [adminPin, setAdminPin] = useState<string>('2026');
  const [adsConfig, setAdsConfig] = useState<AdsConfig>(DEFAULT_ADS_CONFIG);

  // Live synced balances (guest session coins carry over on login/signup)
  const [balance, setBalance] = useState<number>(0);
  const [pendingEscrowBalance, setPendingEscrowBalance] = useState<number>(0);
  const [coins, setCoins] = useState<number>(0);
  const [guestCoins, setGuestCoins] = useState<number>(0);

  // Modals & Drawers States
  const [sideDrawerOpen, setSideDrawerOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');
  const [activeReferralCode, setActiveReferralCode] = useState<string>(() => getPendingReferralCode());
  const [mathModalOpen, setMathModalOpen] = useState(false);
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [captchaModalOpen, setCaptchaModalOpen] = useState(false);
  const [spinModalOpen, setSpinModalOpen] = useState(false);
  const [createJobModalOpen, setCreateJobModalOpen] = useState(false);
  const [secretAdminModalOpen, setSecretAdminModalOpen] = useState(false);
  const [adminDashboardModalOpen, setAdminDashboardModalOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [policyModalPage, setPolicyModalPage] = useState<PolicyPageType | null>(null);
  const [selectedProductForOrder, setSelectedProductForOrder] = useState<Product | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [officialChannelOpen, setOfficialChannelOpen] = useState(false);
  const [supportChatOpen, setSupportChatOpen] = useState(false);
  const [taskAdModalOpen, setTaskAdModalOpen] = useState(false);
  const [taskAdModalTotalCount, setTaskAdModalTotalCount] = useState<number>(1);
  const [taskAdModalSource, setTaskAdModalSource] = useState<'task' | 'quiz'>('task');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const TASK_SUBMISSION_COUNT_KEY = 'microearn_task_submission_count';
  const [taskSubmissionCount, setTaskSubmissionCount] = useState<number>(() => {
    try {
      const saved = sessionStorage.getItem('microearn_task_submission_count');
      const parsed = saved ? parseInt(saved, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const taskSubmissionCountRef = useRef<number>(taskSubmissionCount);

  const QUIZ_SUBMISSION_COUNT_KEY = 'microearn_quiz_submission_count';
  const [quizSubmissionCount, setQuizSubmissionCount] = useState<number>(() => {
    try {
      const saved = sessionStorage.getItem('microearn_quiz_submission_count');
      const parsed = saved ? parseInt(saved, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const quizSubmissionCountRef = useRef<number>(quizSubmissionCount);

  // Admin Session Token
  const [adminDeviceToken, setAdminDeviceToken] = useState<string | null>(null);
  const isAuthorizedAdminEmail = Boolean(
    currentUser &&
      isAuthorizedAdminUser(auth.currentUser) &&
      (currentUser.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  // Blocked User Notice State
  const [blockedNoticeUser, setBlockedNoticeUser] = useState<{
    name: string;
    phone: string;
    reason?: string;
  } | null>(null);

  // Dynamic External Quiz API State
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizLoading, setQuizLoading] = useState<boolean>(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const quizFetchInFlightRef = useRef<boolean>(false);
  const isConvertingCoinsRef = useRef<boolean>(false);
  const guestCoinsRef = useRef<number>(guestCoins);
  const languageRef = useRef<Language>(language);
  const authModalOpenRef = useRef<boolean>(authModalOpen);
  const lastAuthToastUidRef = useRef<string | null>(null);
  const openedWithReferralRef = useRef<boolean>(false);
  const referralArrivalActiveRef = useRef<boolean>(false);
  const initialReferralCheckedRef = useRef<boolean>(false);

  const hasOpenedEntryPopupRef = useRef<boolean>(false);
  const adsConfigRef = useRef<AdsConfig>(adsConfig);
  adsConfigRef.current = adsConfig;

  // Distinguish normal page refresh (F5/Reload -> keep logged in) from genuine leave/back-forward exit
  const shouldLogoutOnBootRef = useRef<boolean | null>(null);
  if (shouldLogoutOnBootRef.current === null && typeof window !== 'undefined') {
    let shouldLogout = false;
    try {
      const rawExitedAt = sessionStorage.getItem(EXIT_LOGOUT_FLAG_KEY);
      sessionStorage.removeItem(EXIT_LOGOUT_FLAG_KEY);
      if (rawExitedAt) {
        const navEntry = performance.getEntriesByType('navigation')[0] as
          | PerformanceNavigationTiming
          | undefined;
        const legacyNavType = (
          performance as Performance & { navigation?: { type?: number } }
        ).navigation?.type;
        const navType =
          navEntry?.type ??
          (legacyNavType === 1
            ? 'reload'
            : legacyNavType === 2
              ? 'back_forward'
              : 'navigate');

        if (navType === 'reload') {
          shouldLogout = false;
        } else if (navType === 'back_forward') {
          shouldLogout = true;
        } else {
          const leftAtMs = Number(rawExitedAt);
          const elapsedSinceExit =
            Number.isFinite(leftAtMs) && leftAtMs > 0 ? Date.now() - leftAtMs : Infinity;
          let externalReferrer = false;
          try {
            if (document.referrer) {
              externalReferrer = new URL(document.referrer).origin !== window.location.origin;
            }
          } catch {
            externalReferrer = false;
          }
          shouldLogout = externalReferrer || elapsedSinceExit >= 8000;
        }
      }
    } catch {
      shouldLogout = false;
    }
    shouldLogoutOnBootRef.current = shouldLogout;
  }

  // Daily 50-task limit counters (Math, Quiz, Captcha) with midnight 12:00 AM auto-reset
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getTodayLocalDateKey());
  const [dailyTaskCounters, setDailyTaskCounters] = useState<DailyTaskCounters>(() =>
    readLocalDailyTaskCounters('guest', getTodayLocalDateKey())
  );
  const todayDateKeyRef = useRef<string>(todayDateKey);
  const dailyTaskCountersRef = useRef<DailyTaskCounters>(dailyTaskCounters);
  const taskAwardLockRef = useRef<boolean>(false);
  const withdrawLockRef = useRef<boolean>(false);
  const [favoriteProductIds, setFavoriteProductIds] = useState<string[]>([]);

  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) {
      setFavoriteProductIds([]);
      return;
    }
    const unsub = subscribeUserFavorites(
      uid,
      ids => setFavoriteProductIds(ids),
      err => console.warn('Favorites listener error:', err)
    );
    return () => unsub();
  }, [currentUser?.id]);

  // Synchronously capture referral parameter (?ref=... / #ref=...) BEFORE any auth listener fires.
  // Never triggers auto-login, session restore, or cross-account activation.
  if (!initialReferralCheckedRef.current && typeof window !== 'undefined') {
    initialReferralCheckedRef.current = true;
    const capturedOnBoot = captureAndSanitizeReferralParamFromUrl();
    if (capturedOnBoot) {
      openedWithReferralRef.current = true;
      referralArrivalActiveRef.current = true;
    }
  }

  useEffect(() => {
    if (openedWithReferralRef.current) {
      const pendingRef = getPendingReferralCode();
      if (pendingRef) {
        setActiveReferralCode(pendingRef);
        setAuthModalMode('signup');
        setAuthModalOpen(true);
        setCurrentUser(null);
        setBalance(0);
        setPendingEscrowBalance(0);
        void signOut(auth).catch(() => {});
        return;
      }
    }
    if (!hasOpenedEntryPopupRef.current) {
      hasOpenedEntryPopupRef.current = true;
      setRulesModalOpen(true);
    }
  }, []);

  useEffect(() => {
    todayDateKeyRef.current = todayDateKey;
  }, [todayDateKey]);

  useEffect(() => {
    dailyTaskCountersRef.current = dailyTaskCounters;
  }, [dailyTaskCounters]);

  const syncDateRollover = useCallback(() => {
    const nowKey = getTodayLocalDateKey();
    if (nowKey !== todayDateKeyRef.current || dailyTaskCountersRef.current.date !== nowKey) {
      todayDateKeyRef.current = nowKey;
      setTodayDateKey(nowKey);
      const resetCounters: DailyTaskCounters = {
        date: nowKey,
        math: 0,
        quiz: 0,
        captcha: 0
      };
      dailyTaskCountersRef.current = resetCounters;
      setDailyTaskCounters(resetCounters);
      writeLocalDailyTaskCounters(resetCounters, auth.currentUser?.uid || 'guest');
    }
  }, []);

  // Automatic 12:00 AM (Midnight) Daily Task Limit Reset + periodic/wake/focus check even if offline/away
  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextMidnight = () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      midnightTimer = setTimeout(() => {
        syncDateRollover();
        scheduleNextMidnight();
      }, getMsUntilNextMidnight());
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncDateRollover();
      }
    };

    syncDateRollover();
    scheduleNextMidnight();
    const periodicRolloverCheck = setInterval(syncDateRollover, 30000);
    window.addEventListener('focus', syncDateRollover);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      clearInterval(periodicRolloverCheck);
      window.removeEventListener('focus', syncDateRollover);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [syncDateRollover]);

  useEffect(() => {
    guestCoinsRef.current = guestCoins;
  }, [guestCoins]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    authModalOpenRef.current = authModalOpen;
  }, [authModalOpen]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const openLoginOrEntryRules = useCallback((isExplicitLogin = false) => {
    if (isExplicitLogin) {
      hasOpenedEntryPopupRef.current = true;
      setRulesModalOpen(true);
      return;
    }
    if (!hasOpenedEntryPopupRef.current) {
      hasOpenedEntryPopupRef.current = true;
      setRulesModalOpen(true);
    }
  }, []);

  const handleTaskSubmitted = useCallback(() => {
    const nextCount = taskSubmissionCountRef.current + 1;
    taskSubmissionCountRef.current = nextCount;
    setTaskSubmissionCount(nextCount);
    try {
      sessionStorage.setItem(TASK_SUBMISSION_COUNT_KEY, String(nextCount));
    } catch {
      // Ignore sessionStorage restriction errors
    }

    const liveAdsConfig = adsConfigRef.current;
    const interval =
      liveAdsConfig.taskAdInterval === 1 ? 1 : liveAdsConfig.taskAdInterval === 3 ? 3 : 2;
    const adCount = Math.max(
      0,
      Math.min(
        20,
        Math.floor(
          typeof liveAdsConfig.taskAdCount === 'number'
            ? liveAdsConfig.taskAdCount
            : (liveAdsConfig.quizAdCount ?? 1)
        )
      )
    );
    const adUnit = resolveTaskSubmissionAdUnit(liveAdsConfig);
    if (adCount > 0 && nextCount >= interval && nextCount % interval === 0 && adUnit) {
      setTaskAdModalSource('task');
      setTaskAdModalTotalCount(adCount);
      setTaskAdModalOpen(true);
    }
  }, []);

  const handleQuizSubmitted = useCallback(() => {
    const nextCount = quizSubmissionCountRef.current + 1;
    quizSubmissionCountRef.current = nextCount;
    setQuizSubmissionCount(nextCount);
    try {
      sessionStorage.setItem(QUIZ_SUBMISSION_COUNT_KEY, String(nextCount));
    } catch {
      // Ignore sessionStorage restriction errors
    }

    const liveAdsConfig = adsConfigRef.current;
    const interval =
      liveAdsConfig.taskAdInterval === 1 ? 1 : liveAdsConfig.taskAdInterval === 3 ? 3 : 2;
    const adCount = Math.max(
      0,
      Math.min(
        20,
        Math.floor(
          typeof liveAdsConfig.taskAdCount === 'number'
            ? liveAdsConfig.taskAdCount
            : (liveAdsConfig.quizAdCount ?? 1)
        )
      )
    );
    const adUnit = resolveTaskSubmissionAdUnit(liveAdsConfig);
    if (adCount > 0 && nextCount >= interval && nextCount % interval === 0 && adUnit) {
      setTaskAdModalSource('quiz');
      setTaskAdModalTotalCount(adCount);
      setTaskAdModalOpen(true);
    }
  }, []);

  // Capture referral code from URL (?ref=USER_ID or #ref=USER_ID) strictly for new registration attribution.
  // Never triggers auto-login, session restore, or cross-account switching.
  useEffect(() => {
    const handleHashRefCapture = () => {
      const captured = captureAndSanitizeReferralParamFromUrl();
      if (captured) {
        openedWithReferralRef.current = true;
        referralArrivalActiveRef.current = true;
        setActiveReferralCode(captured);
        setAuthModalMode('signup');
        setAuthModalOpen(true);
        setCurrentUser(null);
        setBalance(0);
        setPendingEscrowBalance(0);
        setCoins(guestCoinsRef.current);
        void signOut(auth).catch(() => {});
      }
    };
    window.addEventListener('hashchange', handleHashRefCapture);
    return () => {
      window.removeEventListener('hashchange', handleHashRefCapture);
    };
  }, []);

  // Auto-Logout when leaving/exiting the site (tab close via browserSessionPersistence, back/forward exit,
  // bfcache leave, or extended background absence), while KEEPING the user logged in on page refresh (F5/Reload).
  useEffect(() => {
    let hiddenAtMs: number | null = null;
    const EXTENDED_LEAVE_MS = 15 * 60 * 1000;

    const markPotentialExit = () => {
      if (!auth.currentUser) return;
      try {
        sessionStorage.setItem(EXIT_LOGOUT_FLAG_KEY, String(Date.now()));
      } catch {
        // Ignore sessionStorage restrictions
      }
    };

    const forceCleanExitLogout = () => {
      try {
        sessionStorage.removeItem(EXIT_LOGOUT_FLAG_KEY);
      } catch {
        // Ignore
      }
      setAdminDeviceToken(null);
      setAdminDashboardModalOpen(false);
      setSecretAdminModalOpen(false);
      setCurrentUser(null);
      setBalance(0);
      setPendingEscrowBalance(0);
      setCoins(guestCoinsRef.current);
      void signOut(auth).catch(() => {});
    };

    const handlePageHide = () => {
      markPotentialExit();
    };

    const handleBeforeUnload = () => {
      markPotentialExit();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      let exitedBefore = false;
      try {
        exitedBefore = Boolean(sessionStorage.getItem(EXIT_LOGOUT_FLAG_KEY));
        sessionStorage.removeItem(EXIT_LOGOUT_FLAG_KEY);
      } catch {
        exitedBefore = false;
      }
      if (event.persisted && (exitedBefore || !auth.currentUser)) {
        forceCleanExitLogout();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (auth.currentUser) {
          hiddenAtMs = Date.now();
        }
      } else if (document.visibilityState === 'visible') {
        if (
          auth.currentUser &&
          hiddenAtMs !== null &&
          Date.now() - hiddenAtMs >= EXTENDED_LEAVE_MS
        ) {
          forceCleanExitLogout();
        }
        hiddenAtMs = null;
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const reportSnapshotError = useCallback(
    (error: unknown, operationType: OperationType, path: string) => {
      if (isOfflineOrUnavailableError(error)) {
        console.warn(`Firestore listener temporarily unavailable (${path}):`, error);
        return;
      }
      handleFirestoreError(error, operationType, path);
    },
    []
  );

  // =========================================================================
  // 1. GLOBAL REAL-TIME STOREFRONT LISTENERS (Products & Ads Config)
  // =========================================================================
  useEffect(() => {
    const productsQuery = query(collection(db, 'products'), where('status', '==', 'published'));
    const unsubProducts = onSnapshot(
      productsQuery,
      snapshot => {
        const liveProducts: Product[] = snapshot.docs.map(d => {
          const data = d.data();
          return {
            id: (data.id as string) || d.id,
            title: (data.title as string) || '',
            titleEn: (data.titleEn as string) || '',
            category: (data.category as string) || 'general',
            regularPrice: typeof data.regularPrice === 'number' ? data.regularPrice : undefined,
            customerPrice: Number(data.customerPrice || 0),
            commission: Number(data.commission || 0),
            deliveryChargeInside: Number(data.deliveryChargeInside ?? 60),
            deliveryChargeOutside: Number(data.deliveryChargeOutside ?? 120),
            image: (data.image as string) || '',
            rating: typeof data.rating === 'number' ? data.rating : 4.9,
            soldCount: typeof data.soldCount === 'number' ? data.soldCount : 0,
            stock: typeof data.stock === 'number' ? data.stock : undefined,
            supplier: (data.supplier as string) || 'MicroEarn Direct',
            description: (data.description as string) || '',
            features: Array.isArray(data.features) ? (data.features as string[]) : []
          };
        });
        setProducts(liveProducts);
      },
      error => {
        reportSnapshotError(error, OperationType.LIST, 'products');
      }
    );

    const unsubAds = subscribeAdsConfig(nextConfig => {
      setAdsConfig(nextConfig);
    });

    return () => {
      unsubProducts();
      unsubAds();
    };
  }, [reportSnapshotError]);

  // Public Active Micro-Jobs Listener (superseded by Admin All-Jobs listener when admin is signed in)
  useEffect(() => {
    if (!authReady || isAuthorizedAdminEmail) {
      return;
    }

    const activeJobsQuery = query(collection(db, 'jobs'), where('status', '==', 'active'));
    const unsubJobs = onSnapshot(
      activeJobsQuery,
      snapshot => {
        if (snapshot.empty) {
          setJobs([]);
          return;
        }
        const liveJobs: MicroJob[] = snapshot.docs.map(d => {
          const data = d.data();
          return {
            id: (data.id as string) || d.id,
            title: (data.title as string) || '',
            titleEn: data.titleEn as string | undefined,
            category: (data.category as string) || (data.platform as string) || 'Custom',
            platform: (data.platform as string) || (data.category as string) || 'Custom',
            reward: Number(data.reward || 10),
            estimatedTime: (data.estimatedTime as string) || '২ মিনিট',
            completedSlots: Number(data.completedSlots || 0),
            totalSlots: Number(data.totalSlots || 100),
            instructions: Array.isArray(data.instructions) ? (data.instructions as string[]) : [],
            proofPlaceholder: (data.proofPlaceholder as string) || 'প্রুফ লিখুন...',
            proofFields: Array.isArray(data.proofFields)
              ? (data.proofFields as MicroJob['proofFields'])
              : undefined,
            requiredProofs: Array.isArray(data.requiredProofs)
              ? (data.requiredProofs as MicroJob['requiredProofs'])
              : undefined,
            customProofLabel: data.customProofLabel as string | undefined,
            targetUrl: (data.targetUrl as string) || 'https://youtube.com',
            isUserGenerated: Boolean(data.isUserGenerated),
            postedBy: data.postedBy as string | undefined,
            senderPhone: data.senderPhone as string | undefined,
            paymentTrxId: data.paymentTrxId as string | undefined,
            totalBudget: typeof data.totalBudget === 'number' ? data.totalBudget : undefined,
            status: (data.status as MicroJob['status']) || 'active'
          };
        });
        setJobs(liveJobs);
      },
      error => {
        reportSnapshotError(error, OperationType.LIST, 'jobs');
      }
    );

    return () => {
      unsubJobs();
    };
  }, [authReady, isAuthorizedAdminEmail, reportSnapshotError]);

  // =========================================================================
  // 2. FIREBASE AUTHENTICATION LISTENER & PROFILE SYNC (NO AUTO-LOGIN ON REF LINKS)
  // =========================================================================
  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let isDisposed = false;

    const applySignedInProfile = (
      profile: UserAccount,
      fbUserEmail: string | null,
      options?: { isNewSignup?: boolean; showWelcomeToast?: boolean; usedCoins?: number }
    ) => {
      if (isDisposed) return;
      if (options?.usedCoins && options.usedCoins > 0) {
        setGuestCoins(0);
      }
      if (profile.isBlocked) {
        setCurrentUser(null);
        setBlockedNoticeUser({
          name: profile.name,
          phone: profile.phone || fbUserEmail || '',
          reason: profile.blockReason || 'অ্যাডমিন কর্তৃক অ্যাকাউন্ট স্থগিত'
        });
        setAuthModalOpen(true);
        return;
      }

      setCurrentUser(profile);
      if (typeof profile.balance === 'number' && Number.isFinite(profile.balance) && profile.balance >= 0) {
        setBalance(profile.balance);
      }
      if (
        typeof profile.pendingEscrowBalance === 'number' &&
        Number.isFinite(profile.pendingEscrowBalance) &&
        profile.pendingEscrowBalance >= 0
      ) {
        setPendingEscrowBalance(profile.pendingEscrowBalance);
      }
      if (typeof profile.coins === 'number' && Number.isFinite(profile.coins) && profile.coins >= 0) {
        setCoins(Math.floor(profile.coins));
      }
      const nowKey = getTodayLocalDateKey();
      const cloudDaily = normalizeDailyCounters(
        profile.dailyTaskDate,
        profile.dailyMathCount,
        profile.dailyQuizCount,
        profile.dailyCaptchaCount,
        nowKey
      );
      const localDaily = readLocalDailyTaskCounters(profile.id, nowKey);
      const mergedDaily: DailyTaskCounters = {
        date: nowKey,
        math: Math.max(cloudDaily.math, localDaily.math),
        quiz: Math.max(cloudDaily.quiz, localDaily.quiz),
        captcha: Math.max(cloudDaily.captcha, localDaily.captcha)
      };
      setTodayDateKey(nowKey);
      setDailyTaskCounters(mergedDaily);
      writeLocalDailyTaskCounters(mergedDaily, profile.id);
      setActiveReferralCode('');
      setAuthModalOpen(false);
      openLoginOrEntryRules(Boolean(options?.showWelcomeToast || authModalOpenRef.current));

      if (options?.showWelcomeToast && lastAuthToastUidRef.current !== profile.id) {
        lastAuthToastUidRef.current = profile.id;
        const isBn = languageRef.current === 'bn';
        showToast(
          options.isNewSignup
            ? isBn
              ? `রেজিস্ট্রেশন সফল! স্বাগতম, ${profile.name}`
              : `Welcome, ${profile.name}!`
            : isBn
              ? `স্বাগতম, ${profile.name}!`
              : `Welcome, ${profile.name}!`
        );
      }
    };

    const syncSignedInUser = async (fbUser: typeof auth.currentUser, attempt = 0) => {
      if (isDisposed) return;

      await authPersistenceReady;
      if (isDisposed) return;

      // Sign out ONLY when the user genuinely left the site earlier (back_forward / external leave),
      // while preserving active session across normal page refresh (F5 / Reload).
      const exitedSession = Boolean(shouldLogoutOnBootRef.current);
      if (exitedSession) {
        shouldLogoutOnBootRef.current = false;
        setCurrentUser(null);
        setBalance(0);
        setPendingEscrowBalance(0);
        setCoins(guestCoinsRef.current);
        setTransactions([]);
        setOrders([]);
        setWithdrawals([]);
        setProofs([]);
        setFeedbacks([]);
        setSupportMessages([]);
        if (fbUser) {
          try {
            await signOut(auth);
          } catch {
            // Ignore signOut errors
          }
        }
        setAuthReady(true);
        return;
      }

      // CRITICAL: If the visitor arrived via a referral link (?ref= / #ref=), never restore
      // or activate any existing session automatically; clear any cached session and show clean Registration Form.
      if (openedWithReferralRef.current || referralArrivalActiveRef.current) {
        openedWithReferralRef.current = false;
        const pendingRef = getPendingReferralCode();
        setActiveReferralCode(pendingRef);
        setAuthModalMode('signup');
        setAuthModalOpen(true);
        if (fbUser) {
          setCurrentUser(null);
          setBalance(0);
          setPendingEscrowBalance(0);
          setCoins(guestCoinsRef.current);
          setTransactions([]);
          setOrders([]);
          setWithdrawals([]);
          setProofs([]);
          setFeedbacks([]);
          setSupportMessages([]);
          setAuthReady(true);
          try {
            await signOut(auth);
          } catch {
            // Ignore signOut errors
          }
          return;
        }
        referralArrivalActiveRef.current = false;
      }

      const isGoogleUser = Boolean(fbUser?.providerData?.some(p => p.providerId === 'google.com'));

      if (fbUser && !fbUser.emailVerified && !isGoogleUser) {
        try {
          await fbUser.reload();
          if (fbUser.emailVerified) {
            await fbUser.getIdToken(true);
          }
        } catch {
          // Ignore network reload errors
        }
      }

      if (!fbUser || (!fbUser.emailVerified && !isGoogleUser)) {
        setCurrentUser(null);
        setBalance(0);
        setPendingEscrowBalance(0);
        setCoins(guestCoinsRef.current);
        setTransactions([]);
        setOrders([]);
        setWithdrawals([]);
        setProofs([]);
        setFeedbacks([]);
        setSupportMessages([]);
        setAuthReady(true);
        return;
      }

      try {
        const pendingCoins = guestCoinsRef.current;
        const profile = await ensureFirestoreUserProfile(fbUser, {
          guestCoins: pendingCoins
        });
        if (isDisposed) return;
        if (profile) {
          applySignedInProfile(profile, fbUser.email, {
            showWelcomeToast: authModalOpenRef.current,
            usedCoins: pendingCoins
          });
        }
        setAuthReady(true);
      } catch (err) {
        if (isDisposed) return;
        if (isOfflineOrUnavailableError(err) && attempt < 3) {
          const delayMs = 2000 * (attempt + 1);
          retryTimer = setTimeout(() => {
            if (!isDisposed && auth.currentUser?.uid === fbUser.uid) {
              void syncSignedInUser(auth.currentUser, attempt + 1);
            }
          }, delayMs);
          setAuthReady(true);
          return;
        }
        console.error('Auth profile sync error:', err);
        const msg = formatFirebaseAuthErrorMessage(err, languageRef.current === 'bn');
        if (authModalOpenRef.current) {
          setAuthModalOpen(true);
          showToast(msg);
        }
        setAuthReady(true);
      }
    };

    const unsubAuth = onAuthStateChanged(auth, fbUser => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      void syncSignedInUser(fbUser, 0);
    });

    const handleOnline = () => {
      if (auth.currentUser) {
        void syncSignedInUser(auth.currentUser, 0);
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      isDisposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener('online', handleOnline);
      unsubAuth();
    };
  }, [showToast]);

  // =========================================================================
  // 3. AUTHENTICATED USER & ADMIN REAL-TIME FIRESTORE LISTENERS
  // =========================================================================
  useEffect(() => {
    const isGoogleUser = Boolean(auth.currentUser?.providerData?.some(p => p.providerId === 'google.com'));
    if (!authReady || !auth.currentUser || (!auth.currentUser.emailVerified && !isGoogleUser)) {
      setTransactions([]);
      setOrders([]);
      setWithdrawals([]);
      setProofs([]);
      setFeedbacks([]);
      setSupportMessages([]);
      return;
    }

    const uid = auth.currentUser.uid;
    const isBootstrappedAdmin = isAuthorizedAdminUser(auth.currentUser);

    const unsubscribers: Array<() => void> = [];

    // Live listener on current user's profile document (syncs coins, BDT balance & instant block status)
    const unsubMyProfile = onSnapshot(
      doc(db, 'users', uid),
      snap => {
        if (!snap.exists()) return;
        const data = snap.data();
        const isBlockedNow = Boolean(data.isBlocked);
        if (isBlockedNow) {
          setCurrentUser(null);
          setBlockedNoticeUser({
            name: (data.name as string) || 'ইউজার',
            phone: auth.currentUser?.email || '',
            reason: (data.blockReason as string) || 'অ্যাডমিন কর্তৃক অ্যাকাউন্ট স্থগিত'
          });
          setAuthModalOpen(true);
          playSound('error');
          showToast('আপনার অ্যাকাউন্ট ব্লক করা হয়েছে। সেশন তাৎক্ষণিকভাবে বন্ধ করা হয়েছে!');
          return;
        }

        const safeBal =
          typeof data.balance === 'number' && Number.isFinite(data.balance) && data.balance >= 0
            ? data.balance
            : null;
        const safeEscrow =
          typeof data.pendingEscrowBalance === 'number' &&
          Number.isFinite(data.pendingEscrowBalance) &&
          data.pendingEscrowBalance >= 0
            ? data.pendingEscrowBalance
            : null;
        const safeCoins =
          typeof data.coins === 'number' && Number.isFinite(data.coins) && data.coins >= 0
            ? Math.floor(data.coins)
            : null;

        if (safeBal !== null) setBalance(safeBal);
        if (safeEscrow !== null) setPendingEscrowBalance(safeEscrow);
        if (safeCoins !== null) setCoins(safeCoins);

        const nowKey = getTodayLocalDateKey();
        const cloudDaily = normalizeDailyCounters(
          data.dailyTaskDate,
          data.dailyMathCount,
          data.dailyQuizCount,
          data.dailyCaptchaCount,
          nowKey
        );
        const localDaily = readLocalDailyTaskCounters(uid, nowKey);
        const mergedDaily: DailyTaskCounters = {
          date: nowKey,
          math: Math.max(cloudDaily.math, localDaily.math),
          quiz: Math.max(cloudDaily.quiz, localDaily.quiz),
          captcha: Math.max(cloudDaily.captcha, localDaily.captcha)
        };
        setTodayDateKey(nowKey);
        setDailyTaskCounters(mergedDaily);
        writeLocalDailyTaskCounters(mergedDaily, uid);

        setCurrentUser(prev =>
          prev
            ? {
                ...prev,
                name: (data.name as string) || prev.name,
                balance: safeBal !== null ? safeBal : prev.balance,
                pendingEscrowBalance: safeEscrow !== null ? safeEscrow : prev.pendingEscrowBalance,
                coins: safeCoins !== null ? safeCoins : prev.coins,
                dailyTaskDate: mergedDaily.date,
                dailyMathCount: mergedDaily.math,
                dailyQuizCount: mergedDaily.quiz,
                dailyCaptchaCount: mergedDaily.captcha,
                availableSpins:
                  typeof data.availableSpins === 'number' && Number.isFinite(data.availableSpins)
                    ? Math.max(0, Math.floor(data.availableSpins))
                    : prev.availableSpins,
                spinState: data.spinState === 'pending' ? 'pending' : 'idle',
                pendingSpinAtMs:
                  typeof data.pendingSpinAt?.toMillis === 'function'
                    ? data.pendingSpinAt.toMillis()
                    : undefined,
                isBlocked: false
              }
            : prev
        );
      },
      error => {
        reportSnapshotError(error, OperationType.GET, `users/${uid}`);
      }
    );
    unsubscribers.push(unsubMyProfile);

    if (isBootstrappedAdmin) {
      // Live sync Admin Master PIN from Firestore settings/adminConfig (never reset on refresh)
      void getAdminPinFromFirestore().then(pin => {
        if (pin && pin.trim()) {
          setAdminPin(pin.trim());
        }
      });
      const unsubAdminPin = onSnapshot(
        doc(db, 'settings', 'adminConfig'),
        snap => {
          if (snap.exists() && typeof snap.data().adminPin === 'string') {
            const nextPin = (snap.data().adminPin as string).trim();
            if (nextPin) {
              setAdminPin(nextPin);
            }
          }
        },
        err => {
          console.warn('Admin PIN listener notice:', err);
        }
      );
      unsubscribers.push(unsubAdminPin);

      // Admin: Live sync ALL registered users + enrich isolated PII
      let usersSyncSeq = 0;
      const unsubAllUsers = onSnapshot(
        collection(db, 'users'),
        async snapshot => {
          const currentSeq = ++usersSyncSeq;
          const enriched = await Promise.all(
            snapshot.docs.map(async d => {
              const data = d.data();
              let email = '';
              let phone = '';
              try {
                const piiSnap = await getDoc(doc(db, 'users', d.id, 'private', 'pii'));
                if (piiSnap.exists()) {
                  email = (piiSnap.data().email as string) || '';
                  phone = (piiSnap.data().phone as string) || '';
                }
              } catch {
                // Ignore individual PII read failure
              }
              const createdAtMs =
                typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : 0;
              return {
                id: (data.uid as string) || d.id,
                name: (data.name as string) || 'Member',
                phone,
                email,
                role:
                  email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
                    ? 'admin'
                    : 'user',
                balance: Number(data.balance || 0),
                pendingEscrowBalance: Number(data.pendingEscrowBalance || 0),
                coins: Number(data.coins || 0),
                memberTier: (data.memberTier as string) || 'ভেরিফাইড মেম্বার',
                isBlocked: Boolean(data.isBlocked),
                blockReason: data.blockReason as string | undefined,
                blockedAt: data.blockedAt as string | undefined,
                joinedDate: (data.joinedDate as string) || 'ভেরিফাইড',
                createdAtMs,
                referralCode: (data.referralCode as string) || d.id.slice(0, 8).toUpperCase(),
                referredBy: data.referredBy as string | undefined,
                referralsCount: Number(data.referralsCount || 0),
                referralEarnings: Number(data.referralEarnings || 0)
              } satisfies UserAccount;
            })
          );
          if (currentSeq === usersSyncSeq) {
            enriched.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
            setUsers(enriched);
            void syncLegacyUniqueRegistriesForAdmin(enriched);
          }
        },
        error => {
          reportSnapshotError(error, OperationType.LIST, 'users');
        }
      );
      unsubscribers.push(unsubAllUsers);

      // Admin: All Jobs (including pending_admin_approval)
      const unsubAllJobs = onSnapshot(
        query(
          collection(db, 'jobs'),
          where('status', 'in', ['active', 'pending_admin_approval', 'rejected'])
        ),
        snapshot => {
          setJobs(
            snapshot.docs.map(d => {
              const data = d.data();
              return {
                id: (data.id as string) || d.id,
                title: (data.title as string) || '',
                titleEn: data.titleEn as string | undefined,
                category: (data.category as string) || (data.platform as string) || 'Custom',
                platform: (data.platform as string) || (data.category as string) || 'Custom',
                reward: Number(data.reward || 10),
                estimatedTime: (data.estimatedTime as string) || '২ মিনিট',
                completedSlots: Number(data.completedSlots || 0),
                totalSlots: Number(data.totalSlots || 100),
                instructions: Array.isArray(data.instructions)
                  ? (data.instructions as string[])
                  : [],
                proofPlaceholder: (data.proofPlaceholder as string) || '',
                proofFields: Array.isArray(data.proofFields)
                  ? (data.proofFields as MicroJob['proofFields'])
                  : undefined,
                requiredProofs: Array.isArray(data.requiredProofs)
                  ? (data.requiredProofs as MicroJob['requiredProofs'])
                  : undefined,
                customProofLabel: data.customProofLabel as string | undefined,
                targetUrl: (data.targetUrl as string) || 'https://youtube.com',
                isUserGenerated: Boolean(data.isUserGenerated),
                postedBy: data.postedBy as string | undefined,
                senderPhone: data.senderPhone as string | undefined,
                paymentTrxId: data.paymentTrxId as string | undefined,
                totalBudget: typeof data.totalBudget === 'number' ? data.totalBudget : undefined,
                status: (data.status as MicroJob['status']) || 'active'
              };
            })
          );
        },
        error => {
          reportSnapshotError(error, OperationType.LIST, 'jobs');
        }
      );
      unsubscribers.push(unsubAllJobs);

      // Admin: All Orders, Withdrawals, Proofs, Feedbacks, Transactions
      unsubscribers.push(
        onSnapshot(
          collection(db, 'orders'),
          snap => setOrders(snap.docs.map(d => d.data() as Order)),
          err => reportSnapshotError(err, OperationType.LIST, 'orders')
        ),
        onSnapshot(
          collection(db, 'withdrawals'),
          snap => setWithdrawals(snap.docs.map(d => d.data() as WithdrawalRequest)),
          err => reportSnapshotError(err, OperationType.LIST, 'withdrawals')
        ),
        onSnapshot(
          collection(db, 'proofs'),
          snap => setProofs(snap.docs.map(d => d.data() as TaskProofSubmission)),
          err => reportSnapshotError(err, OperationType.LIST, 'proofs')
        ),
        onSnapshot(
          collection(db, 'feedbacks'),
          snap => setFeedbacks(snap.docs.map(d => d.data() as FeedbackItem)),
          err => reportSnapshotError(err, OperationType.LIST, 'feedbacks')
        ),
        onSnapshot(
          collection(db, 'transactions'),
          snap => {
            const list = snap.docs.map(d => {
              const data = d.data();
              const createdAtMs =
                typeof data.createdAt?.toMillis === 'function'
                  ? data.createdAt.toMillis()
                  : d.metadata.hasPendingWrites
                    ? Date.now()
                    : undefined;
              return {
                ...(data as Transaction),
                id: (data.id as string) || d.id,
                createdAtMs
              };
            });
            list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
            setTransactions(list);
          },
          err => reportSnapshotError(err, OperationType.LIST, 'transactions')
        ),
        onSnapshot(
          collection(db, 'supportMessages'),
          snap => {
            const list: SupportMessageItem[] = snap.docs.map(d => {
              const data = d.data();
              const createdAtMs =
                typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : 0;
              return {
                id: (data.id as string) || d.id,
                userId: data.userId as string | undefined,
                userName: (data.userName as string) || 'ব্যবহারকারী',
                contact: (data.contact as string) || '',
                subject: (data.subject as string) || 'সরাসরি সাপোর্ট মেসেজ',
                message: (data.message as string) || '',
                status: (data.status as SupportMessageItem['status']) || 'new',
                archived: Boolean(data.archived),
                archivedAt: (data.archivedAt as string) || undefined,
                date: (data.date as string) || 'আজ',
                createdAtMs
              };
            });
            list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
            setSupportMessages(list);
          },
          err => reportSnapshotError(err, OperationType.LIST, 'supportMessages')
        )
      );
    } else {
      // Standard Member: Scoped Queries Enforced by resource.data.userId == uid
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'orders'), where('userId', '==', uid)),
          snap => setOrders(snap.docs.map(d => d.data() as Order)),
          err => reportSnapshotError(err, OperationType.LIST, 'orders')
        ),
        onSnapshot(
          query(collection(db, 'withdrawals'), where('userId', '==', uid)),
          snap => setWithdrawals(snap.docs.map(d => d.data() as WithdrawalRequest)),
          err => reportSnapshotError(err, OperationType.LIST, 'withdrawals')
        ),
        onSnapshot(
          query(collection(db, 'proofs'), where('workerId', '==', uid)),
          snap =>
            setProofs(
              snap.docs
                .filter(d => d.data().workerId === uid)
                .map(d => d.data() as TaskProofSubmission)
            ),
          err => reportSnapshotError(err, OperationType.LIST, 'proofs')
        ),
        onSnapshot(
          query(collection(db, 'feedbacks'), where('userId', '==', uid)),
          snap => setFeedbacks(snap.docs.map(d => d.data() as FeedbackItem)),
          err => reportSnapshotError(err, OperationType.LIST, 'feedbacks')
        ),
        onSnapshot(
          query(collection(db, 'transactions'), where('userId', '==', uid)),
          snap => {
            const list = snap.docs
              .filter(d => d.data().userId === uid)
              .map(d => {
                const data = d.data();
                const createdAtMs =
                  typeof data.createdAt?.toMillis === 'function'
                    ? data.createdAt.toMillis()
                    : d.metadata.hasPendingWrites
                      ? Date.now()
                      : undefined;
                return {
                  ...(data as Transaction),
                  id: (data.id as string) || d.id,
                  createdAtMs
                };
              });
            list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
            setTransactions(list);
          },
          err => reportSnapshotError(err, OperationType.LIST, 'transactions')
        )
      );
    }

    return () => {
      unsubscribers.forEach(fn => fn());
    };
  }, [authReady, currentUser?.id, showToast, reportSnapshotError]);

  // Automatic 30-day transaction history log cleanup (NEVER alters wallet balance, coins, or orders)
  const cleanedHistoryUidRef = useRef<string | null>(null);
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!authReady || !currentUser?.id || !uid || currentUser.id !== uid) {
      cleanedHistoryUidRef.current = null;
      return;
    }
    if (cleanedHistoryUidRef.current === uid) {
      return;
    }
    cleanedHistoryUidRef.current = uid;
    void cleanupExpiredUserTransactions(uid);
  }, [authReady, currentUser?.id]);

  // Dynamic Quiz API Fetcher
  const handleFetchQuizQuestions = useCallback(
    async (endpointOverride?: string) => {
      if (quizFetchInFlightRef.current) return;
      quizFetchInFlightRef.current = true;
      setQuizLoading(true);
      setQuizError(null);
      try {
        const fetched = await fetchQuizQuestions(endpointOverride);
        setQuizQuestions(prev => {
          const existingPrompts = new Set(prev.map(q => q.question));
          const uniqueNew = fetched.filter(q => !existingPrompts.has(q.question));
          return [...prev, ...(uniqueNew.length > 0 ? uniqueNew : fetched)];
        });
      } catch {
        setQuizError(
          language === 'bn'
            ? 'কুইজ সার্ভার থেকে প্রশ্ন লোড করা যায়নি। পুনরায় চেষ্টা করুন।'
            : 'Failed to load dynamic quiz questions from API. Please retry.'
        );
      } finally {
        quizFetchInFlightRef.current = false;
        setQuizLoading(false);
      }
    },
    [language]
  );

  const handleConsumeQuizQuestion = useCallback((questionId: string) => {
    setQuizQuestions(prev => prev.filter(q => q.id !== questionId));
  }, []);

  // Dark Mode effect
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  // Ensure non-admin sessions never keep Admin modals or session tokens open
  useEffect(() => {
    if (!isAuthorizedAdminEmail) {
      setSecretAdminModalOpen(false);
      setAdminDashboardModalOpen(false);
      setAdminDeviceToken(null);
    }
  }, [isAuthorizedAdminEmail]);

  // Secret Keyboard Shortcut (Ctrl + Alt + A) & Hash (#admin) -> Strict Authorized Admin Gmail Only
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && (e.key === 'a' || e.key === 'A')) {
        if (!isAuthorizedAdminEmail) return;
        e.preventDefault();
        setSecretAdminModalOpen(true);
        playSound('click');
      }
    };

    const handleHash = () => {
      if (window.location.hash === '#admin' || window.location.hash === '#taskvault-admin') {
        if (!isAuthorizedAdminEmail) {
          setSecretAdminModalOpen(false);
          setAdminDashboardModalOpen(false);
          return;
        }
        setSecretAdminModalOpen(true);
        playSound('click');
      }
    };

    handleHash();
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('hashchange', handleHash);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('hashchange', handleHash);
    };
  }, [isAuthorizedAdminEmail]);

  const handleToggleLanguage = () => {
    setLanguage(prev => (prev === 'bn' ? 'en' : 'bn'));
    playSound('click');
  };

  const handleToggleMute = () => {
    const muted = toggleMute();
    setIsMuted(muted);
    showToast(muted ? 'সাউন্ড বন্ধ করা হয়েছে' : 'সাউন্ড চালু করা হয়েছে');
  };

  // =========================================================================
  // AUTH & LOGOUT HANDLERS
  // =========================================================================
  const handleAuthSuccess = (user: UserAccount, isNewSignup = false) => {
    openedWithReferralRef.current = false;
    referralArrivalActiveRef.current = false;
    try {
      sessionStorage.removeItem(EXIT_LOGOUT_FLAG_KEY);
    } catch {
      // Ignore
    }
    lastAuthToastUidRef.current = user.id;
    setCurrentUser(user);
    if (typeof user.balance === 'number' && Number.isFinite(user.balance) && user.balance >= 0) {
      setBalance(user.balance);
    }
    if (
      typeof user.pendingEscrowBalance === 'number' &&
      Number.isFinite(user.pendingEscrowBalance) &&
      user.pendingEscrowBalance >= 0
    ) {
      setPendingEscrowBalance(user.pendingEscrowBalance);
    }
    if (typeof user.coins === 'number' && Number.isFinite(user.coins) && user.coins >= 0) {
      setCoins(Math.floor(user.coins));
    }
    const nowKey = getTodayLocalDateKey();
    const cloudDaily = normalizeDailyCounters(
      user.dailyTaskDate,
      user.dailyMathCount,
      user.dailyQuizCount,
      user.dailyCaptchaCount,
      nowKey
    );
    const localDaily = readLocalDailyTaskCounters(user.id, nowKey);
    const mergedDaily: DailyTaskCounters = {
      date: nowKey,
      math: Math.max(cloudDaily.math, localDaily.math),
      quiz: Math.max(cloudDaily.quiz, localDaily.quiz),
      captcha: Math.max(cloudDaily.captcha, localDaily.captcha)
    };
    setTodayDateKey(nowKey);
    setDailyTaskCounters(mergedDaily);
    writeLocalDailyTaskCounters(mergedDaily, user.id);

    setGuestCoins(0);
    setActiveReferralCode('');
    setAuthModalOpen(false);
    openLoginOrEntryRules(true);
    showToast(
      isNewSignup
        ? language === 'bn'
          ? `রেজিস্ট্রেশন সফল! স্বাগতম, ${user.name}`
          : `Welcome, ${user.name}!`
        : language === 'bn'
          ? `স্বাগতম, ${user.name}!`
          : `Welcome, ${user.name}!`
    );
  };

  const handleLogout = async () => {
    playSound('click');
    lastAuthToastUidRef.current = null;
    setAdminDeviceToken(null);
    setAdminDashboardModalOpen(false);
    setSecretAdminModalOpen(false);
    try {
      sessionStorage.removeItem(EXIT_LOGOUT_FLAG_KEY);
    } catch {
      // Ignore
    }
    await signOut(auth);
    setCurrentUser(null);
    setBalance(0);
    setPendingEscrowBalance(0);
    setCoins(0);
    const nowKey = getTodayLocalDateKey();
    setTodayDateKey(nowKey);
    setDailyTaskCounters(readLocalDailyTaskCounters('guest', nowKey));
    setAuthModalOpen(true);
    showToast(language === 'bn' ? 'লগআউট সম্পন্ন হয়েছে' : 'Signed out');
  };

  const handleDeleteAccount = async (password?: string) => {
    playSound('click');
    const deletedUid = auth.currentUser?.uid || currentUser?.id || '';
    try {
      await deleteCurrentUserAccount(password);
      setAdminDeviceToken(null);
      setAdminDashboardModalOpen(false);
      setSecretAdminModalOpen(false);
      setProfileModalOpen(false);
      setWalletModalOpen(false);
      setCurrentUser(null);
      if (deletedUid) {
        setUsers(prev => prev.filter(u => u.id !== deletedUid));
      }
      setTransactions([]);
      setOrders([]);
      setWithdrawals([]);
      setProofs([]);
      setFeedbacks([]);
      setSupportMessages([]);
      setBalance(0);
      setPendingEscrowBalance(0);
      setCoins(0);
      setGuestCoins(0);
      setActiveTab('home');
      setSideDrawerOpen(false);
      showToast('আপনার অ্যাকাউন্ট এবং সমস্ত তথ্য স্থায়ীভাবে মুছে ফেলা হয়েছে।');
      playSound('success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'অ্যাকাউন্ট ডিলিট করতে সমস্যা হয়েছে';
      showToast(msg);
      playSound('error');
      throw err;
    }
  };

  const handleClaimGiftReward = (type: 'coins' | 'balance', amount: number, _code: string) => {
    playSound('coin');
    if (auth.currentUser && currentUser) {
      // Firestore credit, code increment/auto-deactivation, and transaction ledger
      // are already committed atomically inside redeemFirestoreGiftCode.
      if (type === 'coins') {
        setCoins(prev => prev + amount);
      } else {
        setBalance(prev => Math.max(0, Number((prev + amount).toFixed(2))));
      }
    } else {
      if (type === 'coins') {
        setCoins(prev => prev + amount);
        setGuestCoins(prev => prev + amount);
      } else {
        setBalance(prev => Number((prev + amount).toFixed(2)));
      }
    }
  };

  // =========================================================================
  // ADMIN ACTIONS (LIVE FIRESTORE MUTATIONS)
  // =========================================================================
  const handleToggleBlockUser = async (userId: string, reason?: string) => {
    const targetUser = users.find(u => u.id === userId);
    if (!targetUser) return;
    const shouldBlock = !targetUser.isBlocked;

    await adminToggleFirestoreUserBlock(targetUser, shouldBlock, reason);
    showToast(
      shouldBlock
        ? `ইউজার "${targetUser.name}" ব্লক করা হয়েছে (লাইভ সেশন বন্ধ)`
        : `ইউজার "${targetUser.name}" সফলভাবে আনব্লক করা হয়েছে`
    );
  };

  const handleRevokeAdminDevice = () => {
    setAdminDeviceToken(null);
    setAdminDashboardModalOpen(false);
    playSound('click');
    showToast('অ্যাডমিন প্যানেল লক করা হয়েছে');
  };

  const handleUpdateMasterPin = async (newPin: string) => {
    await saveAdminPinToFirestore(newPin);
    setAdminPin(newPin);
    showToast('মাস্টার পিন ক্লাউডে সংরক্ষিত হয়েছে!');
  };

  const handleSaveAdsConfig = async (nextConfig: AdsConfig) => {
    const saved = await saveAdsConfigToFirestore(nextConfig);
    adsConfigRef.current = saved;
    setAdsConfig(saved);
    showToast(
      language === 'bn'
        ? 'অ্যাড ম্যানেজমেন্ট সেটিংস লাইভ আপডেট হয়েছে!'
        : 'Ads settings updated live!'
    );
  };

  // PRODUCT MANAGEMENT (ADMIN -> LIVE CLOUD STORE SYNC)
  const handleAddProduct = async (newProduct: Product) => {
    await createFirestoreProduct(newProduct);
    showToast(`নতুন পণ্য "${newProduct.title}" ক্লাউড স্টোরে যুক্ত হয়েছে ও লাইভ হয়েছে!`);
  };

  const handleUpdateProduct = async (updatedProduct: Product) => {
    await updateFirestoreProduct(updatedProduct);
    showToast('পণ্য তথ্য ক্লাউড স্টোরে আপডেট হয়েছে!');
  };

  const handleDeleteProduct = async (id: string) => {
    await deleteFirestoreProduct(id);
    showToast('পণ্যটি ক্লাউড স্টোর থেকে মুছে ফেলা হয়েছে!');
  };

  // =========================================================================
  // USER & FINANCIAL WORKFLOWS (LIVE FIRESTORE SYNC)
  // =========================================================================
  const handleSubmitBlockedUserComplaint = async (
    name: string,
    phone: string,
    message: string
  ) => {
    if (!auth.currentUser) {
      showToast('অভিযোগ জমা দিতে অনুগ্রহ করে লগইন করুন।');
      return;
    }
    const newFb: FeedbackItem = {
      id: 'FB-APL-' + Date.now().toString().slice(-5),
      userId: auth.currentUser.uid,
      userName: name,
      userPhone: phone,
      category: 'blocked_account_appeal',
      subject: 'ব্লকড অ্যাকাউন্ট আনব্লক করার আবেদন',
      message,
      date: 'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
      status: 'pending'
    };
    await createFirestoreFeedback(newFb, auth.currentUser.uid);
    showToast('আপনার অভিযোগ অ্যাডমিন প্যানেলে সফলভাবে জমা হয়েছে!');
  };

  const handleWithdrawSuccess = async (
    tx: Transaction,
    req: WithdrawalRequest
  ): Promise<{ ok: boolean; error?: string; feeAmount?: number; netAmount?: number; trxId?: string }> => {
    if (!currentUser || !auth.currentUser) {
      return { ok: false, error: 'টাকা উত্তোলন করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!' };
    }
    if (withdrawLockRef.current) {
      return { ok: false, error: 'একটি উত্তোলন রিকোয়েস্ট ইতিমধ্যে প্রসেসিং হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন।' };
    }
    withdrawLockRef.current = true;
    try {
      const result = await submitAtomicWithdrawal({ ...req, userId: auth.currentUser.uid }, tx);

      setNotifications(prev => [
        {
          id: 'notif-' + Date.now(),
          title: 'উত্তোলন রিকোয়েস্ট সফল!',
          message: `আপনার ${tx.method} নম্বরে ৳${tx.amount} (৫% ফি: ৳${result.feeAmount.toFixed(2)}, নেট প্রাপ্য: ৳${result.netAmount.toFixed(2)}) পাঠানোর আবেদন গৃহীত হয়েছে। TrxID: ${result.trxId}`,
          time: 'এইমাত্র',
          type: 'withdrawal',
          read: false
        },
        ...prev
      ]);

      showToast(
        `উত্তোলন রিকোয়েস্ট জমা হয়েছে! নেট প্রাপ্য ৳${result.netAmount.toFixed(2)} (৫% ফি বাদে) প্রসেসিং হচ্ছে।`
      );
      return {
        ok: true,
        feeAmount: result.feeAmount,
        netAmount: result.netAmount,
        trxId: result.trxId
      };
    } catch (err: unknown) {
      playSound('error');
      const msg =
        err instanceof Error && err.message && !err.message.startsWith('{')
          ? err.message
          : 'উত্তোলন রিকোয়েস্ট সম্পন্ন করা যায়নি! ব্যালেন্স ও তথ্য যাচাই করুন।';
      showToast(msg);
      return { ok: false, error: msg };
    } finally {
      withdrawLockRef.current = false;
    }
  };

  const handleApproveWithdrawal = async (withdrawalId: string) => {
    const targetWdr = withdrawals.find(w => w.id === withdrawalId);
    if (!targetWdr || targetWdr.status !== 'pending') return;
    try {
      const trxId = targetWdr.trxId || 'BK' + Math.random().toString(36).substring(2, 9).toUpperCase();
      const { amount, feeAmount, netAmount } = await adminResolveWithdrawalAtomic(
        withdrawalId,
        'approved',
        { trxId }
      );
      showToast(
        `উইথড্র রিকোয়েস্ট #${withdrawalId} অনুমোদিত! মোট ৳${amount} | ৫% ফি ৳${feeAmount.toFixed(2)} | নেট পেআউট ৳${netAmount.toFixed(2)}।`
      );
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'উইথড্র রিকোয়েস্ট অনুমোদন করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleRejectWithdrawal = async (withdrawalId: string, reason: string) => {
    const targetWdr = withdrawals.find(w => w.id === withdrawalId);
    if (!targetWdr || targetWdr.status !== 'pending') return;

    try {
      const { amount } = await adminResolveWithdrawalAtomic(withdrawalId, 'rejected', {
        rejectReason: reason
      });
      showToast(
        `উইথড্রয়াল #${withdrawalId} বাতিল হয়েছে এবং ৳${amount} ইউজারের ব্যালেন্সে রিফান্ড করা হয়েছে!`
      );
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'উইথড্রয়াল বাতিল/রিফান্ড করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleSubmitOrder = async (newOrder: Order) => {
    if (!currentUser || !auth.currentUser) {
      setSelectedProductForOrder(null);
      setAuthModalOpen(true);
      showToast('অর্ডার বুকিং করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      return;
    }

    try {
      const { verifiedCommission } = await createFirestoreOrderAtomic(newOrder, auth.currentUser.uid);
      showToast(
        `অর্ডার বুকিং সফল! পার্সেল কুরিয়ারে পাঠানোর পর ৳${verifiedCommission} কমিশন এস্ক্রোতে যুক্ত হবে।`
      );
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'অর্ডার বুকিং সম্পন্ন করা যায়নি! পুনরায় চেষ্টা করুন।';
      showToast(msg);
    }
  };

  const handleApproveEscrowOrder = async (orderId: string) => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (!targetOrder || targetOrder.escrowReleased || targetOrder.status === 'delivered_paid' || targetOrder.status === 'cancelled') {
      showToast('এই অর্ডারের কমিশন ইতিমধ্যে রিলিজ বা বাতিল করা হয়েছে!');
      return;
    }

    try {
      const { releaseAmt } = await adminApproveEscrowOrderAtomic(orderId);
      playSound('success');
      showToast(
        `অর্ডার #${orderId} ডেলিভার্ড! ৳${releaseAmt} শুধুমাত্র এই অর্ডারের রিসেলারের উত্তোলনযোগ্য ব্যালেন্সে যোগ হয়েছে!`
      );
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'এস্ক্রো কমিশন রিলিজ করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (!targetOrder || targetOrder.status === 'delivered_paid' || targetOrder.status === 'cancelled') {
      showToast('ডেলিভার্ড বা ইতিমধ্যে বাতিলকৃত অর্ডার পরিবর্তন করা যাবে না!');
      return;
    }

    try {
      const { voidedEscrowAmt } = await adminCancelOrderAtomic(orderId);
      playSound('error');
      showToast(
        voidedEscrowAmt > 0
          ? `অর্ডার #${orderId} বাতিল ও আর্কাইভড! পেন্ডিং এস্ক্রো ৳${voidedEscrowAmt} বাতিল হয়েছে (উত্তোলনযোগ্য ব্যালেন্সে ৳০ যোগ)।`
          : `অর্ডার #${orderId} বাতিল ও আর্কাইভ করা হয়েছে!`
      );
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'অর্ডার বাতিল করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: Order['status']) => {
    try {
      if (status === 'shipped') {
        const { escrowAmt } = await adminShipOrderAtomic(orderId);
        playSound('success');
        showToast(
          `অর্ডার #${orderId} কুরিয়ারে পাঠানো হয়েছে ও ৳${escrowAmt} এস্ক্রোতে সুরক্ষিত হয়েছে!`
        );
      } else if (status === 'delivered_paid') {
        await handleApproveEscrowOrder(orderId);
      } else if (status === 'cancelled') {
        await handleCancelOrder(orderId);
      }
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'অর্ডার স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleSubmitUserJob = async (job: MicroJob) => {
    if (!currentUser || !auth.currentUser) {
      setCreateJobModalOpen(false);
      setAuthModalOpen(true);
      showToast('কাজ পোস্ট করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      return;
    }

    const postTx: Transaction = {
      id: 'TX-JOB-' + Math.floor(1000 + Math.random() * 9000),
      type: 'job_posting',
      title: `কাজ পোস্ট ফি: "${job.title}" (${job.totalSlots} জন)`,
      amount: job.totalBudget || 0,
      date: 'আজ, ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }),
      status: 'pending',
      method: 'bKash',
      trxId: job.paymentTrxId,
      refId: job.id
    };
    await createFirestoreUserJobWithTx(job, postTx, auth.currentUser.uid);

    showToast(
      language === 'bn'
        ? 'কাজটি সাবমিট হয়েছে! এডমিন পেমেন্ট ভেরিফাই করে লাইভ করবে।'
        : 'Job submitted for Admin approval!'
    );
  };

  const handleApproveUserJob = async (
    jobId: string,
    customReward?: number,
    customTotalBudget?: number
  ) => {
    await adminUpdateFirestoreJobStatus(jobId, 'active', {
      reward: customReward,
      totalBudget: customTotalBudget
    });
    showToast(
      language === 'bn'
        ? 'ইউজার কাজটি অনুমোদিত হয়েছে এবং পাবলিক বোর্ডে লাইভ হয়েছে!'
        : 'User Job approved & published!'
    );
  };

  const handleRejectUserJob = async (jobId: string) => {
    await adminUpdateFirestoreJobStatus(jobId, 'rejected');
    showToast(language === 'bn' ? 'কাজটি প্রত্যাখ্যান করা হয়েছে।' : 'Job rejected.');
  };

  const handleAdminCreateJob = async (job: MicroJob) => {
    if (!auth.currentUser) {
      showToast('টাস্ক যোগ করতে অনুগ্রহ করে অ্যাডমিন অ্যাকাউন্টে লগইন করুন!');
      return;
    }
    await createFirestoreMicroJob(
      {
        ...job,
        status: 'active',
        isUserGenerated: false
      },
      auth.currentUser.uid
    );
    showToast(`নতুন মাইক্রো-টাস্ক "${job.title}" সফলভাবে লাইভ হয়েছে!`);
  };

  const handleAdminDeleteJob = async (jobId: string) => {
    await adminDeleteFirestoreJob(jobId);
    showToast('মাইক্রো-টাস্কটি ক্লাউড স্টোর থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে!');
  };

  const handleAdminClearAllJobs = async () => {
    const count = await adminDeleteAllFirestoreJobs();
    showToast(`সকল (${count} টি) মাইক্রো-টাস্ক ডেটাবেস থেকে পরিষ্কার করা হয়েছে।`);
  };

  const submittedJobStatuses = useMemo<Record<string, 'pending' | 'approved' | 'rejected'>>(() => {
    const uid = auth.currentUser?.uid || currentUser?.id;
    if (!uid) return {};
    const map: Record<string, 'pending' | 'approved' | 'rejected'> = {};
    for (const p of proofs) {
      if ((p.submitterUserId || p.workerId) === uid && p.jobId) {
        map[p.jobId] = p.status;
      }
    }
    return map;
  }, [proofs, currentUser?.id]);

  const handleCompleteJob = async (
    job: MicroJob,
    payload: {
      proofText: string;
      proofEntries?: TaskProofSubmission['proofEntries'];
      proofImages?: TaskProofSubmission['proofImages'];
    }
  ) => {
    if (!currentUser || !auth.currentUser) {
      setAuthModalOpen(true);
      const loginMsg = 'কাজের প্রুফ জমা দিতে আগে লগইন করুন!';
      showToast(loginMsg);
      throw new Error(loginMsg);
    }

    try {
      const uid = auth.currentUser.uid;
      const newProof: TaskProofSubmission = {
        id: `${job.id}_${uid}`,
        jobId: job.id,
        jobTitle: job.title,
        workerId: uid,
        submitterUserId: uid,
        workerName: currentUser.name,
        workerPhone: currentUser.phone || currentUser.email || 'N/A',
        reward: job.reward,
        proofText: payload.proofText,
        ...(payload.proofEntries && payload.proofEntries.length > 0
          ? { proofEntries: payload.proofEntries }
          : {}),
        ...(payload.proofImages && payload.proofImages.length > 0
          ? { proofImages: payload.proofImages }
          : {}),
        submittedAt: 'এইমাত্র',
        status: 'pending'
      };
      const { verifiedReward } = await createFirestoreTaskProof(newProof, uid);
      showToast(`আপনার কাজের প্রুফ জমা হয়েছে! এডমিন যাচাইয়ের পর ৳${verifiedReward} রিওয়ার্ড যোগ হবে।`);
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'প্রুফ জমা দিতে সমস্যা হয়েছে!';
      showToast(msg);
      throw new Error(msg);
    }
  };

  const handleApproveProof = async (proofId: string) => {
    const prf = proofs.find(p => p.id === proofId);
    if (!prf || prf.status !== 'pending' || prf.payoutTransactionId) {
      showToast('এই টাস্ক প্রুফটি ইতিমধ্যে অনুমোদিত বা প্রসেস করা হয়েছে!');
      return;
    }

    try {
      const { verifiedReward } = await adminApproveTaskProofAtomic(proofId);
      playSound('success');
      showToast(`প্রমাণ অনুমোদিত ও আর্কাইভড! ৳${verifiedReward} শুধুমাত্র সাবমিটকারীর ওয়ালেটে পেইড হয়েছে।`);
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'প্রুফ অনুমোদন ও পেআউট সম্পন্ন করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleRejectProof = async (proofId: string) => {
    const prf = proofs.find(p => p.id === proofId);
    if (!prf || prf.status !== 'pending') {
      showToast('শুধুমাত্র পেন্ডিং প্রুফ প্রত্যাখ্যান করা যাবে!');
      return;
    }
    try {
      await adminRejectTaskProofAtomic(proofId);
      showToast('প্রমাণটি প্রত্যাখ্যান ও আর্কাইভ করা হয়েছে!');
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'প্রুফ প্রত্যাখ্যান করতে সমস্যা হয়েছে!';
      showToast(msg);
    }
  };

  const handleArchiveProof = async (proofId: string, archived = true) => {
    await adminArchiveFirestoreProof(proofId, archived);
    showToast(
      archived
        ? 'টাস্ক সাবমিশনটি আর্কাইভে স্থানান্তর করা হয়েছে!'
        : 'টাস্ক সাবমিশনটি অ্যাক্টিভ তালিকায় ফেরত আনা হয়েছে!'
    );
  };

  const handleSubmitFeedback = async (newFb: FeedbackItem) => {
    if (!auth.currentUser) {
      setAuthModalOpen(true);
      showToast('মতামত বা অভিযোগ জমা দিতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      return;
    }
    await createFirestoreFeedback(
      {
        ...newFb,
        userId: auth.currentUser.uid,
        userName: currentUser?.name || newFb.userName,
        userPhone: currentUser?.phone || currentUser?.email || newFb.userPhone
      },
      auth.currentUser.uid
    );
  };

  const handleReplyFeedback = async (feedbackId: string, reply: string) => {
    await adminReplyFirestoreFeedback(feedbackId, reply);
    showToast('অভিযোগের জবাব প্রদান করা হয়েছে এবং বিষয়টি সমাধান হিসেবে চিহ্নিত হয়েছে!');
  };

  const handleSubmitSupportMessage = async (msg: SupportMessageItem) => {
    await createFirestoreSupportMessage(msg);
  };

  const handleUpdateSupportMessageStatus = async (
    messageId: string,
    status: SupportMessageItem['status']
  ) => {
    await adminUpdateSupportMessageStatus(messageId, status);
    showToast(
      status === 'resolved'
        ? 'সাপোর্ট মেসেজটি সমাধানকৃত হিসেবে চিহ্নিত হয়েছে!'
        : status === 'read'
          ? 'মেসেজটি পঠিত হিসেবে চিহ্নিত হয়েছে।'
          : 'মেসেজের স্ট্যাটাস আপডেট হয়েছে।'
    );
  };

  const handleArchiveSupportMessage = async (
    messageId: string,
    archived = true
  ) => {
    await adminArchiveSupportMessage(messageId, archived);
    showToast(
      archived
        ? 'সাপোর্ট মেসেজটি আর্কাইভে সংরক্ষণ করা হয়েছে!'
        : 'সাপোর্ট মেসেজটি আর্কাইভ থেকে ইনবক্সে ফিরিয়ে আনা হয়েছে!'
    );
  };

  const handleDeleteSupportMessage = async (messageId: string) => {
    await adminDeleteSupportMessage(messageId);
    showToast('সাপোর্ট মেসেজটি স্থায়ীভাবে ডিলিট করা হয়েছে।');
  };

  // +20 COINS PER MATH / QUIZ / CAPTCHA (STRICT 50/DAY LIMIT PER CATEGORY, MIDNIGHT RESET)
  const getTaskLimitReachedText = (source: DailyTaskSource): string => {
    const isBn = languageRef.current === 'bn';
    if (source === 'math') {
      return isBn
        ? `আজকের ${DAILY_TASK_LIMIT}টি ম্যাথ টাস্ক সম্পন্ন হয়ে গেছে! রাত ১২:০০ টায় আবার শুরু হবে।`
        : `Today's limit of ${DAILY_TASK_LIMIT} Math tasks reached! Resets at 12:00 AM midnight.`;
    }
    if (source === 'quiz') {
      return isBn
        ? `আজকের ${DAILY_TASK_LIMIT}টি কুইজ সম্পন্ন হয়ে গেছে! রাত ১২:০০ টায় আবার শুরু হবে।`
        : `Today's limit of ${DAILY_TASK_LIMIT} Quizzes reached! Resets at 12:00 AM midnight.`;
    }
    return isBn
      ? `আজকের ${DAILY_TASK_LIMIT}টি ক্যাপচা সলভিং সম্পন্ন হয়ে গেছে! রাত ১২:০০ টায় আবার শুরু হবে।`
      : `Today's limit of ${DAILY_TASK_LIMIT} Captchas reached! Resets at 12:00 AM midnight.`;
  };

  const openMathModal = () => {
    syncDateRollover();
    setMathModalOpen(true);
  };

  const openQuizModal = () => {
    syncDateRollover();
    setQuizModalOpen(true);
  };

  const openCaptchaModal = () => {
    syncDateRollover();
    setCaptchaModalOpen(true);
  };

  const awardTaskCoins = async (
    coinsWon: number,
    source: DailyTaskSource = 'math',
    isCorrect = true,
    attemptId?: string
  ): Promise<boolean> => {
    if (taskAwardLockRef.current) return false;

    const nowKey = getTodayLocalDateKey();
    const uid = auth.currentUser?.uid || null;
    const storageKey = uid || 'guest';

    const stateCounters =
      dailyTaskCountersRef.current.date === nowKey
        ? dailyTaskCountersRef.current
        : { date: nowKey, math: 0, quiz: 0, captcha: 0 };
    const localCounters = readLocalDailyTaskCounters(storageKey, nowKey);
    const liveCounters: DailyTaskCounters = {
      date: nowKey,
      math: Math.max(stateCounters.math, localCounters.math),
      quiz: Math.max(stateCounters.quiz, localCounters.quiz),
      captcha: Math.max(stateCounters.captcha, localCounters.captcha)
    };

    if (nowKey !== todayDateKeyRef.current) {
      todayDateKeyRef.current = nowKey;
      setTodayDateKey(nowKey);
    }

    if (liveCounters[source] >= DAILY_TASK_LIMIT) {
      dailyTaskCountersRef.current = liveCounters;
      setDailyTaskCounters(liveCounters);
      writeLocalDailyTaskCounters(liveCounters, storageKey);
      playSound('error');
      showToast(getTaskLimitReachedText(source));
      return false;
    }

    const safeAmount = isCorrect ? (coinsWon > 0 ? coinsWon : 20) : 0;
    taskAwardLockRef.current = true;
    try {
      if (auth.currentUser && currentUser) {
        try {
          const nextCounters = await incrementFirestoreUserCoins(
            auth.currentUser.uid,
            source,
            nowKey,
            isCorrect,
            attemptId
          );
          dailyTaskCountersRef.current = nextCounters;
          setDailyTaskCounters(nextCounters);
          writeLocalDailyTaskCounters(nextCounters, auth.currentUser.uid);
          return true;
        } catch (err: unknown) {
          playSound('error');
          if (err instanceof Error && err.message === 'DUPLICATE_TASK_CLAIM') {
            showToast(
              language === 'bn'
                ? 'এই টাস্কের কয়েন ইতিমধ্যে সংগ্রহ করা হয়েছে!'
                : 'Coins for this task attempt have already been claimed!'
            );
            return false;
          }
          if (err instanceof Error && err.message.startsWith('DAILY_LIMIT_REACHED:')) {
            const cappedCounters: DailyTaskCounters = {
              ...liveCounters,
              [source]: DAILY_TASK_LIMIT
            };
            dailyTaskCountersRef.current = cappedCounters;
            setDailyTaskCounters(cappedCounters);
            writeLocalDailyTaskCounters(cappedCounters, auth.currentUser.uid);
            showToast(getTaskLimitReachedText(source));
            return false;
          }
          const msg =
            err instanceof Error && err.message && !err.message.startsWith('{')
              ? err.message
              : 'কয়েন যোগ করতে সমস্যা হয়েছে!';
          showToast(msg);
          return false;
        }
      } else {
        const nextCounters: DailyTaskCounters = {
          ...liveCounters,
          [source]: Math.min(DAILY_TASK_LIMIT, liveCounters[source] + 1)
        };
        dailyTaskCountersRef.current = nextCounters;
        setDailyTaskCounters(nextCounters);
        writeLocalDailyTaskCounters(nextCounters, 'guest');
        if (isCorrect && safeAmount > 0) {
          setGuestCoins(prev => prev + safeAmount);
          setCoins(prev => prev + safeAmount);
        }
        return true;
      }
    } finally {
      taskAwardLockRef.current = false;
    }
  };

  const handleConvertCoins = async () => {
    if (isConvertingCoinsRef.current) return;

    if (!auth.currentUser || !currentUser) {
      setAuthModalOpen(true);
      showToast('কয়েন মূল ওয়ালেটে কনভার্ট করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      return;
    }

    if (coins < 1000) {
      playSound('error');
      showToast('কনভার্ট করতে নূন্যতম ১,০০০ কয়েন প্রয়োজন!');
      return;
    }

    isConvertingCoinsRef.current = true;
    try {
      await convertFirestoreUserCoins(auth.currentUser.uid);
      playSound('coin');
      showToast('অভিনন্দন! ১,০০০ কয়েন কেটে ৳১.০০ BDT মূল ওয়ালেটে যুক্ত হয়েছে!');
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'কয়েন কনভার্ট করতে সমস্যা হয়েছে!';
      showToast(msg);
    } finally {
      isConvertingCoinsRef.current = false;
    }
  };

  const handlePurchaseSpins = async (quantity: number) => {
    if (!auth.currentUser || !currentUser) {
      setSpinModalOpen(false);
      setAuthModalOpen(true);
      showToast('স্পিন কিনতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      throw new Error('AUTH_REQUIRED');
    }

    try {
      await purchaseSpinPackAtomic(auth.currentUser.uid, quantity);
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'স্পিন ক্রয় সম্পন্ন করা যায়নি!';
      showToast(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleCommitSpin = async () => {
    if (!auth.currentUser || !currentUser) {
      setSpinModalOpen(false);
      setAuthModalOpen(true);
      showToast('স্পিন গেম খেলতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      throw new Error('AUTH_REQUIRED');
    }

    try {
      return await commitSpinTicketAtomic(auth.currentUser.uid);
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'স্পিন টিকিট যাচাই করা যায়নি!';
      showToast(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleSettleSpin = async () => {
    if (!auth.currentUser || !currentUser) {
      setSpinModalOpen(false);
      setAuthModalOpen(true);
      showToast('স্পিন পুরস্কার সংগ্রহ করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
      throw new Error('AUTH_REQUIRED');
    }

    try {
      return await settlePendingSpinAtomic(auth.currentUser.uid);
    } catch (err: unknown) {
      playSound('error');
      const msg = err instanceof Error && err.message && !err.message.startsWith('{')
        ? err.message
        : 'স্পিন পুরস্কার ওয়ালেটে যোগ করা যায়নি!';
      showToast(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleMarkNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    playSound('click');
  };

  const handleToggleFavorite = async (product: Product) => {
    if (!currentUser || !auth.currentUser) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      showToast(
        language === 'bn'
          ? 'ফেভারিট সেভ করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!'
          : 'Please log in to save favorite products!'
      );
      return;
    }
    const isFav = favoriteProductIds.includes(product.id);
    try {
      const added = await toggleUserFavorite(auth.currentUser.uid, product.id, isFav);
      showToast(
        added
          ? language === 'bn'
            ? `'${product.title}' মাই ফেভারিটে যোগ হয়েছে!`
            : `Added '${product.titleEn}' to My Favorites!`
          : language === 'bn'
            ? `'${product.title}' ফেভারিট থেকে সরানো হয়েছে।`
            : `Removed '${product.titleEn}' from My Favorites.`
      );
    } catch {
      playSound('error');
      showToast(
        language === 'bn'
          ? 'ফেভারিট আপডেট করা যায়নি। আবার চেষ্টা করুন।'
          : 'Could not update favorite. Please try again.'
      );
    }
  };

  const handleSelectTab = (tab: AppTab) => {
    if ((tab === 'analytics' || tab === 'favorites') && !currentUser) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      showToast(
        tab === 'favorites'
          ? 'মাই ফেভারিট দেখতে আগে লগইন করুন!'
          : 'প্রাইভেট ড্যাশবোর্ড ও ওয়ালেট দেখতে আগে লগইন করুন!'
      );
      return;
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Route protection: redirect unauthenticated users away from private tabs back to home
  useEffect(() => {
    if (activeTab !== 'home' && !currentUser) {
      setActiveTab('home');
      setAuthModalMode('login');
      setAuthModalOpen(true);
      showToast('ড্যাশবোর্ড ও উপার্জনের ফিচার দেখতে আগে লগইন করুন!');
    }
  }, [activeTab, currentUser]);

  // Strict User-Isolated Transactions (never leaks missing-userId or other users' entries)
  const userTransactions = currentUser
    ? transactions.filter(tx => Boolean(tx.userId) && tx.userId === currentUser.id)
    : [];

  return (
    <div className="min-h-screen w-full bg-white flex justify-center overflow-x-clip">
      <div
        id="mobile-app-shell"
        className="w-full max-w-[460px] mx-auto min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 sm:border-x sm:border-slate-200 dark:sm:border-slate-800 sm:shadow-[0_0_48px_rgba(15,23,42,0.08)] transition-colors duration-300 flex flex-col antialiased relative overflow-x-clip"
      >
      {/* Blocked User Warning Alert */}
      {currentUser?.isBlocked && (
        <div className="bg-rose-600 text-white px-4 py-2 text-center text-xs font-bold flex items-center justify-center gap-2">
          <span>
            ⚠️ আপনার একাউন্টটি এডমিন কর্তৃক স্থগিত (Blocked) রয়েছে। উইথড্রয়াল ও টাস্ক সাময়িকভাবে সীমিত।
          </span>
        </div>
      )}

      {/* Top Navigation with Separate Math Task & Quiz Job Buttons */}
      <Navbar
        balance={balance}
        coins={coins}
        pendingEscrowBalance={pendingEscrowBalance}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenMathTask={openMathModal}
        onOpenQuizJob={openQuizModal}
        onOpenCaptcha={openCaptchaModal}
        onOpenWallet={() => {
          if (!currentUser) {
            setAuthModalMode('login');
            setAuthModalOpen(true);
          } else {
            setWalletModalOpen(true);
          }
        }}
        onOpenAuth={() => {
          setAuthModalMode('login');
          setAuthModalOpen(true);
        }}
        onOpenRegister={() => {
          setAuthModalMode('signup');
          setAuthModalOpen(true);
        }}
        onOpenSideDrawer={() => setSideDrawerOpen(true)}
        notifications={notifications}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        currentUser={currentUser}
        language={language}
        onToggleLanguage={handleToggleLanguage}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-full min-w-0 pb-8 overflow-x-clip">
        {/* VIEW 1: HOMEPAGE */}
        {activeTab === 'home' && (
          <Hero
            coins={coins}
            balance={balance}
            onConvertCoins={handleConvertCoins}
            onStartEarning={() => handleSelectTab('resell')}
            onOpenCreateJob={() => setCreateJobModalOpen(true)}
            onOpenRules={() => setRulesModalOpen(true)}
            onSelectTab={handleSelectTab}
            onOpenMathTask={openMathModal}
            onOpenQuizJob={openQuizModal}
            onOpenCaptcha={openCaptchaModal}
            onOpenWallet={() => setWalletModalOpen(true)}
            onOpenSpinWin={() => setSpinModalOpen(true)}
            language={language}
            currentUser={currentUser}
            transactions={userTransactions}
            onClaimGiftReward={handleClaimGiftReward}
            onOpenLogin={() => {
              setAuthModalMode('login');
              setAuthModalOpen(true);
            }}
            onOpenRegister={() => {
              setAuthModalMode('signup');
              setAuthModalOpen(true);
            }}
            onShowToast={showToast}
            adsConfig={adsConfig}
          />
        )}

        {/* VIEW 2: RESELLING STORE & PER-USER MY FAVORITES */}
        {(activeTab === 'resell' || activeTab === 'favorites') && (
          <div className="pt-0 pb-4">
            <ProductsSection
              products={products}
              favoriteIds={favoriteProductIds}
              onToggleFavorite={handleToggleFavorite}
              favoritesOnly={activeTab === 'favorites'}
              onBrowseAll={() => handleSelectTab('resell')}
              onSelectProductForOrder={prod => {
                if (!currentUser) {
                  setAuthModalOpen(true);
                  showToast('পণ্য অর্ডার করতে আগে আপনার অ্যাকাউন্টে লগইন করুন!');
                  return;
                }
                setSelectedProductForOrder(prod);
              }}
              onClose={() => handleSelectTab('home')}
              onShowToast={showToast}
              language={language}
            />
          </div>
        )}

        {/* VIEW 3: MICRO JOBS */}
        {activeTab === 'microjobs' && (
          <div className="pt-0 pb-4">
            <MicroJobsSection
              key={currentUser?.id || 'guest'}
              jobs={jobs}
              submittedJobStatuses={submittedJobStatuses}
              onCompleteJob={handleCompleteJob}
              onOpenCreateJob={() => setCreateJobModalOpen(true)}
              onClose={() => handleSelectTab('home')}
              onShowToast={showToast}
              language={language}
              adsConfig={adsConfig}
            />
          </div>
        )}

        {/* VIEW 4: WALLET & ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="pt-0 pb-4">
            <DashboardAnalytics
              balance={balance}
              coins={coins}
              onConvertCoins={handleConvertCoins}
              transactions={userTransactions}
              onOpenWallet={() => setWalletModalOpen(true)}
              onClose={() => handleSelectTab('home')}
              currentUser={currentUser}
            />
          </div>
        )}

        {/* VIEW 5: SUPPORT & COMPLAINTS */}
        {activeTab === 'support' && (
          <div className="pt-0 pb-4">
            <SupportFeedbackSection
              currentUser={currentUser}
              feedbacks={feedbacks}
              onSubmitFeedback={handleSubmitFeedback}
              onShowToast={showToast}
              language={language}
              onClose={() => handleSelectTab('home')}
              onOpenAiChat={() => setSupportChatOpen(true)}
            />
          </div>
        )}

      </main>

      {adsConfig.adsEnabled && (
        <aside aria-label="Advertisement" className="w-full px-3.5 pb-4 empty:hidden">
          <AdsterraBanner adsConfig={adsConfig} language={language} placement="bottom300x250" />
        </aside>
      )}

      {adsConfig.adsEnabled && <AdsterraGlobalScripts adsConfig={adsConfig} />}

      {/* Footer */}
      <Footer
        onOpenWallet={() => {
          if (!currentUser) {
            setAuthModalMode('login');
            setAuthModalOpen(true);
          } else {
            setWalletModalOpen(true);
          }
        }}
        onOpenRules={() => setRulesModalOpen(true)}
        onOpenSupport={() => setOfficialChannelOpen(true)}
        onOpenSecretAdmin={() => {
          if (!isAuthorizedAdminEmail) return;
          setSecretAdminModalOpen(true);
        }}
        isAuthorizedAdmin={isAuthorizedAdminEmail}
        onOpenPolicyPage={page => setPolicyModalPage(page)}
        onOpenMathTask={openMathModal}
        onOpenQuizJob={openQuizModal}
        onOpenCaptcha={openCaptchaModal}
        onSelectTab={handleSelectTab}
        language={language}
        isAuthenticated={Boolean(currentUser)}
      />

      {/* SIDE DRAWER MENU */}
      {sideDrawerOpen && (
        <SideDrawer
          isOpen={sideDrawerOpen}
          onClose={() => setSideDrawerOpen(false)}
          currentUser={currentUser}
          balance={balance}
          coins={coins}
          pendingEscrowBalance={pendingEscrowBalance}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenMathTask={openMathModal}
          onOpenQuizJob={openQuizModal}
          onOpenCaptcha={openCaptchaModal}
          onConvertCoins={handleConvertCoins}
          onOpenWallet={() => {
            if (!currentUser) {
              setAuthModalMode('login');
              setAuthModalOpen(true);
            } else {
              setWalletModalOpen(true);
            }
          }}
          onOpenProfile={() => setProfileModalOpen(true)}
          onOpenAuth={() => {
            setAuthModalMode('login');
            setAuthModalOpen(true);
          }}
          onOpenCreateJob={() => {
            if (!currentUser) {
              setAuthModalMode('login');
              setAuthModalOpen(true);
            } else {
              setCreateJobModalOpen(true);
            }
          }}
          onOpenRules={() => setRulesModalOpen(true)}
          onOpenPolicyPage={page => setPolicyModalPage(page)}
          onOpenSpinWin={() => setSpinModalOpen(true)}
          onOpenFavorites={() => handleSelectTab('favorites')}
          favoritesCount={favoriteProductIds.length}
          onLogout={handleLogout}
          onDeleteAccount={handleDeleteAccount}
          darkMode={darkMode}
          toggleDarkMode={() => setDarkMode(!darkMode)}
          isMuted={isMuted}
          toggleMute={handleToggleMute}
          language={language}
        />
      )}

      {/* SEPARATE MODAL 1: MATH TASK */}
      {mathModalOpen && (
        <MathTaskModal
          isOpen={mathModalOpen}
          onClose={() => {
            setMathModalOpen(false);
            setActiveTab('home');
          }}
          coins={coins}
          balance={balance}
          onWinMathCoins={coinsWon => awardTaskCoins(coinsWon, 'math', true)}
          onRecordAttempt={(isCorrect, coinsWon, attemptId) => awardTaskCoins(coinsWon, 'math', isCorrect, attemptId)}
          onConvertCoins={handleConvertCoins}
          onShowToast={showToast}
          onTaskSubmitted={handleTaskSubmitted}
          language={language}
          dailyUsedCount={dailyTaskCounters.date === todayDateKey ? dailyTaskCounters.math : 0}
          dailyLimit={DAILY_TASK_LIMIT}
        />
      )}

      {/* SEPARATE MODAL 2: QUIZ JOB */}
      {quizModalOpen && (
        <QuizJobModal
          isOpen={quizModalOpen}
          onClose={() => {
            setQuizModalOpen(false);
            setActiveTab('home');
          }}
          coins={coins}
          balance={balance}
          onWinQuizCoins={coinsWon => awardTaskCoins(coinsWon, 'quiz', true)}
          onRecordAttempt={(isCorrect, coinsWon, attemptId) => awardTaskCoins(coinsWon, 'quiz', isCorrect, attemptId)}
          onConvertCoins={handleConvertCoins}
          onShowToast={showToast}
          onTaskSubmitted={handleQuizSubmitted}
          language={language}
          questions={quizQuestions}
          isLoading={quizLoading}
          error={quizError}
          onFetchQuestions={() => handleFetchQuizQuestions()}
          onConsumeQuestion={handleConsumeQuizQuestion}
          dailyUsedCount={dailyTaskCounters.date === todayDateKey ? dailyTaskCounters.quiz : 0}
          dailyLimit={DAILY_TASK_LIMIT}
        />
      )}

      {/* SEPARATE MODAL 3: CAPTCHA SOLVING */}
      {captchaModalOpen && (
        <CaptchaModal
          isOpen={captchaModalOpen}
          onClose={() => {
            setCaptchaModalOpen(false);
            setActiveTab('home');
          }}
          coins={coins}
          balance={balance}
          onWinCaptchaCoins={coinsWon => awardTaskCoins(coinsWon, 'captcha', true)}
          onRecordAttempt={(isCorrect, coinsWon, attemptId) => awardTaskCoins(coinsWon, 'captcha', isCorrect, attemptId)}
          onConvertCoins={handleConvertCoins}
          onShowToast={showToast}
          onTaskSubmitted={handleTaskSubmitted}
          language={language}
          dailyUsedCount={dailyTaskCounters.date === todayDateKey ? dailyTaskCounters.captcha : 0}
          dailyLimit={DAILY_TASK_LIMIT}
        />
      )}

      {/* SUBMISSION-COUNTER TASK & QUIZ AD MODAL */}
      {taskAdModalOpen && (
        <TaskSubmissionAdModal
          isOpen={taskAdModalOpen}
          onClose={() => setTaskAdModalOpen(false)}
          adsConfig={adsConfig}
          language={language}
          totalAdsToShow={Math.max(0, Math.min(20, Math.floor(taskAdModalTotalCount)))}
        />
      )}

      {/* USER-GENERATED JOB POSTING MODAL (Authenticated only — hides official bKash number pre-login) */}
      {createJobModalOpen && currentUser && (
        <CreateJobModal
          isOpen={createJobModalOpen}
          onClose={() => {
            setCreateJobModalOpen(false);
            setActiveTab('home');
          }}
          onSubmitJob={handleSubmitUserJob}
          language={language}
        />
      )}

      {/* STRICT SECRET ADMIN PIN MODAL (Verified Admin Gmail Only) */}
      {secretAdminModalOpen && isAuthorizedAdminEmail && (
        <SecretAdminModal
          isOpen={secretAdminModalOpen}
          onClose={() => {
            setSecretAdminModalOpen(false);
            setActiveTab('home');
          }}
          adminPin={adminPin}
          onPinUpdated={(newPin: string) => {
            setAdminPin(newPin);
            showToast('অ্যাডমিন মাস্টার পিন সফলভাবে আপডেট হয়েছে!');
          }}
          onAuthorized={(token: string) => {
            if (!isAuthorizedAdminEmail) return;
            setAdminDeviceToken(token);
            setSecretAdminModalOpen(false);
            setAdminDashboardModalOpen(true);
            showToast('অ্যাডমিন প্যানেল অনুমোদিত হয়েছে!');
          }}
        />
      )}

      {/* SECRET ADMIN DASHBOARD (Strict Admin Gmail + PIN Verified Only) */}
      {adminDashboardModalOpen && isAuthorizedAdminEmail && Boolean(adminDeviceToken) && (
        <AdminDashboardModal
          isOpen={adminDashboardModalOpen}
          onClose={() => {
            setAdminDashboardModalOpen(false);
            setActiveTab('home');
          }}
          adminToken={adminDeviceToken}
          onRevokeAdminDevice={handleRevokeAdminDevice}
          users={users}
          onToggleBlockUser={handleToggleBlockUser}
          withdrawals={withdrawals}
          onApproveWithdrawal={handleApproveWithdrawal}
          onRejectWithdrawal={handleRejectWithdrawal}
          orders={orders}
          onApproveEscrowOrder={handleApproveEscrowOrder}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onCancelOrder={handleCancelOrder}
          jobs={jobs}
          onApproveUserJob={handleApproveUserJob}
          onRejectUserJob={handleRejectUserJob}
          onAdminCreateJob={handleAdminCreateJob}
          onAdminDeleteJob={handleAdminDeleteJob}
          onAdminClearAllJobs={handleAdminClearAllJobs}
          proofs={proofs}
          onApproveProof={handleApproveProof}
          onRejectProof={handleRejectProof}
          onArchiveProof={handleArchiveProof}
          feedbacks={feedbacks}
          onReplyFeedback={handleReplyFeedback}
          supportMessages={supportMessages}
          onUpdateSupportMessageStatus={handleUpdateSupportMessageStatus}
          onArchiveSupportMessage={handleArchiveSupportMessage}
          onDeleteSupportMessage={handleDeleteSupportMessage}
          products={products}
          onAddProduct={handleAddProduct}
          onUpdateProduct={handleUpdateProduct}
          onDeleteProduct={handleDeleteProduct}
          adminPin={adminPin}
          onUpdateAdminPin={handleUpdateMasterPin}
          adsConfig={adsConfig}
          onSaveAdsConfig={handleSaveAdsConfig}
          language={language}
        />
      )}

      {/* RULES MODAL */}
      {rulesModalOpen && (
        <RulesModal
          isOpen={rulesModalOpen}
          onClose={() => {
            setRulesModalOpen(false);
          }}
          language={language}
        />
      )}

      {/* DEDICATED GOOGLE ADSENSE COMPLIANCE & POLICY TRUST MODAL */}
      {policyModalPage && (
        <PolicyTrustModal
          activePage={policyModalPage}
          onSelectPage={page => setPolicyModalPage(page)}
          onClose={() => {
            setPolicyModalPage(null);
            setActiveTab('home');
          }}
          currentUser={currentUser}
          onSubmitFeedback={handleSubmitFeedback}
          onSubmitSupportMessage={handleSubmitSupportMessage}
          onShowToast={showToast}
          language={language}
        />
      )}

      {/* RESELL ORDER CHECKOUT MODAL */}
      {selectedProductForOrder && (
        <OrderModal
          product={selectedProductForOrder}
          resellerName={currentUser?.name || 'রিসেলার মেম্বার'}
          onClose={() => {
            setSelectedProductForOrder(null);
            setActiveTab('home');
          }}
          onSubmitOrder={handleSubmitOrder}
        />
      )}

      {/* SECURE CASHOUT / WITHDRAWAL MODAL (Authenticated only — hides official bKash number pre-login) */}
      {walletModalOpen && currentUser && (
        <WalletModal
          balance={balance}
          currentUser={currentUser}
          onClose={() => {
            setWalletModalOpen(false);
            setActiveTab('home');
          }}
          onWithdrawSuccess={handleWithdrawSuccess}
          language={language}
        />
      )}

      {/* USER PROFILE MODAL */}
      {profileModalOpen && (
        <UserProfileModal
          balance={balance}
          coins={coins}
          currentUser={currentUser}
          onOpenPolicyPage={page => setPolicyModalPage(page)}
          onClose={() => {
            setProfileModalOpen(false);
            setActiveTab('home');
          }}
        />
      )}

      {/* SPIN-TO-WIN MODAL */}
      {spinModalOpen && (
        <SpinWinModal
          isOpen={spinModalOpen}
          onClose={() => {
            setSpinModalOpen(false);
            setActiveTab('home');
          }}
          balance={balance}
          availableSpins={currentUser?.availableSpins ?? 0}
          spinState={currentUser?.spinState ?? 'idle'}
          onPurchaseSpins={handlePurchaseSpins}
          onCommitSpin={handleCommitSpin}
          onSettleSpin={handleSettleSpin}
          onShowToast={showToast}
          language={language}
        />
      )}

      {/* OFFICIAL COMMUNITY MODAL */}
      {officialChannelOpen && (
        <OfficialChannelModal
          onClose={() => {
            setOfficialChannelOpen(false);
            setActiveTab('home');
          }}
        />
      )}

      {/* FIREBASE AUTHENTICATION MODAL */}
      {authModalOpen && (
        <AuthModal
          isOpen={authModalOpen}
          initialMode={authModalMode}
          onClose={() => {
            openedWithReferralRef.current = false;
            referralArrivalActiveRef.current = false;
            setAuthModalOpen(false);
          }}
          onAuthFlowStart={() => {
            openedWithReferralRef.current = false;
            referralArrivalActiveRef.current = false;
            try {
              sessionStorage.removeItem(EXIT_LOGOUT_FLAG_KEY);
            } catch {
              // Ignore
            }
          }}
          onSuccess={handleAuthSuccess}
          guestCoins={guestCoins}
          language={language}
          onToggleLanguage={handleToggleLanguage}
          blockedNoticeUser={blockedNoticeUser}
          onClearBlockedNotice={() => setBlockedNoticeUser(null)}
          onSubmitBlockedComplaint={handleSubmitBlockedUserComplaint}
          referralCode={activeReferralCode}
        />
      )}

      {/* TOAST NOTIFICATION */}
      <NotificationToast
        message={toastMessage}
        onClose={() => setToastMessage(null)}
      />

      {/* AI CUSTOMER SUPPORT & BUSINESS ADVISOR CHATBOT WIDGET */}
      <SupportChatbotWidget
        language={language}
        currentUser={currentUser}
        activeTab={activeTab}
        balance={balance}
        coins={coins}
        pendingEscrowBalance={pendingEscrowBalance}
        activeJobsCount={jobs.length}
        publishedProductsCount={products.length}
        adsConfig={adsConfig}
        isOpenExternal={supportChatOpen}
        onOpenChange={setSupportChatOpen}
      />

        {/* MOBILE BOTTOM NAVIGATION BAR (Strictly hidden on public landing page; visible only after login) */}
        {currentUser && (
          <BottomNavBar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOpenWallet={() => setWalletModalOpen(true)}
            onOpenProfile={() => setProfileModalOpen(true)}
            language={language}
            currentUser={currentUser}
          />
        )}
      </div>
    </div>
  );
}
