/**
 * Referral Link Capture, Device Fingerprinting & Anti-Abuse Detection Utilities
 *
 * Security Guarantees:
 * 1. Referral URLs ONLY pass an identifier (?ref=... or #ref=). They NEVER trigger
 *    auto-login, session restoration, token exchange, or cross-account switching.
 * 2. Detects multi-account creation on the same device/browser, rapid signups,
 *    and automation/bot indicators so suspicious referrals are held for Admin review.
 */

const REFERRAL_STORAGE_KEY = 'taskvault_ref';
const DEVICE_MARKER_KEY = 'microearnbd_device_id';
const KNOWN_ACCOUNTS_KEY = 'microearnbd_known_accounts';
const LAST_SIGNUP_MS_KEY = 'microearnbd_last_signup_ms';

const SAFE_REF_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

export function sanitizeReferralIdentifier(raw: string | null | undefined): string {
  const cleaned = (raw || '').trim();
  if (!cleaned || !SAFE_REF_ID_RE.test(cleaned)) {
    return '';
  }
  return cleaned;
}

/**
 * Reads ?ref=USER_ID or #ref=USER_ID strictly as a referral attribution code.
 * NEVER triggers authentication or restores any session.
 */
export function captureAndSanitizeReferralParamFromUrl(): string {
  if (typeof window === 'undefined') return '';

  let capturedRef = '';
  let urlModified = false;

  try {
    const url = new URL(window.location.href);

    // 1. Check referral query parameter (?ref=USER_ID, ?referral=USER_ID, ?refCode=USER_ID)
    for (const refKey of ['ref', 'referral', 'refCode']) {
      const searchRef = url.searchParams.get(refKey);
      if (searchRef) {
        const valid = sanitizeReferralIdentifier(searchRef);
        if (valid && !capturedRef) {
          capturedRef = valid;
        }
        url.searchParams.delete(refKey);
        urlModified = true;
      }
    }

    // Strip any stray session/token/auth/auto-login query parameters if ever injected into a shared link
    const forbiddenSessionParams = [
      'token',
      'authToken',
      'session',
      'autoLogin',
      'autoSignIn',
      'loginToken',
      'access_token',
      'refresh_token',
      'impersonate',
      'uid',
      'userId',
      'idToken',
      'customToken'
    ];
    for (const key of forbiddenSessionParams) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        urlModified = true;
      }
    }

    // 2. Check hash parameter (#ref=USER_ID or #referral=USER_ID) without touching #admin / #taskvault-admin
    const rawHash = url.hash || '';
    if (rawHash && rawHash !== '#admin' && rawHash !== '#taskvault-admin') {
      const hashBody = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
      const lowerHashBody = hashBody.toLowerCase();
      if (lowerHashBody.startsWith('ref=') || lowerHashBody.startsWith('referral=')) {
        const hashParams = new URLSearchParams(hashBody);
        const hashRef = sanitizeReferralIdentifier(hashParams.get('ref') || hashParams.get('referral'));
        if (hashRef && !capturedRef) {
          capturedRef = hashRef;
        }
        url.hash = '';
        urlModified = true;
      } else if (lowerHashBody.includes('ref=') || lowerHashBody.includes('referral=') || lowerHashBody.includes('token=') || lowerHashBody.includes('autologin=')) {
        const queryPart = hashBody.includes('?') ? hashBody.split('?')[1] : hashBody;
        const hashParams = new URLSearchParams(queryPart);
        const hashRef = sanitizeReferralIdentifier(hashParams.get('ref') || hashParams.get('referral'));
        if (hashRef && !capturedRef) {
          capturedRef = hashRef;
        }
        url.hash = '';
        urlModified = true;
      }
    }

    if (capturedRef) {
      try {
        localStorage.setItem(REFERRAL_STORAGE_KEY, capturedRef);
      } catch {
        // Ignore storage restrictions
      }
      try {
        sessionStorage.setItem(REFERRAL_STORAGE_KEY, capturedRef);
      } catch {
        // Ignore storage restrictions
      }
    }

    if (urlModified && window.history?.replaceState) {
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl || '/');
    }
  } catch {
    // Ignore malformed URL edge cases
  }

  return capturedRef;
}

