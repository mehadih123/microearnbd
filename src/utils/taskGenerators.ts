export interface GeneratedMathProblem {
  id: number;
  a: number;
  b: number;
  answer: number;
  options: number[];
}

export interface GeneratedCaptchaChallenge {
  id: number;
  code: string;
  options: string[];
  correctIndex: number;
  glyphs: { char: string; rotate: number; dy: number; color: string }[];
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(num: number | string): string {
  return String(num).replace(/\d/g, d => BN_DIGITS[Number(d)]);
}

function shuffleWithCorrect<T>(items: T[], correctItem: T): { options: T[]; correctIndex: number } {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return {
    options: arr,
    correctIndex: arr.indexOf(correctItem)
  };
}

/**
 * Easy addition (+) problem generator (small numbers 1..15 for fast mental math).
 * Strictly addition only.
 */
export function generateAdditionProblem(excludeId?: number): GeneratedMathProblem {
  let a = 1;
  let b = 1;
  let id = 1;

  for (let tries = 0; tries < 8; tries++) {
    a = Math.floor(Math.random() * 15) + 1;
    b = Math.floor(Math.random() * 15) + 1;
    id = (a - 1) * 15 + b;
    if (id !== excludeId) break;
  }

  const answer = a + b;
  const decoys = new Set<number>();
  const offsets = [2, 3, -2, 4, -3, 5, 1, -1];
  let idx = 0;
  while (decoys.size < 3) {
    const delta = offsets[(Math.floor(Math.random() * offsets.length) + idx++) % offsets.length];
    const candidate = answer + delta;
    if (candidate > 0 && candidate !== answer) {
      decoys.add(candidate);
    }
  }

  const { options } = shuffleWithCorrect([answer, ...Array.from(decoys)], answer);
  return { id, a, b, answer, options };
}

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GLYPH_COLORS = ['#34d399', '#38bdf8', '#fbbf24', '#f472b6'];

/**
 * Easy 4-character matching captcha generator with clear decoys and gentle tilt.
 */
export function generateCaptchaChallenge(): GeneratedCaptchaChallenge {
  const id = Math.floor(Math.random() * 9000) + 1000;
  const length = 4;
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)];
  }

  const decoys = new Set<string>();
  while (decoys.size < 3) {
    const chars = code.split('');
    // Change 2 distinct positions so wrong choices are clearly distinguishable at a glance
    const p1 = Math.floor(Math.random() * length);
    const p2 = (p1 + 1 + Math.floor(Math.random() * (length - 1))) % length;
    chars[p1] = CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)];
    chars[p2] = CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)];
    const candidate = chars.join('');
    if (candidate !== code) {
      decoys.add(candidate);
    }
  }

  const { options, correctIndex } = shuffleWithCorrect([code, ...Array.from(decoys)], code);

  const glyphs = code.split('').map((char, idx) => ({
    char,
    rotate: Math.floor(Math.random() * 11) - 5,
    dy: Math.floor(Math.random() * 5) - 2,
    color: GLYPH_COLORS[idx % GLYPH_COLORS.length]
  }));

  return {
    id,
    code,
    options,
    correctIndex,
    glyphs
  };
}
