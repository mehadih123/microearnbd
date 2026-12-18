export interface PlatformRulesSnapshot {
  version: string;
  officialEmail: string;
  facebookUrl: string;
  telegramUrl: string;
  telegramHandle: string;
  tiktokUrl: string;
  tiktokHandle: string;
  coinTaskReward: number;
  coinsPerBdt: number;
  referralBonusBdt: number;
  referralBonusRecipient: 'referrer_only_instant';
  microJobMinWorkerRewardBdt: number;
  microJobVerificationFeePercent: number;
  microJobWorkerTrxIdProofAllowed: boolean;
  spinTicketCostBdt: number;
  spinPrizeSlotsBdt: number[];
  minWithdrawalBdt: number;
  withdrawalFeePercent: number;
  withdrawalMethod: string;
  withdrawalProcessingTime: string;
  defaultTaskAdInterval: 1 | 2 | 3;
  defaultQuizAdCount: number;
}

export const PLATFORM_RULES: PlatformRulesSnapshot = {
  version: '2026.12.4',
  officialEmail: 'microearnbd.official@gmail.com',
  facebookUrl: 'https://www.facebook.com/share/14wGTTHsW5Y/',
  telegramUrl: 'https://t.me/microearnbd9',
  telegramHandle: '@microearnbd9',
  tiktokUrl: 'https://www.tiktok.com/@microearn.bd.offi?_r=1&_t=ZS-9CHWDTS7pji',
  tiktokHandle: '@microearn.bd.offi',
  coinTaskReward: 20,
  coinsPerBdt: 1000,
  referralBonusBdt: 2,
  referralBonusRecipient: 'referrer_only_instant',
  microJobMinWorkerRewardBdt: 2,
  microJobVerificationFeePercent: 20,
  microJobWorkerTrxIdProofAllowed: false,
  spinTicketCostBdt: 10,
  spinPrizeSlotsBdt: [5, 10, 15, 20],
  minWithdrawalBdt: 100,
  withdrawalFeePercent: 5,
  withdrawalMethod: 'bKash Personal',
  withdrawalProcessingTime: '15 minutes to 3 hours',
  defaultTaskAdInterval: 2,
  defaultQuizAdCount: 1,
};

export interface LiveRuleOverrides {
  taskAdInterval?: number;
  taskAdCount?: number;
  quizAdInterval?: number;
  quizAdCount?: number;
  platformFeePercent?: number;
  referralBonusBdt?: number;
  minWithdrawalBdt?: number;
  taskCoinReward?: number;
  coinsPerBdt?: number;
  spinCostBdt?: number;
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Number(num.toFixed(2))));
}

