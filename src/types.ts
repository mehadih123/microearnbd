export type Language = 'bn' | 'en';
export type AppTab = 'home' | 'resell' | 'favorites' | 'microjobs' | 'analytics' | 'support';

export interface UserAccount {
  id: string;
  name: string;
  phone: string;
  password?: string;
  email: string;
  role: 'user' | 'admin';
  balance: number; // Withdrawable balance
  pendingEscrowBalance: number; // Commission waiting for courier delivery approval
  coins: number; // Quiz & Math game coins (1000 coins = 1 BDT)
  memberTier: string;
  isBlocked: boolean;
  blockReason?: string;
  blockedAt?: string;
  status?: 'online' | 'idle' | 'offline';
  lastActive?: string;
  failedLoginAttempts?: number;
  lockedUntil?: number; // timestamp in ms for 5-hour lockout
  joinedDate: string;
  createdAtMs?: number;
  referralCode?: string;
  referredBy?: string;
  referralsCount?: number;
  referralEarnings?: number;
  availableSpins?: number;
  spinState?: 'idle' | 'pending';
  pendingSpinAtMs?: number;
  dailyTaskDate?: string;
  dailyMathCount?: number;
  dailyQuizCount?: number;
  dailyCaptchaCount?: number;
}

export interface Product {
  id: string;
  title: string;
  titleEn: string;
  category: string;
  regularPrice?: number;
  customerPrice: number;
  commission: number;
  deliveryChargeInside?: number;
  deliveryChargeOutside?: number;
  image: string;
  rating?: number;
  soldCount?: number;
  stock?: number;
  supplier?: string;
  description: string;
  features: string[];
}

export type MicroJobProofFieldKey = 'screenshot' | 'username' | 'trxId' | 'comment';

export interface MicroJobProofItem {
  id: string;
  label: string;
  type: 'image' | 'text' | 'trxId';
}

export interface TaskProofEntry {
  label: string;
  type: 'image' | 'text' | 'trxId';
  value: string;
}

export interface TaskProofImage {
  label: string;
  dataUrl: string;
}

export interface MicroJob {
  id: string;
  title: string;
  titleEn?: string;
  category: string;
  platform: string;
  reward: number;
  estimatedTime: string;
  completedSlots: number;
  totalSlots: number;
  instructions: string[];
  proofPlaceholder: string;
  proofFields?: MicroJobProofFieldKey[];
  requiredProofs?: MicroJobProofItem[];
  customProofLabel?: string;
  targetUrl: string;
  isUserGenerated?: boolean;
  postedBy?: string;
  senderPhone?: string;
  paymentTrxId?: string;
  totalBudget?: number;
  status: 'active' | 'pending_admin_approval' | 'rejected';
  createdAt?: string;
}

export interface TaskProofSubmission {
  id: string;
  jobId: string;
  jobTitle: string;
  workerId?: string;
  submitterUserId?: string;
  workerName: string;
  workerPhone: string;
  reward: number;
  proofText: string;
  proofEntries?: TaskProofEntry[];
  proofImages?: TaskProofImage[];
  submittedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  archived?: boolean;
  archivedAt?: string;
  approvedBy?: string;
  payoutTransactionId?: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  category?: string;
  explanation?: string;
  reward: number;
}

