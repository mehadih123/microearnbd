import { QuizQuestion } from '../types';

/**
 * Authentic, culturally rich Bengali Question Bank for MicroEarn BD.
 * Covers Bangladesh History, Liberation War, Science, Geography, Sports, General Knowledge, and Literature.
 */
const BANGLA_STATIC_QUESTIONS: Omit<QuizQuestion, 'id'>[] = [
  {
    question: 'বাংলাদেশের রাজধানীর নাম কী?',
    options: ['ঢাকা', 'চট্টগ্রাম', 'খুলনা', 'রাজশাহী'],
    correctIndex: 0,
    category: 'সাধারণ জ্ঞান',
    explanation: 'বাংলাদেশের রাজধানী ঢাকা।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় পাখি কোনটি?',
    options: ['কাক', 'দোয়েল', 'ময়না', 'কবুতর'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'দোয়েল বাংলাদেশের জাতীয় পাখি।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় ফুল কোনটি?',
    options: ['গোলাপ', 'শাপলা', 'বেলি', 'জবা'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'সাদা শাপলা বাংলাদেশের জাতীয় ফুল।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় ফল কোনটি?',
    options: ['আম', 'কাঁঠাল', 'লিচু', 'কলা'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'কাঁঠাল বাংলাদেশের জাতীয় ফল।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় পশু কোনটি?',
    options: ['সিংহ', 'রয়েল বেঙ্গল টাইগার', 'হাতি', 'হরিণ'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'রয়েল বেঙ্গল টাইগার বাংলাদেশের জাতীয় পশু।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় মাছ কোনটি?',
    options: ['রুই', 'ইলিশ', 'কাতলা', 'পাঙাশ'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'ইলিশ বাংলাদেশের জাতীয় মাছ।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় কবি কে?',
    options: ['রবীন্দ্রনাথ ঠাকুর', 'কাজী নজরুল ইসলাম', 'জসীম উদ্দীন', 'জীবনানন্দ দাশ'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'কাজী নজরুল ইসলাম বাংলাদেশের জাতীয় কবি।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের স্বাধীনতা দিবস কোনটি?',
    options: ['২৬ মার্চ', '১৬ ডিসেম্বর', '২১ ফেব্রুয়ারি', '১৪ এপ্রিল'],
    correctIndex: 0,
    category: 'বাংলাদেশ',
    explanation: '২৬ মার্চ বাংলাদেশের স্বাধীনতা দিবস।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের বিজয় দিবস কোন তারিখে?',
    options: ['২৬ মার্চ', '১৬ ডিসেম্বর', '৭ মার্চ', '১ মে'],
    correctIndex: 1,
    category: 'বাংলাদেশ',
    explanation: '১৬ ডিসেম্বর বাংলাদেশের বিজয় দিবস।',
    reward: 20
  },
  {
    question: 'আন্তর্জাতিক মাতৃভাষা দিবস কোন তারিখে?',
    options: ['২১ ফেব্রুয়ারি', '৭ মার্চ', '২৬ মার্চ', '১ জানুয়ারি'],
    correctIndex: 0,
    category: 'বাংলাদেশ',
    explanation: '২১ ফেব্রুয়ারি আন্তর্জাতিক মাতৃভাষা দিবস।',
    reward: 20
  },
  {
    question: 'এক সপ্তাহে মোট কত দিন?',
    options: ['৫ দিন', '৬ দিন', '৭ দিন', '৮ দিন'],
    correctIndex: 2,
    category: 'সহজ হিসাব',
    explanation: 'এক সপ্তাহে ৭ দিন থাকে।',
    reward: 20
  },
  {
    question: 'এক বছরে মোট কত মাস?',
    options: ['১০ মাস', '১২ মাস', '১৪ মাস', '১১ মাস'],
    correctIndex: 1,
    category: 'সহজ হিসাব',
    explanation: 'এক বছরে ১২ মাস থাকে।',
    reward: 20
  },
  {
    question: 'এক দিনে মোট কত ঘণ্টা?',
    options: ['১২ ঘণ্টা', '২০ ঘণ্টা', '২৪ ঘণ্টা', '৩০ ঘণ্টা'],
    correctIndex: 2,
    category: 'সহজ হিসাব',
    explanation: 'এক দিনে ২৪ ঘণ্টা থাকে।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের জাতীয় সংগীতের রচয়িতা কে?',
    options: ['কাজী নজরুল ইসলাম', 'রবীন্দ্রনাথ ঠাকুর', 'মাইকেল মধুসূদন', 'জসীম উদ্দীন'],
    correctIndex: 1,
    category: 'বাংলাদেশ',
    explanation: 'রবীন্দ্রনাথ ঠাকুর "আমার সোনার বাংলা" রচনা করেন।',
    reward: 20
  },
  {
    question: 'পৃথিবীর সবচেয়ে বড় ম্যানগ্রোভ বন কোনটি?',
    options: ['সুন্দরবন', 'লাউয়াছড়া', 'ভাওয়াল বন', 'রাতারগুল'],
    correctIndex: 0,
    category: 'প্রকৃতি',
    explanation: 'সুন্দরবন বিশ্বের বৃহত্তম ম্যানগ্রোভ বন।',
    reward: 20
  },
  {
    question: 'সূর্য কোন দিক থেকে ওঠে?',
    options: ['পশ্চিম', 'পূর্ব', 'উত্তর', 'দক্ষিণ'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'সূর্য পূর্ব দিক থেকে ওঠে।',
    reward: 20
  },
  {
    question: 'পানির রাসায়নিক সংকেত কোনটি?',
    options: ['H2O', 'CO2', 'O2', 'NaCl'],
    correctIndex: 0,
    category: 'বিজ্ঞান',
    explanation: 'পানির সংকেত হলো H2O।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের মুদ্রার নাম কী?',
    options: ['রুপি', 'টাকা', 'ডলার', 'রিয়াল'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'বাংলাদেশের মুদ্রার নাম টাকা।',
    reward: 20
  },
  {
    question: 'আমাদের জাতীয় পতাকার রং কী কী?',
    options: ['লাল ও সাদা', 'সবুজ ও লাল', 'নীল ও সাদা', 'সবুজ ও হলুদ'],
    correctIndex: 1,
    category: 'বাংলাদেশ',
    explanation: 'বাংলাদেশের জাতীয় পতাকার রং সবুজ ও লাল।',
    reward: 20
  },
  {
    question: 'সবচেয়ে দ্রুতগামী স্থলচর প্রাণী কোনটি?',
    options: ['সিংহ', 'চিতাবাঘ', 'ঘোড়া', 'হরিণ'],
    correctIndex: 1,
    category: 'প্রকৃতি',
    explanation: 'চিতাবাঘ সবচেয়ে দ্রুত দৌড়াতে পারে।',
    reward: 20
  },
  {
    question: 'বিশ্বের বৃহত্তম মহাসাগর কোনটি?',
    options: ['প্রশান্ত মহাসাগর', 'আটলান্টিক মহাসাগর', 'ভারত মহাসাগর', 'উত্তর মহাসাগর'],
    correctIndex: 0,
    category: 'সাধারণ জ্ঞান',
    explanation: 'প্রশান্ত মহাসাগর পৃথিবীর সবচেয়ে বড় মহাসাগর।',
    reward: 20
  },
  {
    question: 'বাংলাদেশের কেন্দ্রীয় ব্যাংকের নাম কী?',
    options: ['সোনালী ব্যাংক', 'বাংলাদেশ ব্যাংক', 'জনতা ব্যাংক', 'রূপালী ব্যাংক'],
    correctIndex: 1,
    category: 'বাংলাদেশ',
    explanation: 'বাংলাদেশ ব্যাংক দেশের কেন্দ্রীয় ব্যাংক।',
    reward: 20
  },
  {
    question: 'সূর্যোদয়ের দেশ বলা হয় কোন দেশকে?',
    options: ['চীন', 'জাপান', 'ভারত', 'কোরিয়া'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'জাপানকে সূর্যোদয়ের দেশ বলা হয়।',
    reward: 20
  },
  {
    question: 'ইংরেজি বর্ণমালায় মোট কতটি অক্ষর আছে?',
    options: ['২৪টি', '২৫টি', '২৬টি', '২৮টি'],
    correctIndex: 2,
    category: 'সাধারণ জ্ঞান',
    explanation: 'ইংরেজি বর্ণমালায় মোট ২৬টি অক্ষর আছে।',
    reward: 20
  },
  {
    question: 'এক ঘন্টায় কত মিনিট?',
    options: ['৩০ মিনিট', '৪৫ মিনিট', '৬০ মিনিট', '৯০ মিনিট'],
    correctIndex: 2,
    category: 'সহজ হিসাব',
    explanation: 'এক ঘণ্টায় ৬০ মিনিট থাকে।',
    reward: 20
  },
  {
    question: 'একটি ত্রিভুজের কয়টি বাহু থাকে?',
    options: ['২টি', '৩টি', '৪টি', '৫টি'],
    correctIndex: 1,
    category: 'সহজ হিসাব',
    explanation: 'একটি ত্রিভুজের ৩টি বাহু থাকে।',
    reward: 20
  },
  {
    question: 'কম্পিউটারের মস্তিষ্ক কাকে বলা হয়?',
    options: ['RAM', 'CPU', 'মাউস', 'কিবোর্ড'],
    correctIndex: 1,
    category: 'বিজ্ঞান',
    explanation: 'CPU হলো কম্পিউটারের প্রধান প্রসেসর বা মস্তিষ্ক।',
    reward: 20
  },
  {
    question: 'পরিষ্কার দিনে আকাশের রং কী?',
    options: ['লাল', 'নীল', 'সবুজ', 'হলুদ'],
    correctIndex: 1,
    category: 'সাধারণ জ্ঞান',
    explanation: 'পরিষ্কার দিনে আকাশের রং নীল দেখায়।',
    reward: 20
  }
];

function generateEasyQuizQuestion(seed: number): QuizQuestion {
  if (seed % 2 === 0) {
    const a = Math.floor(2 + Math.random() * 14);
    const b = Math.floor(2 + Math.random() * 14);
    const correct = a + b;
    const wrongSet = new Set<number>();
    const offsets = [2, 3, -2, 4, -1, 5];
    let idx = 0;
    while (wrongSet.size < 3) {
      const candidate = correct + offsets[idx++ % offsets.length];
      if (candidate > 0 && candidate !== correct) wrongSet.add(candidate);
    }
    const options = shuffleArray([correct, ...Array.from(wrongSet)]).map(String);
    return {
      id: `easy-math-${Date.now()}-${seed}`,
      question: `সহজ যোগ: ${a} + ${b} = কত?`,
      options,
      correctIndex: options.indexOf(String(correct)),
      category: 'সহজ হিসাব',
      explanation: `${a} + ${b} = ${correct}`,
      reward: 20
    };
  }

  const capitals = [
    { country: 'বাংলাদেশ', cap: 'ঢাকা' },
    { country: 'ভারত', cap: 'নয়াদিল্লি' },
    { country: 'জাপান', cap: 'টোকিও' },
    { country: 'সৌদি আরব', cap: 'রিয়াদ' },
    { country: 'মালয়েশিয়া', cap: 'কুয়ালালামপুর' },
    { country: 'যুক্তরাজ্য', cap: 'লন্ডন' }
  ];
  const item = capitals[Math.floor(Math.random() * capitals.length)];
  const pool = ['বেইজিং', 'মস্কো', 'কায়রো', 'প্যারিস', 'রোম'].filter(c => c !== item.cap);
  const options = shuffleArray([item.cap, ...pool.slice(0, 3)]);
  return {
    id: `easy-cap-${Date.now()}-${seed}`,
    question: `${item.country}-এর রাজধানীর নাম কী?`,
    options,
    correctIndex: options.indexOf(item.cap),
    category: 'সাধারণ জ্ঞান',
    explanation: `${item.country}-এর রাজধানী ${item.cap}।`,
    reward: 20
  };
}

function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function fetchQuizQuestions(
  _endpointOverride?: string,
  _signal?: AbortSignal
): Promise<QuizQuestion[]> {
  const shuffledStatic = shuffleArray(BANGLA_STATIC_QUESTIONS).map((q, idx) => ({
    ...q,
    id: `bn-quiz-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`
  }));

  const extraQuestions: QuizQuestion[] = [];
  for (let i = 0; i < 6; i++) {
    extraQuestions.push(generateEasyQuizQuestion(i + 1));
  }

  return shuffleArray([...shuffledStatic, ...extraQuestions]);
}
