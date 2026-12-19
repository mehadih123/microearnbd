import { MicroJob, MicroJobProofItem, TaskProofEntry, TaskProofImage, TaskProofSubmission } from '../types';

export const MAX_PROOF_IMAGE_CHARS = 175000;
export const MAX_PROOF_IMAGES_COUNT = 4;
export const MAX_DYNAMIC_PROOFS_COUNT = 8;

const IMAGE_KEYWORDS = [
  'স্ক্রিনশট',
  'স্কিনশট',
  'স্ক্রিণশট',
  'ছবি',
  'ফটো',
  'ইমেজ',
  'স্ন্যাপ',
  'screenshot',
  'screen shot',
  'photo',
  'image',
  'picture',
  'pic',
  'img',
  'snap'
];

const TRX_KEYWORDS = [
  'trxid',
  'trx id',
  'trx_id',
  'transaction id',
  'ট্রানজেকশন আইডি',
  'ট্রানজ্যাকশন আইডি',
  'লেনদেন আইডি',
  'ট্রানজেকশন',
  'লেনদেন trx'
];

/**
 * Intelligently detects whether a proof prompt asks for a screenshot/image,
 * a Transaction ID (TrxID), or a regular text proof (username/ID/link/comment).
 */
export function detectProofFieldType(label: string): 'image' | 'text' | 'trxId' {
  const lower = (label || '').trim().toLowerCase();
  if (!lower) return 'text';
  if (IMAGE_KEYWORDS.some(kw => lower.includes(kw))) {
    return 'image';
  }
  if (TRX_KEYWORDS.some(kw => lower.includes(kw))) {
    return 'trxId';
  }
  return 'text';
}

export function getProofTypeBadgeLabel(
  type: 'image' | 'text' | 'trxId',
  isBn: boolean
): string {
  if (type === 'image') {
    return isBn ? 'ছবি আপলোড' : 'Image Upload';
  }
  if (type === 'trxId') {
    return isBn ? 'TrxID (ইউনিক)' : 'Unique TrxID';
  }
  return isBn ? 'টেক্সট ইনপুট' : 'Text Input';
}

/**
 * Resolves a unified dynamic list of proof items for both new dynamic jobs
 * (`job.requiredProofs`) and legacy jobs (`job.proofFields` / `job.customProofLabel` / `job.proofPlaceholder`).
 */