export function getPendingReferralCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const fromLocal = sanitizeReferralIdentifier(localStorage.getItem(REFERRAL_STORAGE_KEY));
    if (fromLocal) return fromLocal;
  } catch {
    // Ignore
  }
  try {
    const fromSession = sanitizeReferralIdentifier(sessionStorage.getItem(REFERRAL_STORAGE_KEY));
    if (fromSession) return fromSession;
  } catch {
    // Ignore
  }
  return '';
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // Ignore
  }
  try {
    sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getOrCreatePersistentDeviceMarkerId(): string {
  if (typeof window === 'undefined') return 'server_env';
  try {
    const existing = localStorage.getItem(DEVICE_MARKER_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      'DEV-' +
      Date.now().toString(36).toUpperCase() +
      '-' +
      Math.random().toString(36).slice(2, 10).toUpperCase();
    localStorage.setItem(DEVICE_MARKER_KEY, generated);
    return generated;
  } catch {
    return 'DEV-SESSION-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  }
}

export function readKnownLocalAccounts(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KNOWN_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 30);
  } catch {
    return [];
  }
}

export function recordKnownLocalAccount(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const prev = readKnownLocalAccounts();
    if (!prev.includes(uid)) {
      const next = [...prev, uid].slice(-30);
      localStorage.setItem(KNOWN_ACCOUNTS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function readLastLocalSignupMs(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(LAST_SIGNUP_MS_KEY);
    const num = Number(raw || 0);
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function recordLastLocalSignupMs(timestampMs = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LAST_SIGNUP_MS_KEY, String(timestampMs));
  } catch {
    // Ignore
  }
}

function getCanvasSignature(): string {
  if (typeof document === 'undefined') return 'no-dom';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-2d';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText('MicroEarnBD-Guard-v1', 2, 2);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.7)';
    ctx.fillRect(10, 18, 80, 10);
    return canvas.toDataURL().slice(-64);
  } catch {
    return 'canvas-err';
  }
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export async function computeDeviceFingerprintHash(): Promise<string> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'fp_server_env';
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  const rawSignals = [
    nav.userAgent || '',
    nav.platform || '',
    nav.language || '',
    Array.isArray(nav.languages) ? nav.languages.join(',') : '',
    String(nav.hardwareConcurrency || 0),
    String(nav.deviceMemory || 0),
    String(nav.maxTouchPoints || 0),
    `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
    tz,
    getCanvasSignature()
  ].join('|');

  try {
    if (window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(rawSignals);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      return `fp_${hex.slice(0, 36)}`;
    }
  } catch {
    // Fallback to deterministic FNV-1a
  }

  return `fp_${fnv1aHex(rawSignals)}${fnv1aHex(rawSignals.split('').reverse().join(''))}`;
}

export function detectAutomationOrBotIndicators(): string[] {
  const reasons: string[] = [];
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return reasons;
  }

  const nav = navigator as Navigator & { webdriver?: boolean };
  const ua = (nav.userAgent || '').toLowerCase();

  if (nav.webdriver === true) {
    reasons.push('automated_webdriver_detected');
  }
  if (/headless|phantomjs|puppeteer|playwright|selenium|cypress/i.test(ua)) {
    reasons.push('headless_automation_user_agent');
  }
  if (Array.isArray(nav.languages) && nav.languages.length === 0) {
    reasons.push('missing_browser_languages');
  }
  if ((window.screen?.width || 0) === 0 || (window.screen?.height || 0) === 0) {
    reasons.push('invalid_screen_dimensions');
  }

  return reasons;
}
