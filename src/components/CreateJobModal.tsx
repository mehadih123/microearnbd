import React, { useState, useRef } from 'react';
import { 
  X, 
  PlusCircle, 
  CheckCircle2, 
  Smartphone, 
  CreditCard, 
  ShieldCheck, 
  AlertCircle, 
  Sparkles, 
  HelpCircle,
  Clock,
  Users,
  Plus,
  Trash2,
  Image as ImageIcon,
  Type,
  Hash
} from 'lucide-react';
import { MicroJob, MicroJobProofItem, Language } from '../types';
import { checkTransactionIdAlreadyUsed, normalizeTransactionId } from '../firebase';
import {
  detectProofFieldType,
  getProofTypeBadgeLabel,
  MAX_DYNAMIC_PROOFS_COUNT
} from '../utils/proofHelpers';
import { playSound } from '../utils/audio';
import { PLATFORM_RULES } from '../config/platformRules';

interface CreateJobModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitJob: (job: MicroJob) => Promise<void> | void;
  language: Language;
}

export const CreateJobModal: React.FC<CreateJobModalProps> = ({
  isOpen,
  onClose,
  onSubmitJob,
  language
}) => {
  const isBn = language === 'bn';

  const MIN_WORKER_REWARD = PLATFORM_RULES.microJobMinWorkerRewardBdt;

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  
  // Custom instructions start completely empty with clean placeholders
  const [instructionsText, setInstructionsText] = useState('');
  
  // Dynamic Proof Builder rows
  const [dynamicProofs, setDynamicProofs] = useState<Array<{ id: string; label: string }>>([
    { id: 'proof-1', label: '' }
  ]);
  
  // Budget & Worker calculations (Minimum enforced on submit; allow clearing inputs freely)
  const [rewardPerWorkerInput, setRewardPerWorkerInput] = useState<string>('2');
  const [workerCountInput, setWorkerCountInput] = useState<string>('50');
  const [estimatedTime, setEstimatedTime] = useState('২ মিনিট');

  // Payment Verification (Empty initial state)
  const [senderPhone, setSenderPhone] = useState('');
  const [trxId, setTrxId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState('');
  const submitLockRef = useRef(false);

  const parsedReward = Number(rewardPerWorkerInput);
  const parsedWorkers = Number(workerCountInput);
  const rewardPerWorker = rewardPerWorkerInput.trim() !== '' && Number.isFinite(parsedReward) && parsedReward > 0 ? parsedReward : 0;
  const workerCount = workerCountInput.trim() !== '' && Number.isFinite(parsedWorkers) && parsedWorkers > 0 ? Math.floor(parsedWorkers) : 0;

  // Exact integer-paisa calculations synced from PLATFORM_RULES.microJobVerificationFeePercent (20%)
  const feePercent = PLATFORM_RULES.microJobVerificationFeePercent;
  const rewardPaisa = Math.round(rewardPerWorker * 100);
  const workerTotalPaisa = rewardPaisa * workerCount;
  const platformFeePaisa = Math.round((workerTotalPaisa * feePercent) / 100);
  const totalPayablePaisa = workerTotalPaisa + platformFeePaisa;
  const workerTotal = workerTotalPaisa / 100;
  const platformFee = platformFeePaisa / 100;
  const totalPayable = totalPayablePaisa / 100;

  const currentMinReward = MIN_WORKER_REWARD;

  const handleAddProofRow = () => {
    if (dynamicProofs.length >= MAX_DYNAMIC_PROOFS_COUNT) {
      playSound('error');
      setError(
        isBn
          ? `সর্বোচ্চ ${MAX_DYNAMIC_PROOFS_COUNT}টি প্রুফ ফিল্ড যোগ করা যাবে।`
          : `You can add up to ${MAX_DYNAMIC_PROOFS_COUNT} proof fields.`
      );
      return;
    }
    playSound('click');
    setDynamicProofs(prev => [
      ...prev,
      { id: `proof-${Date.now().toString(36)}-${prev.length + 1}`, label: '' }
    ]);
    if (error) setError('');
  };

  const handleRemoveProofRow = (id: string) => {
    playSound('click');
    setDynamicProofs(prev => (prev.length > 1 ? prev.filter(item => item.id !== id) : prev));
  };

  const handleProofLabelChange = (id: string, value: string) => {
    setDynamicProofs(prev => prev.map(item => (item.id === id ? { ...item, label: value } : item)));
    if (error) setError('');
  };

  const buildStructuredProofItems = (): MicroJobProofItem[] =>
    dynamicProofs
      .map((item, idx) => {
        const label = item.label.trim().slice(0, 200);
        if (!label) return null;
        return {
          id: item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `proof-${idx + 1}`,
          label,
          type: detectProofFieldType(label)
        };
      })
      .filter((x): x is MicroJobProofItem => x !== null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || submitLockRef.current) return;
    setError('');

    if (!title.trim()) {
      setError(isBn ? 'কাজের শিরোনাম লিখুন' : 'Enter job title');
      playSound('error');
      return;
    }

    const cleanCategory = category.trim();
    if (!cleanCategory) {
      setError(isBn ? 'কাজের প্ল্যাটফর্ম ও ক্যাটাগরি লিখুন' : 'Enter task platform & category');
      playSound('error');
      return;
    }

    if (!instructionsText.trim()) {
      setError(isBn ? 'কাজের সঠিক নিয়মাবলী (Instructions) লিখুন' : 'Please provide detailed instructions');
      playSound('error');
      return;
    }

    if (!rewardPerWorkerInput.trim() || !Number.isFinite(parsedReward) || rewardPerWorker < currentMinReward) {
      setError(isBn 
        ? `প্রতি ওয়ার্কারের ন্যূনতম রিওয়ার্ড ৳${currentMinReward} BDT হতে হবে` 
        : `Minimum reward per worker is ৳${currentMinReward} BDT`);
      playSound('error');
      return;
    }

    if (!workerCountInput.trim() || !Number.isFinite(parsedWorkers) || workerCount < 10) {
      setError(isBn
        ? 'ন্যূনতম ১০ জন ওয়ার্কার নির্বাচন করুন'
        : 'Minimum 10 workers required');
      playSound('error');
      return;
    }

    const cleanPhone = senderPhone.replace(/\D/g, '');
    if (cleanPhone.length < 11) {
      setError(isBn ? 'সঠিক ১১ ডিজিটের বিকাশ নম্বর দিন' : 'Enter a valid 11-digit bKash number');
      playSound('error');
      return;
    }

    const normalizedTrxId = normalizeTransactionId(trxId);
    if (!normalizedTrxId || normalizedTrxId.length < 6) {
      setError(isBn ? 'সঠিক বিকাশ Transaction ID (TrxID) প্রদান করুন' : 'Provide a valid bKash Transaction ID');
      playSound('error');
      return;
    }

    const structuredProofs = buildStructuredProofItems();
    if (structuredProofs.length === 0) {
      setError(
        isBn
          ? 'অনুগ্রহ করে অন্তত একটি প্রয়োজনীয় প্রুভ ফিল্ড লিখুন (যেমন: কাজের স্ক্রিনশট / ইউজারনেম)।'
          : 'Please add at least one required proof field (e.g. screenshot or username).'
      );
      playSound('error');
      return;
    }

    // Derive legacy proofFields keys for backward compatibility
    const legacyFieldsSet = new Set<'screenshot' | 'username' | 'trxId' | 'comment'>();
    for (const item of structuredProofs) {
      if (item.type === 'image') legacyFieldsSet.add('screenshot');
      else if (item.type === 'trxId') legacyFieldsSet.add('trxId');
      else legacyFieldsSet.add('username');
    }
    const selectedProofFields = Array.from(legacyFieldsSet).slice(0, 4);

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      // Immediate client-side duplicate TrxID check (paired with atomic Firestore transaction lock)
      const isTrxUsed = await checkTransactionIdAlreadyUsed(normalizedTrxId);
      if (isTrxUsed) {
        playSound('error');
        setError(
          isBn
            ? 'এই Transaction ID (TrxID) ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে নতুন ও সঠিক TrxID দিন।'
            : 'This Transaction ID (TrxID) has already been used! Please enter a new unique TrxID.'
        );
        return;
      }

      const instructions = instructionsText
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0);

      const generatedProof = structuredProofs
        .map(p => p.label)
        .join(' + ')
        .slice(0, 240);

      const newJob: MicroJob = {
        id: 'user-job-' + Date.now(),
        title: title.trim(),
        titleEn: title.trim(),
        category: cleanCategory,
        platform: cleanCategory,
        reward: Number(rewardPerWorker),
        estimatedTime,
        completedSlots: 0,
        totalSlots: Number(workerCount),
        instructions: instructions.length > 0 ? instructions : [instructionsText.trim()],
        proofPlaceholder: generatedProof,
        proofFields: selectedProofFields,
        requiredProofs: structuredProofs,
        targetUrl: targetUrl || 'https://youtube.com',
        isUserGenerated: true,
        postedBy: senderPhone,
        senderPhone: senderPhone.trim(),
        paymentTrxId: normalizedTrxId,
        totalBudget: totalPayable,
        status: 'pending_admin_approval',
        createdAt: isBn ? 'আজ, এইমাত্র' : 'Just now'
      };

      await onSubmitJob(newJob);
      setIsSuccess(true);
      playSound('success');
    } catch (err) {
      playSound('error');
      const rawMsg = err instanceof Error ? err.message : '';
      const friendlyMsg =
        rawMsg.includes('Transaction ID') || rawMsg.includes('ইতিমধ্যে') || rawMsg.includes('স্থগিত')
          ? rawMsg
          : isBn
            ? 'জব সাবমিট করা যায়নি! অনুগ্রহ করে নতুন ও সঠিক TrxID দিয়ে আবার চেষ্টা করুন।'
            : 'Could not submit job. Please verify your unique TrxID and try again.';
      setError(friendlyMsg);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] px-3 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="relative my-auto w-full max-w-[436px] max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] flex flex-col bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white truncate">
                {isBn ? 'নতুন মাইক্রো-জব পোস্ট করুন' : 'Post a New Micro Job'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isBn ? 'আপনার চ্যানেল ও পেজ প্রমোট করুন' : 'Promote your channel or page'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { playSound('click'); onClose(); }}
            className="w-10 h-10 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-2xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0"
            aria-label="Close Create Job Modal"
            title="বন্ধ করুন (×)"
          >
            &times;
          </button>
        </div>

        {isSuccess ? (
          /* Success Screen */
          <div className="p-6 text-center space-y-4 flex-1 min-h-0 overflow-y-auto">
            <div className="w-16 h-16 rounded-3xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-10 h-10 animate-bounce" />
            </div>

            <span className="inline-block text-xs sm:text-sm font-bold text-amber-700 dark:text-amber-300">
              {isBn ? 'এডমিন যাচাইয়ের অপেক্ষায় (Pending Admin Verification)' : 'Pending Admin Verification'}
            </span>

            <h4 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {isBn ? 'আপনার জব পোস্ট সফলভাবে গৃহীত হয়েছে!' : 'Job Submitted Successfully!'}
            </h4>

            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
              {isBn 
                ? 'আপনার দেওয়া bKash TrxID এবং পেমেন্ট এডমিন টিম যাচাই করার পর কাজটি স্বয়ংক্রিয়ভাবে লাইভ বোর্ডে প্রকাশিত হবে।'
                : 'Our admin team is verifying your payment TrxID. The task will go live immediately after approval.'}
            </p>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-left max-w-sm mx-auto space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">কাজের নাম:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">মোট ওয়ার্কার:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">{workerCount} জন</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">পরিশোধিত বাজেট:</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">৳{totalPayable.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Transaction ID:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{trxId.toUpperCase()}</span>
              </div>
            </div>

            <button
              onClick={() => { playSound('click'); onClose(); }}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md cursor-pointer transition-all"
            >
              {isBn ? 'ঠিক আছে' : 'Got it'}
            </button>
          </div>
        ) : (
          /* Job Creation Form */
          <form onSubmit={handleSubmit} className="p-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
            
            {/* Job Title & Platform */}
            <div className="grid grid-cols-1 gap-3.5">
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'কাজের শিরোনাম (Job Title) *' : 'Job Title *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isBn ? 'যেমন: ইউটিউব চ্যানেল সাবস্ক্রাইব ও লাইক' : 'e.g. Subscribe to YouTube Channel'}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'প্ল্যাটফর্ম ও ক্যাটাগরি *' : 'Platform & Category *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={isBn ? 'যেকোনো কাজের ধরন লিখুন (যেমন: YouTube, Facebook, Website Visit...)' : 'Enter task type or platform (e.g. YouTube, Website Visit...)'}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 font-semibold">
                  {isBn ? `ন্যূনতম অনুমোদিত রিওয়ার্ড: ৳${currentMinReward} BDT` : `Minimum allowed reward: ৳${currentMinReward} BDT`}
                </p>
              </div>
            </div>

            {/* Target URL */}
            <div>
              <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'টার্গেট লিংক (Target URL) *' : 'Target URL *'}
              </label>
              <input
                type="url"
                required
                placeholder="https://youtube.com/@yourchannel..."
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Custom Instructions */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300">
                  {isBn ? 'কাজের নিয়মাবলী (Custom Instructions) *' : 'Custom Instructions *'}
                </label>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {isBn ? 'ওয়ার্কারদের যা করতে হবে তা লিখুন' : 'Write steps workers must follow'}
                </span>
              </div>
              <textarea
                rows={3}
                required
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
                placeholder={isBn ? "১. উপরের লিংকে ক্লিক করে চ্যানেলে যান\n২. যেকোনো একটি ভিডিও ২ মিনিট দেখুন\n৩. সাবস্ক্রাইব করে বেল বাজান" : "1. Visit the link\n2. Watch video for 2 minutes\n3. Subscribe and like"}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-sans leading-relaxed"
              />
            </div>

            {/* Dynamic Proof Builder */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                    {isBn ? 'প্রয়োজনীয় প্রুভ জমা দিন *' : 'Required Proofs *'}
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {isBn
                      ? 'ওয়ার্কারকে কী প্রমাণ দিতে হবে তা লিখুন — স্ক্রিনশট/ছবি বা টেক্সট ইনপুট স্বয়ংক্রিয়ভাবে যুক্ত হবে।'
                      : 'Add proof prompts — screenshot/image uploads and text inputs are detected automatically.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddProofRow}
                  className="shrink-0 min-h-[34px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 shadow-sm cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isBn ? 'এড প্রুভ' : 'Add Proof'}</span>
                </button>
              </div>

              <div className="space-y-2">
                {dynamicProofs.map((item, idx) => {
                  const detectedType = detectProofFieldType(item.label);
                  const badgeText = getProofTypeBadgeLabel(detectedType, isBn);
                  return (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {isBn ? `প্রুভ #${idx + 1}` : `Proof #${idx + 1}`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              detectedType === 'image'
                                ? 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300'
                                : detectedType === 'trxId'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {detectedType === 'image' ? (
                              <ImageIcon className="w-3 h-3" />
                            ) : detectedType === 'trxId' ? (
                              <Hash className="w-3 h-3" />
                            ) : (
                              <Type className="w-3 h-3" />
                            )}
                            <span>{badgeText}</span>
                          </span>
                          {dynamicProofs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveProofRow(item.id)}
                              className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                              aria-label="প্রুভ মুছুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="text"
                        maxLength={200}
                        value={item.label}
                        onChange={(e) => handleProofLabelChange(item.id, e.target.value)}
                        placeholder={
                          isBn
                            ? idx === 0
                              ? 'যেমন: সাবস্ক্রাইব করার স্ক্রিনশট দিন'
                              : 'যেমন: আপনার ইউজারনেম / প্রোফাইল লিংক'
                            : idx === 0
                              ? 'e.g. Upload screenshot after subscribing'
                              : 'e.g. Your username or profile link'
                        }
                        className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reward & Worker Calculations */}
            <div className="grid grid-cols-1 gap-3.5 p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60">
              <div>
                <label className="block text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                  {isBn ? `ওয়ার্কার রিওয়ার্ড (৳, নূন্যতম ৳${currentMinReward})` : `Worker Reward (Min ৳${currentMinReward})`}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={currentMinReward}
                  step={0.5}
                  value={rewardPerWorkerInput}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setRewardPerWorkerInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bold rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                  {isBn ? 'কতজন ওয়ার্কার প্রয়োজন?' : 'Workers Needed'}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={10}
                  step={5}
                  value={workerCountInput}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setWorkerCountInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-bold rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums"
                />
              </div>
            </div>

            {/* Total Budget Breakdown (20% Verification Fee) */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs sm:text-sm space-y-1.5">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>{isBn ? `ওয়ার্কার খরচ (${workerCount} × ৳${rewardPerWorker.toFixed(2)}):` : `Worker Cost (${workerCount} × ৳${rewardPerWorker.toFixed(2)}):`}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">৳{workerTotal.toFixed(2)} BDT</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>{isBn ? 'প্ল্যাটফর্ম ভেরিফিকেশন ফি (২০%):' : `Platform Verification Fee (${feePercent}%):`}</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">৳{platformFee.toFixed(2)} BDT</span>
              </div>
              <div className="flex justify-between font-black text-slate-900 dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-700 text-sm sm:text-base">
                <span>{isBn ? 'সর্বমোট প্রদেয় বাজেট (Total Payable):' : 'Total Payable:'}</span>
                <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">৳{totalPayable.toFixed(2)} BDT</span>
              </div>
            </div>

            {/* Payment Instructions Section */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-pink-50 to-orange-50 dark:from-pink-950/30 dark:to-orange-950/20 border border-pink-200/80 dark:border-pink-800/60 space-y-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-pink-600" />
                <span className="font-bold text-xs sm:text-sm text-pink-900 dark:text-pink-300 uppercase">
                  {isBn ? 'পেমেন্ট নির্দেশিকা (Payment Instructions)' : 'Payment Instructions'}
                </span>
              </div>

              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed bg-white/70 dark:bg-slate-900/60 p-3 rounded-xl border border-pink-100 dark:border-pink-900/40">
                <p>
                  ১. আপনার বিকাশ অ্যাপ থেকে <strong>Send Money</strong> করুন:
                </p>
                <div className="p-2.5 rounded-xl bg-pink-100/90 dark:bg-pink-950/70 font-mono font-bold text-pink-700 dark:text-pink-300 text-sm flex items-center justify-between border border-pink-200 dark:border-pink-800">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black tracking-wide">01312839525</span>
                    <span className="text-xs font-semibold text-pink-600 dark:text-pink-400">(পার্সোনাল · বিকাশ)</span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  ২. পরিমাণ: <strong>৳{totalPayable.toFixed(2)} BDT</strong> পাঠান এবং ফিরতি এসএমএসের <strong>TrxID</strong> নিচে লিখুন।
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'প্রেরক মোবাইল নম্বর *' : 'Sender Phone *'}
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={11}
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'Transaction ID (TrxID) *' : 'Transaction ID (TrxID) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={trxId}
                    onChange={(e) => setTrxId(e.target.value)}
                    placeholder="e.g. BK7X90124M"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono uppercase text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => { playSound('click'); onClose(); }}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-400 cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <span>{isBn ? 'যাচাই হচ্ছে...' : 'Verifying...'}</span>
                ) : (
                  <>
                    <PlusCircle className="w-4 h-4" />
                    <span>{isBn ? 'পেমেন্ট সম্পন্ন ও সাবমিট' : 'Submit Job'}</span>
                  </>
                )}
              </button>
            </div>

          </form>
        )}

      </div>
    </div>
  );
};