export function resolveJobProofItems(job: MicroJob | null, isBn: boolean): MicroJobProofItem[] {
  if (!job) return [];

  if (Array.isArray(job.requiredProofs) && job.requiredProofs.length > 0) {
    return job.requiredProofs
      .filter(item => item && typeof item.label === 'string' && item.label.trim().length > 0)
      .slice(0, MAX_DYNAMIC_PROOFS_COUNT)
      .map((item, idx) => {
        const cleanLabel = item.label.trim().slice(0, 200);
        const detected = detectProofFieldType(cleanLabel);
        const resolvedType: 'image' | 'text' | 'trxId' =
          item.type === 'image' || detected === 'image'
            ? 'image'
            : item.type === 'trxId' || detected === 'trxId'
              ? 'trxId'
              : 'text';
        return {
          id: (item.id || `proof-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `proof-${idx + 1}`,
          label: cleanLabel,
          type: resolvedType
        };
      });
  }

  const items: MicroJobProofItem[] = [];
  const legacyFields = Array.isArray(job.proofFields) ? job.proofFields : [];

  for (const key of legacyFields) {
    if (key === 'username') {
      items.push({
        id: 'legacy-username',
        label: isBn ? 'ইউজারনেম / আইডি' : 'Username / ID',
        type: 'text'
      });
    } else if (key === 'trxId') {
      items.push({
        id: 'legacy-trxid',
        label: isBn ? 'লেনদেন TrxId' : 'Transaction TrxId',
        type: 'trxId'
      });
    } else if (key === 'comment') {
      items.push({
        id: 'legacy-comment',
        label: isBn ? 'মন্তব্য / রিভিউ টেক্সট' : 'Comment / Review Text',
        type: 'text'
      });
    } else if (key === 'screenshot') {
      items.push({
        id: 'legacy-screenshot',
        label: isBn ? 'কাজের স্ক্রিনশট ছবি' : 'Task Screenshot',
        type: 'image'
      });
    }
  }

  const customLabel = (job.customProofLabel || '').trim();
  if (customLabel) {
    items.push({
      id: 'legacy-custom',
      label: customLabel.slice(0, 200),
      type: detectProofFieldType(customLabel)
    });
  }

  if (items.length === 0) {
    const fallbackLabel = (job.proofPlaceholder || '').trim();
    const detected = detectProofFieldType(fallbackLabel);
    if (detected === 'image') {
      items.push({
        id: 'legacy-fallback-img',
        label: fallbackLabel || (isBn ? 'কাজের স্ক্রিনশট ছবি' : 'Task Screenshot'),
        type: 'image'
      });
    } else if (detected === 'trxId') {
      items.push({
        id: 'legacy-fallback-trx',
        label: fallbackLabel || (isBn ? 'Transaction ID (TrxID)' : 'Transaction ID (TrxID)'),
        type: 'trxId'
      });
    } else {
      items.push({
        id: 'legacy-fallback-text',
        label: fallbackLabel || (isBn ? 'কাজের প্রমাণ লিখুন' : 'Enter work proof'),
        type: 'text'
      });
    }
  }

  return items.slice(0, MAX_DYNAMIC_PROOFS_COUNT);
}

/**
 * Compresses an uploaded proof screenshot File into a sharp JPEG data URL
 * strictly under MAX_PROOF_IMAGE_CHARS so up to 4 proofs fit safely in Firestore.
 */
export async function compressProofImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('অনুগ্রহ করে শুধুমাত্র সঠিক ইমেজ ফাইল (JPG, PNG, WEBP) আপলোড করুন।');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('ছবির সাইজ অনেক বড় (সর্বোচ্চ ১২ MB অনুমোদিত)।');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('ছবিটি পড়তে সমস্যা হয়েছে। অন্য একটি ছবি নির্বাচন করুন।'));
      }
    };
    reader.onerror = () => reject(new Error('ছবিটি পড়তে সমস্যা হয়েছে।'));
    reader.readAsDataURL(file);
  });

  if (
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(rawDataUrl) &&
    rawDataUrl.length <= 135000
  ) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const tryCompress = (maxDim: number, quality: number): string => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.max(1, Math.round((height * maxDim) / width));
              width = maxDim;
            } else {
              width = Math.max(1, Math.round((width * maxDim) / height));
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', quality);
        };

        const steps: Array<[number, number]> = [
          [960, 0.72],
          [800, 0.6],
          [640, 0.5],
          [520, 0.42],
          [420, 0.35],
          [340, 0.3]
        ];

        for (const [maxDim, quality] of steps) {
          const out = tryCompress(maxDim, quality);
          if (out && out.length <= MAX_PROOF_IMAGE_CHARS) {
            resolve(out);
            return;
          }
        }

        const smallest = tryCompress(280, 0.25);
        if (smallest && smallest.length <= MAX_PROOF_IMAGE_CHARS) {
          resolve(smallest);
          return;
        }
        reject(new Error('ছবিটি কমপ্রেস করেও নির্ধারিত সীমার মধ্যে আনা যায়নি। ছোট আকারের স্ক্রিনশট আপলোড করুন।'));
      } catch {
        reject(new Error('ছবিটি প্রসেস করতে সমস্যা হয়েছে।'));
      }
    };
    img.onerror = () => reject(new Error('ছবিটি লোড করা যায়নি। সঠিক ইমেজ ফাইল দিন।'));
    img.src = rawDataUrl;
  });
}

/**
 * Extracts structured display rows (text/TrxID entries + real image attachments)
 * cleanly for both new structured submissions and legacy `[Label]: Value` text proofs.
 */
export function parseProofDisplayData(proof: TaskProofSubmission): {
  entries: TaskProofEntry[];
  images: TaskProofImage[];
} {
  const images: TaskProofImage[] = Array.isArray(proof.proofImages)
    ? proof.proofImages.filter(
        img =>
          img &&
          typeof img.dataUrl === 'string' &&
          (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(img.dataUrl) ||
            /^https?:\/\//i.test(img.dataUrl))
      )
    : [];

  if (Array.isArray(proof.proofEntries) && proof.proofEntries.length > 0) {
    const entries = proof.proofEntries.filter(
      e => e && typeof e.label === 'string' && typeof e.value === 'string' && e.value.trim().length > 0
    );
    return { entries, images };
  }

  // Fallback parser for legacy `[Label]: Value` lines inside proofText
  const rawText = (proof.proofText || '').trim();
  const entries: TaskProofEntry[] = [];
  if (rawText) {
    const lines = rawText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const bracketMatch = line.match(/^\[([^\]]{1,120})\]\s*:\s*(.+)$/);
      if (bracketMatch) {
        const label = bracketMatch[1].trim();
        const value = bracketMatch[2].trim();
        // Skip duplicate screenshot filename row if real image is already attached
        if (
          images.length > 0 &&
          detectProofFieldType(label) === 'image' &&
          !/^https?:\/\//i.test(value)
        ) {
          continue;
        }
        entries.push({
          label,
          type: detectProofFieldType(label),
          value
        });
      } else {
        entries.push({
          label: 'প্রমাণ',
          type: detectProofFieldType(line),
          value: line
        });
      }
    }
  }

  return { entries, images };
}

/**
 * Generates a safe, deterministic Firestore document ID per (jobId, userId)
 * matching `^[a-zA-Z0-9_\-]+$` and length <= 128.
 */
export function buildDeterministicProofId(jobId: string, userId: string): string {
  const safeJob = (jobId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const safeUid = (userId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const combined = `${safeJob}_${safeUid}`;
  if (combined.length >= 3 && combined.length <= 128) {
    return combined;
  }
  // Fallback deterministic FNV-1a hex suffix when jobId+uid exceeds 128 chars
  let hash = 2166136261;
  for (let i = 0; i < combined.length; i++) {
    hash ^= combined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `${safeJob.slice(0, 56)}_${safeUid.slice(0, 56)}_${hex}`;
}