export interface GiftCode {
  id: string; // The uppercase promo code (e.g. WELCOME100)
  code: string;
  type: 'coins' | 'balance';
  amount: number;
  description: string;
  maxUses?: number; // Optional limit on total redemptions
  timesUsed: number;
  active: boolean;
  expiresAtMs?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Transaction {
  id: string;
  userId?: string;
  type: 
    | 'resell_commission' 
    | 'micro_job' 
    | 'quiz_reward' 
    | 'referral' 
    | 'referral_bonus'
    | 'withdrawal' 
    | 'withdrawal_refund' 
    | 'math_reward' 
    | 'captcha_reward' 
    | 'job_posting' 
    | 'spin_game'
    | 'gift_code'
    | 'gift'
    | 'coin_reward'
    | 'coin_convert'
    | 'task_reward';
  title: string;
  titleBn?: string;
  amount: number;
  date: string;
  createdAtMs?: number;
  status: 'completed' | 'pending' | 'processing' | 'rejected';
  method?: 'bKash Personal' | 'bKash' | 'Nagad' | 'Rocket' | 'Upay';
  account?: string;
  trxId?: string;
  refId?: string;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  method: 'bKash Personal' | 'bKash' | 'Nagad' | 'Rocket' | 'Upay';
  accountType: 'personal' | 'agent';
  accountNumber: string;
  amount: number;
  date: string;
  status: 'pending' | 'approved' | 'rejected';
  trxId?: string;
  feePercent?: number;
  feeAmount?: number;
  netAmount?: number;
  rejectReason?: string;
}

export interface FeedbackItem {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  category: 'withdrawal_issue' | 'job_issue' | 'reselling_help' | 'suggestion' | 'complaint' | 'blocked_account_appeal' | 'other';
  subject: string;
  message: string;
  date: string;
  status: 'pending' | 'resolved';
  adminReply?: string;
  appealUserId?: string;
}

export interface SupportMessageItem {
  id: string;
  userId?: string;
  userName: string;
  contact: string;
  subject: string;
  message: string;
  status: 'new' | 'read' | 'resolved';
  archived?: boolean;
  archivedAt?: string;
  date: string;
  createdAtMs?: number;
}

export interface Order {
  id: string;
  userId?: string;
  resellerUserId?: string;
  ownerUserId?: string;
  productId: string;
  productTitle: string;
  productImage: string;
  quantity?: number;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  cityType: 'inside_dhaka' | 'outside_dhaka';
  sellingPrice: number;
  commission: number;
  status: 'pending_courier' | 'shipped' | 'delivered_paid' | 'cancelled';
  escrowPlaced?: boolean;
  escrowAmount?: number;
  escrowReleased: boolean;
  escrowCancelled?: boolean;
  archived?: boolean;
  archivedAt?: string;
  releasedBy?: string;
  payoutTransactionId?: string;
  resellerName: string;
  date: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'earning' | 'job' | 'withdrawal' | 'info' | 'alert';
  read: boolean;
}

export type TaskAdSlotKey =
  | 'banner300x250'
  | 'banner468x60'
  | 'banner160x300'
  | 'banner160x600'
  | 'banner320x50'
  | 'banner728x90'
  | 'nativeBanner';

export type AdBoxKey =
  | 'smartLink'
  | TaskAdSlotKey
  | 'socialBar'
  | 'popunder';

export interface AdsConfig {
  adsEnabled: boolean;
  smartLinkEnabled: boolean;
  smartLinkUrl: string;
  bannerEnabled: boolean;
  bannerCode: string;
  banner300x250Enabled?: boolean;
  banner300x250Code?: string;
  banner468x60Enabled?: boolean;
  banner468x60Code?: string;
  banner160x300Enabled?: boolean;
  banner160x300Code?: string;
  banner160x600Enabled?: boolean;
  banner160x600Code?: string;
  banner320x50Enabled?: boolean;
  banner320x50Code?: string;
  banner728x90Enabled?: boolean;
  banner728x90Code?: string;
  nativeBannerEnabled?: boolean;
  nativeBannerCode?: string;
  socialBarEnabled?: boolean;
  socialBarCode?: string;
  popunderEnabled?: boolean;
  popunderCode?: string;
  visibleBoxes?: AdBoxKey[];
  taskAdInterval?: 1 | 2 | 3;
  taskAdCount?: number;
  taskAdSlot?: TaskAdSlotKey;
  quizAdInterval?: 1 | 2 | 3;
  quizAdCount?: number;
  updatedAtMs?: number;
  updatedBy?: string;
}

export type AiSupportProvider = 'gemini' | 'groq' | 'openrouter';

export interface AiSupportAdminConfig {
  enabled: boolean;
  provider: AiSupportProvider;
  apiKey: string;
  geminiApiKey?: string;
  groqApiKey?: string;
  openrouterApiKey?: string;
  updatedBy?: string;
  updatedAtMs?: number;
}

export interface ReferralRecord {
  id: string;
  referrerId: string;
  referrerName: string;
  referredUserId: string;
  referredUserName: string;
  deviceHash: string;
  deviceMarkerId: string;
  suspicionReasons: string[];
  bonusAmount: number;
  bonusCredited: boolean;
  status: 'approved_auto' | 'flagged_pending' | 'approved_admin' | 'rejected';
  payoutTransactionId?: string;
  rejectReason?: string;
  reviewedBy?: string;
  date: string;
  createdAtMs?: number;
}


