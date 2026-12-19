import React, { useState, useMemo } from 'react';
import {
  Briefcase,
  Youtube,
  Facebook,
  Send,
  Smartphone,
  ExternalLink,
  CheckCircle2,
  Clock,
  Users,
  Sparkles,
  Upload,
  PlusCircle,
  AlertCircle,
  Lock,
  Trash2,
  Image as ImageIcon
} from 'lucide-react';
import {
  MicroJob,
  Language,
  AdsConfig,
  TaskProofEntry,
  TaskProofImage
} from '../types';
import {
  sanitizeExternalHttpUrl,
  checkTransactionIdAlreadyUsed,
  normalizeTransactionId
} from '../firebase';
import {
  resolveJobProofItems,
  compressProofImageFile,
  MAX_PROOF_IMAGES_COUNT
} from '../utils/proofHelpers';
import { playSound } from '../utils/audio';

export interface SubmittedProofPayload {
  proofText: string;
  proofEntries: TaskProofEntry[];
  proofImages: TaskProofImage[];
}

interface MicroJobsSectionProps {
  jobs: MicroJob[];
  submittedJobStatuses?: Record<string, 'pending' | 'approved' | 'rejected'>;
  onCompleteJob: (job: MicroJob, payload: SubmittedProofPayload) => Promise<void> | void;
  onOpenCreateJob: () => void;
  onShowToast: (msg: string) => void;
  language: Language;
  onClose?: () => void;
  adsConfig?: AdsConfig;
}