export function buildPlatformRulesPromptSection(overrides?: LiveRuleOverrides): string {
  const feePct = clampNum(
    overrides?.platformFeePercent,
    0,
    50,
    PLATFORM_RULES.microJobVerificationFeePercent
  );
  const referralBonus = clampNum(
    overrides?.referralBonusBdt,
    0,
    100,
    PLATFORM_RULES.referralBonusBdt
  );
  const minWithdraw = clampNum(
    overrides?.minWithdrawalBdt,
    10,
    10000,
    PLATFORM_RULES.minWithdrawalBdt
  );
  const coinReward = clampInt(
    overrides?.taskCoinReward,
    1,
    1000,
    PLATFORM_RULES.coinTaskReward
  );
  const coinsPerBdt = clampInt(
    overrides?.coinsPerBdt,
    100,
    100000,
    PLATFORM_RULES.coinsPerBdt
  );
  const spinCost = clampNum(
    overrides?.spinCostBdt,
    1,
    1000,
    PLATFORM_RULES.spinTicketCostBdt
  );
  const taskAdInterval =
    overrides?.taskAdInterval === 1
      ? 1
      : overrides?.taskAdInterval === 3
        ? 3
        : overrides?.taskAdInterval === 2
          ? 2
          : PLATFORM_RULES.defaultTaskAdInterval;
  const taskAdCount = clampInt(
    overrides?.taskAdCount ?? overrides?.quizAdCount,
    0,
    20,
    PLATFORM_RULES.defaultQuizAdCount
  );

  const prizeSlotsText = PLATFORM_RULES.spinPrizeSlotsBdt.map(v => `৳${v}`).join(', ');
  const taskAdNote =
    taskAdCount === 0
      ? 'Currently no popup ad is shown after tasks or quizzes (0 ads).'
      : `Every ${taskAdInterval} submission(s), ${taskAdCount} ad(s) display sequentially (live configurable by Admin).`;

  return `=== VERIFIED MICROEARN BD PLATFORM KNOWLEDGE (LIVE RULE SYNC v${PLATFORM_RULES.version}) ===
1. Getting Started & Zero Investment:
   - Joining and earning on MicroEarn BD is **100% free** (no membership fee, registration fee, or security deposit required).
   - Sign in securely via Email/Password or Google Sign-In.
   - Official bKash payment number is ONLY shown after login inside the authenticated app (never share or guess any payment number for logged-out visitors).
2. Educational Coin Tasks (Easy & User-Friendly) & Conversion:
   - **Math Task**: Easy addition problems → **+${coinReward} Coins** per right answer. Wrong answers skip immediately to a new problem.
   - **Quiz Job**: Straightforward Bengali general-knowledge MCQs → **+${coinReward} Coins** per right answer.
   - **Captcha Solving**: Easy 4-character matching button captcha → **+${coinReward} Coins** per right answer. Wrong selection skips immediately.
   - **Ad Trigger Rules (Live)**: Math, Captcha & Quiz follow the unified Admin rule: ${taskAdNote}
   - **Coin-to-BDT Conversion Rate**: Strictly **${coinsPerBdt.toLocaleString('en-US')} Coins = ৳1.00 BDT**. Logged-in members can convert anytime once coins reach ≥ ${coinsPerBdt.toLocaleString('en-US')}.
3. Reselling Hub & Smart Escrow Protection:
   - Zero-investment wholesale reselling (accessible directly from the bottom navigation **Reselling / রিসেলিং** button and dashboard).
   - Members share wholesale products and submit Cash-on-Delivery (COD) customer orders.
   - Commission stays in **Pending Escrow (পেন্ডিং এস্ক্রো)** and releases to **Main Withdrawable Balance** after courier COD delivery (Steadfast / RedX / Pathao) and Admin verification.
   - If a customer refuses delivery, the delivery charge applies to the return per Smart Escrow policy.
4. Micro-Jobs & Buyer Job Posting:
   - Workers earn BDT rewards completing active tasks and submitting genuine proof (Screenshot, Username/Profile, Comment, and any **Custom Proof** added by the job poster). Workers do **NOT** pay money or submit payment TrxID as task proof.
   - Buyers post jobs via **Create Job** (minimum per-worker reward **৳${PLATFORM_RULES.microJobMinWorkerRewardBdt.toFixed(2)}**), plus a **${feePct}% Platform Verification Fee**, paid and verified via official bKash TrxID after login.
   - Before approving a pending job live, Admin can review and customize the per-worker reward rate with live automatic calculation of worker total, **${feePct}% verification fee**, and total bKash payable amount.
5. Spin & Win:
   - 4 cash prize slots: **${prizeSlotsText} BDT**. Entry requires Spin Tickets (**1 Spin = ৳${spinCost} BDT**, purchased from Main Balance).
6. Referral Program (Direct Instant Credit — No Hold):
   - Logged-in members share their personal referral link from the dashboard.
   - When a new user registers through a valid referral link, **৳${referralBonus} BDT** is credited **immediately and directly to the referrer's account only** (no pending review or suspicious-referral hold queue).
7. Gift Codes & Activity History:
   - **Gift Code**: Dynamic promo codes created by Admin with coin/BDT rewards and global claim limits. NEVER invent or guess an active gift code.
   - **History**: Logged-in members view their own private task & earning history.
8. Wallet & Cashout Rules:
   - **Minimum Withdrawal**: **৳${minWithdraw} BDT** (quick presets: ৳100, ৳250, ৳500, ৳1000, ৳2000).
   - **Withdrawal Fee**: **${PLATFORM_RULES.withdrawalFeePercent}% service fee**.
   - **Cashout Method**: **${PLATFORM_RULES.withdrawalMethod}** (11-digit personal number) protected by **two-step Firebase Re-Authentication**.
   - Processing time: typically **${PLATFORM_RULES.withdrawalProcessingTime}**. Rejected withdrawals automatically refund to Main Balance.
9. Official Support & Anti-Fraud Policy:
   - Official support email: **${PLATFORM_RULES.officialEmail}**
   - Facebook: ${PLATFORM_RULES.facebookUrl}
   - Telegram channel: **${PLATFORM_RULES.telegramHandle}** (${PLATFORM_RULES.telegramUrl})
   - TikTok: **${PLATFORM_RULES.tiktokHandle}** (${PLATFORM_RULES.tiktokUrl})
   - **Password Reset**: Official password reset option straight to the verified email inbox.
   - **Zero-Scam Rules**: MicroEarn BD **NEVER** asks for activation fees, upfront/advance withdrawal fees, passwords, or bKash PIN/OTP (the standard ${PLATFORM_RULES.withdrawalFeePercent}% withdrawal service fee is deducted automatically from the requested payout amount).`;
}