export const MicroJobsSection: React.FC<MicroJobsSectionProps> = ({
  jobs,
  submittedJobStatuses = {},
  onCompleteJob,
  onOpenCreateJob,
  onShowToast,
  language,
  onClose,
  adsConfig
}) => {
  const isBn = language === 'bn';
  const activeSmartLinkUrl =
    adsConfig?.adsEnabled && adsConfig?.smartLinkEnabled
      ? sanitizeExternalHttpUrl(adsConfig.smartLinkUrl)
      : '';
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeJob, setActiveJob] = useState<MicroJob | null>(null);
  const [fieldTextValues, setFieldTextValues] = useState<Record<string, string>>({});
  const [fieldImageValues, setFieldImageValues] = useState<
    Record<string, { dataUrl: string; fileName: string; sizeKb: number }>
  >({});
  const [uploadingFieldId, setUploadingFieldId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const [localSubmittedJobIds, setLocalSubmittedJobIds] = useState<string[]>([]);

  const activeProofItems = useMemo(
    () => resolveJobProofItems(activeJob, isBn),
    [activeJob, isBn]
  );

  // Build dynamic filter pills from active jobs while preserving "All Tasks"
  const activeJobs = jobs.filter(j => j.status === 'active');
  const uniqueCategories = Array.from(
    new Set(
      activeJobs
        .map(j => (j.category || j.platform || '').trim())
        .filter(Boolean)
    )
  );
  const categories = [
    { id: 'all', label: isBn ? 'সব কাজ' : 'All Tasks' },
    ...uniqueCategories.map(cat => ({ id: cat, label: cat }))
  ];

  // Only show active approved jobs to users
  const filteredJobs = activeJobs.filter(
    (job) => selectedCategory === 'all' || (job.category || job.platform || '').trim() === selectedCategory
  );

  const getPlatformIcon = (category: string) => {
    const normalized = (category || '').toLowerCase();
    if (normalized.includes('youtube') || normalized.includes('ইউটিউব')) {
      return <Youtube className="w-5 h-5 text-rose-500" />;
    }
    if (normalized.includes('facebook') || normalized.includes('ফেসবুক')) {
      return <Facebook className="w-5 h-5 text-blue-500" />;
    }
    if (normalized.includes('telegram') || normalized.includes('টেলিগ্রাম')) {
      return <Send className="w-5 h-5 text-sky-400" />;
    }
    if (normalized.includes('app') || normalized.includes('অ্যাপ')) {
      return <Smartphone className="w-5 h-5 text-emerald-500" />;
    }
    return <Briefcase className="w-5 h-5 text-cyan-500" />;
  };

  const getSubmissionStatusForJob = (
    jobId: string
  ): 'pending' | 'approved' | 'rejected' | null => {
    if (submittedJobStatuses[jobId]) return submittedJobStatuses[jobId];
    if (localSubmittedJobIds.includes(jobId)) return 'pending';
    return null;
  };

  const handleStartJob = (job: MicroJob) => {
    const existingStatus = getSubmissionStatusForJob(job.id);
    if (existingStatus) {
      playSound('error');
      const dupMsg = isBn
        ? 'আপনি ইতিমধ্যে এই মাইক্রো-জবে প্রুফ জমা দিয়েছেন! একই অ্যাকাউন্ট থেকে দ্বিতীয়বার জমা দেওয়া যাবে না।'
        : 'You have already submitted proof for this micro-job. Duplicate submissions are not allowed.';
      onShowToast(dupMsg);
      return;
    }

    if (job.completedSlots >= job.totalSlots) {
      playSound('error');
      onShowToast(
        isBn
          ? 'এই টাস্কটির সকল স্লট ইতিমধ্যে পূর্ণ ও লক হয়ে গেছে!'
          : 'All slots for this task are already full and locked!'
      );
      return;
    }
    playSound('click');
    setActiveJob(job);
    setFieldTextValues({});
    setFieldImageValues({});
    setUploadingFieldId(null);
    setProofError(null);
  };

  const handleImageProofUpload = async (
    fieldId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const currentImageCount = Object.keys(fieldImageValues).length;
    if (!fieldImageValues[fieldId] && currentImageCount >= MAX_PROOF_IMAGES_COUNT) {
      playSound('error');
      setProofError(
        isBn
          ? `একটি সাবমিশনে সর্বোচ্চ ${MAX_PROOF_IMAGES_COUNT}টি স্ক্রিনশট আপলোড করা যাবে।`
          : `Maximum ${MAX_PROOF_IMAGES_COUNT} screenshots allowed per submission.`
      );
      return;
    }

    setProofError(null);
    setUploadingFieldId(fieldId);
    try {
      const compressedDataUrl = await compressProofImageFile(file);
      const approxKb = Math.max(1, Math.round((compressedDataUrl.length * 0.75) / 1024));
      setFieldImageValues(prev => ({
        ...prev,
        [fieldId]: {
          dataUrl: compressedDataUrl,
          fileName: file.name,
          sizeKb: approxKb
        }
      }));
      playSound('click');
    } catch (err: unknown) {
      playSound('error');
      const msg =
        err instanceof Error && err.message
          ? err.message
          : isBn
            ? 'ছবিটি প্রসেস করতে সমস্যা হয়েছে। অন্য ছবি নির্বাচন করুন।'
            : 'Could not process image. Please try another screenshot.';
      setProofError(msg);
      onShowToast(msg);
    } finally {
      setUploadingFieldId(null);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeJob || isSubmitting || uploadingFieldId) return;

    const existingStatus = getSubmissionStatusForJob(activeJob.id);
    if (existingStatus) {
      playSound('error');
      const dupMsg = isBn
        ? 'আপনি ইতিমধ্যে এই মাইক্রো-জবে প্রুফ জমা দিয়েছেন! একই অ্যাকাউন্ট থেকে দ্বিতীয়বার জমা দেওয়া যাবে না।'
        : 'You have already submitted proof for this micro-job.';
      setProofError(dupMsg);
      onShowToast(dupMsg);
      return;
    }

    if (activeJob.completedSlots >= activeJob.totalSlots) {
      playSound('error');
      const fullMsg = isBn
        ? 'এই টাস্কটির সকল স্লট ইতিমধ্যে পূর্ণ হয়ে গেছে!'
        : 'All slots for this task are already full!';
      setProofError(fullMsg);
      onShowToast(fullMsg);
      return;
    }

    const missingLabels: string[] = [];
    const proofEntries: TaskProofEntry[] = [];
    const proofImages: TaskProofImage[] = [];
    const compiledLines: string[] = [];
    const trxIdsToCheck: string[] = [];

    for (const item of activeProofItems) {
      if (item.type === 'image') {
        const img = fieldImageValues[item.id];
        if (!img?.dataUrl) {
          missingLabels.push(item.label);
        } else {
          proofImages.push({
            label: item.label,
            dataUrl: img.dataUrl
          });
          compiledLines.push(`[${item.label}]: (ছবি সংযুক্ত)`);
        }
      } else if (item.type === 'trxId') {
        const rawVal = (fieldTextValues[item.id] || '').trim();
        const normalized = normalizeTransactionId(rawVal);
        if (!normalized || normalized.length < 4) {
          missingLabels.push(item.label);
        } else {
          trxIdsToCheck.push(normalized);
          proofEntries.push({
            label: item.label,
            type: 'trxId',
            value: normalized
          });
          compiledLines.push(`[TrxId]: ${normalized}`);
        }
      } else {
        const val = (fieldTextValues[item.id] || '').trim();
        if (!val) {
          missingLabels.push(item.label);
        } else {
          proofEntries.push({
            label: item.label,
            type: 'text',
            value: val
          });
          compiledLines.push(`[${item.label}]: ${val}`);
        }
      }
    }

    if (missingLabels.length > 0) {
      playSound('error');
      const errMsg = isBn
        ? `অনুগ্রহ করে প্রয়োজনীয় প্রুভ জমা দিন: ${missingLabels.join(', ')}`
        : `Please provide required proof: ${missingLabels.join(', ')}`;
      setProofError(errMsg);
      onShowToast(errMsg);
      return;
    }

    // Check internal duplicate TrxIDs within the same submission
    if (new Set(trxIdsToCheck).size !== trxIdsToCheck.length) {
      playSound('error');
      const errMsg = isBn
        ? 'একই Transaction ID (TrxID) একাধিকবার দেওয়া যাবে না!'
        : 'Duplicate Transaction ID detected in the same form!';
      setProofError(errMsg);
      onShowToast(errMsg);
      return;
    }

    setProofError(null);
    setIsSubmitting(true);

    try {
      // Client-side pre-check for duplicate TrxIDs across the entire platform
      for (const trx of trxIdsToCheck) {
        const used = await checkTransactionIdAlreadyUsed(trx);
        if (used) {
          playSound('error');
          const dupMsg = isBn
            ? `এই Transaction ID (${trx}) ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে নতুন ও সঠিক TrxID দিন।`
            : `Transaction ID (${trx}) has already been used!`;
          setProofError(dupMsg);
          onShowToast(dupMsg);
          return;
        }
      }

      const finalProofText = compiledLines.join('\n').slice(0, 980) || 'Proof Submitted';
      const submittedJob = activeJob;
      await onCompleteJob(submittedJob, {
        proofText: finalProofText,
        proofEntries,
        proofImages
      });
      setLocalSubmittedJobIds(prev => (prev.includes(submittedJob.id) ? prev : [...prev, submittedJob.id]));
      setActiveJob(null);
      playSound('success');
    } catch (err: unknown) {
      playSound('error');
      const msg =
        err instanceof Error && err.message
          ? err.message
          : isBn
            ? 'প্রুফ জমা দিতে সমস্যা হয়েছে!'
            : 'Failed to submit proof!';
      setProofError(msg);
      onShowToast(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="jobs" className="w-full max-w-full overflow-x-clip pb-6 relative bg-slate-50/50 dark:bg-slate-900/40">
      {/* Sticky Sub-View Top Bar with Always-Visible Close (×) Button */}
      {onClose && (
        <div className="sticky top-[calc(60px+env(safe-area-inset-top,0px))] z-40 w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
              {isBn ? 'মাইক্রো-জব তালিকা' : 'Micro Jobs Board'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              playSound('click');
              onClose();
            }}
            className="w-11 h-11 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-2xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0"
            aria-label="হোম ড্যাশবোর্ডে ফিরে যান"
            title={isBn ? 'হোমে ফিরে যান (×)' : 'Close & Return Home (×)'}
          >
            &times;
          </button>
        </div>
      )}

      <div className="w-full px-3.5 pt-5">
        {/* Section Header */}
        <div className="flex flex-col gap-3 mb-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 text-xs font-bold uppercase tracking-wider mb-2">
              <Briefcase className="w-3.5 h-3.5" />
              {isBn ? 'মাইক্রো-জব ও সহজ কাজ' : 'Micro Jobs & Instant Tasks'}
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {isBn ? 'ছোট ছোট কাজ করে প্রতিদিন আয়' : 'Earn Daily with Simple Micro Tasks'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {isBn
                ? 'ইউটিউব, ফেসবুক ও টেলিগ্রাম টাস্ক সম্পূর্ণ করে প্রতি কাজে ১০-৫০৳ আয় করুন অথবা নিজের কাজ পোস্ট করুন।'
                : 'Complete verified social tasks for ৳10-৳50 each, or post your own tasks!'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start">
            <button
              onClick={() => {
                playSound('click');
                onOpenCreateJob();
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md flex items-center gap-2 cursor-pointer transition-all"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{isBn ? 'কাজ পোস্ট করুন (Create Job)' : 'Post a Job'}</span>
            </button>
          </div>
        </div>

        {/* Categories Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-4 mb-6">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => {
                playSound('click');
                setSelectedCategory(cat.id);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/20'
                  : 'glass-card text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Jobs Grid or Clean Empty State */}
        {filteredJobs.length === 0 ? (
          <div className="text-center py-16 sm:py-20 px-5 bg-white/70 dark:bg-slate-900/70 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm max-w-xl mx-auto space-y-4">
            <div className="w-16 h-16 rounded-3xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 text-cyan-600 dark:text-cyan-400 flex items-center justify-center mx-auto shadow-inner">
              <Briefcase className="w-8 h-8" />
            </div>
            <div>
              <h3 className="font-extrabold text-xl text-slate-900 dark:text-white">
                {isBn ? 'বর্তমানে কোনো মাইক্রো-টাস্ক নেই' : 'No Micro-Tasks Available'}
              </h3>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-md mx-auto mt-2 leading-relaxed">
                {isBn
                  ? 'নতুন টাস্ক অ্যাডমিন বা মেম্বার কর্তৃক পোস্ট করা হলে এখানে সরাসরি প্রদর্শিত হবে। আপনি চাইলে নিজেও নতুন মাইক্রো-জব পোস্ট করতে পারেন!'
                  : 'New tasks will appear here as soon as they are added. You can also post your own task!'}
              </p>
            </div>
            <button
              onClick={() => {
                playSound('click');
                onOpenCreateJob();
              }}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white font-bold text-sm sm:text-base shadow-md shadow-cyan-600/20 cursor-pointer transition-all inline-flex items-center gap-2"
            >
              <Briefcase className="w-4 h-4" />
              <span>{isBn ? 'নতুন মাইক্রো-জব পোস্ট করুন +' : 'Post a New Task +'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 items-stretch">
            {filteredJobs.map((job) => {
              const subStatus = getSubmissionStatusForJob(job.id);
              const isDone = subStatus !== null;
              const isSlotsFull = job.completedSlots >= job.totalSlots;
              const progressPercent = Math.min(100, Math.round((job.completedSlots / job.totalSlots) * 100));

              return (
                <div
                  key={job.id}
                  className={`glass-card p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between ${
                    isDone
                      ? 'border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/20'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-cyan-500/50 hover:shadow-lg'
                  }`}
                >
                  <div>
                    {/* Platform & Reward Badge */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          {getPlatformIcon(job.category)}
                        </div>
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-300 truncate">
                          {job.platform}
                        </span>
                        {job.isUserGenerated && (
                          <span className="text-xs px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold shrink-0">
                            User Job
                          </span>
                        )}
                      </div>

                      {/* Reward Badge */}
                      <div className="px-3 py-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-extrabold text-sm shadow-sm flex items-center gap-1 shrink-0 tabular-nums">
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>{isBn ? `রিওয়ার্ড: ৳${job.reward}` : `Reward: ৳${job.reward}`}</span>
                      </div>
                    </div>

                    {/* Title */}
                    <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
                      {job.title}
                    </h3>

                    {/* Time & Slots Info */}
                    <div className="mt-4 flex items-center justify-between text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-cyan-500" />
                        <span>{isBn ? `সময়: ${job.estimatedTime}` : `Time: ${job.estimatedTime}`}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-slate-400" />
                        <span>{job.completedSlots}/{job.totalSlots} {isBn ? 'সম্পন্ন' : 'done'}</span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-2.5 w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 rounded-full"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Button */}
                  <div className="mt-5 pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
                    {isDone ? (
                      <div
                        className={`w-full py-2.5 px-3 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 ${
                          subStatus === 'approved'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : subStatus === 'rejected'
                              ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                              : 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {subStatus === 'approved'
                            ? isBn
                              ? 'ইতিমধ্যে অনুমোদিত ও পেইড'
                              : 'Already Approved & Paid'
                            : subStatus === 'rejected'
                              ? isBn
                                ? 'ইতিমধ্যে জমা হয়েছে (প্রত্যাখ্যাত)'
                                : 'Already Submitted (Rejected)'
                              : isBn
                                ? 'ইতিমধ্যে জমা দিয়েছেন (যাচাই চলছে)'
                                : 'Already Submitted (Pending Review)'}
                        </span>
                      </div>
                    ) : isSlotsFull ? (
                      <div className="w-full py-2.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-sm font-bold flex items-center justify-center gap-1.5 cursor-not-allowed">
                        <Lock className="w-4 h-4 text-amber-500" />
                        <span>{isBn ? 'স্লট পূর্ণ (লকড)' : 'Slots Full (Locked)'}</span>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleStartJob(job)}
                        className="w-full py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-sm shadow-md shadow-cyan-600/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Briefcase className="w-4 h-4" />
                        <span>{isBn ? 'কাজ শুরু করুন ও প্রমাণ দিন' : 'Start Task & Submit Proof'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* POLICY-SAFE SPONSORED SMART LINK SLOT (Below Micro-Jobs list) */}
        {activeSmartLinkUrl && (
          <div className="mt-6 p-4 rounded-2xl border border-amber-300/80 dark:border-amber-700/60 bg-white/90 dark:bg-slate-900/80 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                {isBn ? 'Sponsored / বিজ্ঞাপন' : 'Sponsored / Advertisement'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isBn ? 'পার্টনার লিংক' : 'Partner Offer'}
              </span>
            </div>
            <a
              href={activeSmartLinkUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={() => playSound('click')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-xs sm:text-sm shadow-sm flex items-center justify-between gap-2 transition-all cursor-pointer"
            >
              <span className="truncate">
                {isBn ? 'স্পন্সরড পার্টনার ভিজিট (Explore Partner Offer)' : 'Explore Sponsored Partner Offer'}
              </span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </div>
        )}

        {/* Task Submission Modal */}
        {activeJob && (
          <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] px-3 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
            <div className="relative my-auto w-full max-w-[436px] max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px))] flex flex-col bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 shrink-0 gap-2">
                <div className="flex items-center gap-2">
                  {getPlatformIcon(activeJob.category)}
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      {activeJob.platform} {isBn ? 'মাইক্রো-জব' : 'Task'}
                    </h3>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                      {isBn ? `রিওয়ার্ড: ৳${activeJob.reward} BDT` : `Reward: ৳${activeJob.reward} BDT`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { playSound('click'); setActiveJob(null); }}
                  className="w-10 h-10 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-2xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0"
                  aria-label="বন্ধ করুন"
                  title={isBn ? 'বন্ধ করুন (×)' : 'Close (×)'}
                >
                  &times;
                </button>
              </div>

              <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto">
                <h4 className="font-bold text-base text-slate-900 dark:text-white">
                  {activeJob.title}
                </h4>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <h5 className="font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 uppercase mb-2">
                    {isBn ? 'কাজের নিয়মাবলী (Steps to follow):' : 'Instructions:'}
                  </h5>
                  <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    {activeJob.instructions.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-cyan-100 dark:bg-cyan-900 text-cyan-700 dark:text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <a
                  href={activeJob.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => playSound('click')}
                  className="w-full py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-sm flex items-center justify-center gap-2 border border-slate-300 dark:border-slate-700 transition-colors"
                >
                  <span>{isBn ? 'কাজ করার পেজ বা চ্যানেল ওপেন করুন' : 'Open Target Link'}</span>
                  <ExternalLink className="w-4 h-4 text-cyan-500" />
                </a>

                {/* Dynamic Intelligent Proof Submission Form */}
                <form onSubmit={handleSubmitProof} className="space-y-3.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {isBn ? 'প্রয়োজনীয় প্রুভ জমা দিন' : 'Submit Required Proofs'}
                    </h5>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isBn
                        ? 'নিচের প্রতিটি নির্ধারিত প্রমাণ সঠিকভাবে পূরণ করে জমা দিন।'
                        : 'Complete each requested proof field below accurately.'}
                    </p>
                  </div>

                  {activeProofItems.map((item) => {
                    if (item.type === 'image') {
                      const uploaded = fieldImageValues[item.id];
                      const isUploadingThis = uploadingFieldId === item.id;
                      return (
                        <div key={item.id} className="space-y-1.5">
                          <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
                            {item.label} *
                          </label>

                          {uploaded ? (
                            <div className="p-2.5 rounded-2xl border border-cyan-400/70 dark:border-cyan-700 bg-cyan-50/40 dark:bg-slate-800/70 space-y-2">
                              <img
                                src={uploaded.dataUrl}
                                alt={item.label}
                                className="w-full max-h-56 rounded-xl object-contain bg-slate-950/80 border border-slate-200 dark:border-slate-700"
                              />
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-1.5 min-w-0 text-slate-700 dark:text-slate-200">
                                  <ImageIcon className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                                  <span className="truncate font-semibold">{uploaded.fileName}</span>
                                  <span className="text-[10px] text-slate-500 shrink-0 font-mono">
                                    ({uploaded.sizeKb} KB)
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <label className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-[11px] cursor-pointer hover:opacity-90">
                                    {isBn ? 'পরিবর্তন' : 'Change'}
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => handleImageProofUpload(item.id, e)}
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      playSound('click');
                                      setFieldImageValues(prev => {
                                        const next = { ...prev };
                                        delete next[item.id];
                                        return next;
                                      });
                                    }}
                                    className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 cursor-pointer"
                                    aria-label="ছবি মুছুন"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed border-cyan-400/80 dark:border-cyan-700 bg-cyan-50/40 dark:bg-slate-800/40 hover:bg-cyan-50 dark:hover:bg-slate-800 cursor-pointer text-center transition-colors">
                              <div className="w-10 h-10 rounded-xl bg-cyan-100 dark:bg-cyan-950/80 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                                <Upload className="w-5 h-5" />
                              </div>
                              <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                                {isUploadingThis
                                  ? isBn
                                    ? 'ছবি প্রসেস হচ্ছে...'
                                    : 'Processing image...'
                                  : isBn
                                    ? 'ক্লিক করে স্কিনশট ছবি আপলোড করুন'
                                    : 'Click to upload screenshot image'}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                JPG, PNG, WEBP
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={isUploadingThis}
                                className="hidden"
                                onChange={(e) => handleImageProofUpload(item.id, e)}
                              />
                            </label>
                          )}
                        </div>
                      );
                    }

                    if (item.type === 'trxId') {
                      return (
                        <div key={item.id} className="space-y-1.5">
                          <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
                            {item.label} *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder={isBn ? 'আপনার ইউনিক Transaction ID (TrxID) লিখুন...' : 'Enter unique Transaction ID (TrxID)...'}
                            value={fieldTextValues[item.id] || ''}
                            onChange={(e) => {
                              setFieldTextValues(prev => ({ ...prev, [item.id]: e.target.value }));
                              if (proofError) setProofError(null);
                            }}
                            className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono uppercase rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500"
                          />
                        </div>
                      );
                    }

                    return (
                      <div key={item.id} className="space-y-1.5">
                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
                          {item.label} *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder=""
                          value={fieldTextValues[item.id] || ''}
                          onChange={(e) => {
                            setFieldTextValues(prev => ({ ...prev, [item.id]: e.target.value }));
                            if (proofError) setProofError(null);
                          }}
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                    );
                  })}

                  {proofError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs sm:text-sm text-rose-600 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{proofError}</span>
                    </div>
                  )}

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveJob(null)}
                      className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {isBn ? 'বাতিল' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || Boolean(uploadingFieldId)}
                      className="flex-[2] py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-sm shadow-md shadow-cyan-600/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isSubmitting ? (
                        <span>{isBn ? 'যাচাই হচ্ছে...' : 'Submitting...'}</span>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isBn ? 'প্রুফ জমা দিন' : 'Submit Proof'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
