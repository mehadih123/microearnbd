import React, { useState } from 'react';
import {
  ShoppingBag,
  Search,
  Copy,
  Check,
  Star,
  Sparkles,
  Truck,
  ShieldCheck,
  Eye,
  Download,
  AlertTriangle,
  Heart
} from 'lucide-react';
import { Product, Language } from '../types';
import { playSound } from '../utils/audio';

interface ProductsSectionProps {
  products: Product[];
  onSelectProductForOrder: (product: Product) => void;
  onShowToast: (msg: string) => void;
  language?: Language;
  onClose?: () => void;
  favoriteIds?: string[];
  onToggleFavorite?: (product: Product) => void;
  favoritesOnly?: boolean;
  onBrowseAll?: () => void;
}

export const ProductsSection: React.FC<ProductsSectionProps> = ({
  products,
  onSelectProductForOrder,
  onShowToast,
  language = 'bn',
  onClose,
  favoriteIds = [],
  onToggleFavorite,
  favoritesOnly = false,
  onBrowseAll
}) => {
  const isBn = language === 'bn';
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'commission' | 'price_low' | 'popularity'>('commission');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  const favoriteSet = new Set(favoriteIds);

  // Unified Filtering & Sorting (No Category Separation)
  const filteredProducts = products
    .filter((item) => {
      if (favoritesOnly && !favoriteSet.has(item.id)) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(query) ||
          item.titleEn.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'commission') return b.commission - a.commission;
      if (sortBy === 'price_low') return a.customerPrice - b.customerPrice;
      if (sortBy === 'popularity') return (b.soldCount ?? 0) - (a.soldCount ?? 0);
      return 0;
    });

  const handleCopyPost = (product: Product) => {
    playSound('coin');
    const template = `🔥 ${isBn ? product.title : product.titleEn}
💰 ${isBn ? 'দাম' : 'Price'}: ৳${product.customerPrice}
✅ ${isBn ? 'বৈশিষ্ট্যসমূহ' : 'Features'}:
${product.features.map(f => `• ${f}`).join('\n')}

🚚 ${isBn ? 'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে টাকা দিন)।' : 'Cash on Delivery across Bangladesh.'}
📦 ${isBn ? 'অর্ডার করতে ইনবক্স করুন বা আপনার নাম, ঠিকানা ও মোবাইল নম্বর দিন!' : 'Send Name, Address & Phone to order!'}`;

    navigator.clipboard.writeText(template);
    setCopiedId(product.id);
    onShowToast(
      isBn
        ? `'${product.titleEn}' পণ্যের বিবরণ ক্লিপবোর্ডে কপি হয়েছে!`
        : `Product post details copied to clipboard!`
    );
    setTimeout(() => setCopiedId(null), 2500);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2500);
  };

  const handleDownloadProductImage = async (
    product: Product,
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    const imgSrc = (product.image || '').trim();
    if (!imgSrc) {
      playSound('error');
      onShowToast(isBn ? 'এই পণ্যের কোনো ছবি পাওয়া যায়নি।' : 'No image found for this product.');
      return;
    }

    playSound('click');
    setDownloadingId(product.id);

    const safeBaseName =
      (product.titleEn || product.id || 'product')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || product.id;

    try {
      // 1. Handle Data URL (uploaded base64 image) cleanly via Blob
      if (imgSrc.startsWith('data:image/')) {
        const res = await fetch(imgSrc);
        const blob = await res.blob();
        const ext = blob.type.includes('png')
          ? 'png'
          : blob.type.includes('webp')
            ? 'webp'
            : 'jpg';
        triggerBlobDownload(blob, `microearn-${safeBaseName}.${ext}`);
      } else {
        // 2. Try CORS fetch -> Blob for instant save to device/gallery
        let downloaded = false;
        try {
          const response = await fetch(imgSrc, { mode: 'cors' });
          if (response.ok) {
            const blob = await response.blob();
            if (blob.size > 0) {
              const ext = blob.type.includes('png')
                ? 'png'
                : blob.type.includes('webp')
                  ? 'webp'
                  : 'jpg';
              triggerBlobDownload(blob, `microearn-${safeBaseName}.${ext}`);
              downloaded = true;
            }
          }
        } catch {
          // Proceed to canvas/anchor fallbacks
        }

        // 3. Canvas crossOrigin fallback
        if (!downloaded) {
          downloaded = await new Promise<boolean>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || 800;
                canvas.height = img.naturalHeight || 800;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                  resolve(false);
                  return;
                }
                ctx.drawImage(img, 0, 0);
                canvas.toBlob(
                  (blob) => {
                    if (blob) {
                      triggerBlobDownload(blob, `microearn-${safeBaseName}.jpg`);
                      resolve(true);
                    } else {
                      resolve(false);
                    }
                  },
                  'image/jpeg',
                  0.92
                );
              } catch {
                resolve(false);
              }
            };
            img.onerror = () => resolve(false);
            img.src = imgSrc;
          });
        }

        // 4. Final direct download anchor fallback (no window.open)
        if (!downloaded) {
          const link = document.createElement('a');
          link.href = imgSrc;
          link.download = `microearn-${safeBaseName}.jpg`;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      }

      playSound('coin');
      setDownloadedId(product.id);
      onShowToast(
        isBn
          ? `'${product.title}' পণ্যের ছবি ডাউনলোড শুরু হয়েছে!`
          : `Downloading image for '${product.titleEn}'...`
      );
      setTimeout(() => {
        setDownloadedId(prev => (prev === product.id ? null : prev));
      }, 2200);
    } catch {
      playSound('error');
      onShowToast(
        isBn
          ? 'ছবিটি সরাসরি ডাউনলোড করা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।'
          : 'Could not download product image. Please try again.'
      );
    } finally {
      setDownloadingId(prev => (prev === product.id ? null : prev));
    }
  };

  return (
    <section id="products" className="w-full max-w-full overflow-x-clip pb-6 relative">
      {/* Sticky Sub-View Top Bar with Always-Visible Close (×) Button */}
      {onClose && (
        <div className="sticky top-[calc(60px+env(safe-area-inset-top,0px))] z-40 w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {favoritesOnly ? (
              <Heart className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0" />
            ) : (
              <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
              {favoritesOnly
                ? isBn ? 'মাই ফেভারিট' : 'My Favorites'
                : isBn ? 'রিসেলিং পণ্য শপ' : 'Reselling Store'}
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

      <div className="w-full px-3.5 pt-4">
        {/* Section Header */}
        <div className="flex flex-col gap-2.5 mb-4">
          <div>
            <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
              favoritesOnly
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
            }`}>
              {favoritesOnly ? (
                <Heart className="w-3.5 h-3.5 fill-current" />
              ) : (
                <ShoppingBag className="w-3.5 h-3.5" />
              )}
              {favoritesOnly
                ? isBn ? 'আপনার সেভকৃত পণ্যসমূহ' : 'Your Saved Products'
                : isBn ? 'রিসেলিং হাব ও হাই কমিশন' : 'Reseller Hub & High Commission'}
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {favoritesOnly
                ? isBn ? 'মাই ফেভারিট পণ্য' : 'My Favorite Products'
                : isBn ? 'ট্রেন্ডিং পণ্য ও নিশ্চিত কমিশন' : 'Trending Products & Verified Commission'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {favoritesOnly
                ? isBn
                  ? 'এখানে শুধুমাত্র আপনার অ্যাকাউন্টে সেভ করা প্রিয় পণ্যগুলো দেখানো হচ্ছে। যেকোনো সময় হার্ট আইকনে ক্লিক করে যোগ বা বাদ দিতে পারবেন।'
                  : 'Only products saved to your personal account appear here. Tap the heart icon anytime to add or remove items.'
                : isBn
                  ? 'ছবি ডাউনলোড ও বিবরণ কপি করে ফেসবুক, হোয়াটসঅ্যাপ বা টিকটকে শেয়ার করুন। প্রতিটি সফল অর্ডারে ২০০-৫০০৳ প্রফিট পান!'
                  : 'Download product photos & copy details to share on social media. Earn ৳200-৳500 per order!'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl self-start">
            <Truck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>{isBn ? 'সারা দেশে ক্যাশ অন ডেলিভারি সার্ভিস উপলব্ধ' : 'Cash on Delivery Nationwide'}</span>
          </div>

          {/* Clean & Prominent Reselling Delivery-Charge & Return Rule Notice */}
          <div className="p-3 rounded-2xl bg-amber-50/95 dark:bg-amber-950/35 border border-amber-300/90 dark:border-amber-700/60 flex items-start gap-2.5 shadow-sm">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed text-amber-950 dark:text-amber-100">
              <strong className="font-extrabold text-amber-900 dark:text-amber-300">
                {isBn ? 'ডেলিভারি ও রিটার্ন নীতিমালা: ' : 'Delivery & Return Notice: '}
              </strong>
              <span>
                {isBn
                  ? 'কাস্টমার অর্ডারকৃত পণ্য গ্রহণ না করলে ডেলিভারি চার্জ পরিশোধ করে পণ্যটি অবশ্যই রিটার্ন করতে হবে। আর যদি ডেলিভারি চার্জ পরিশোধ না করা হয়, তবে আমাদের ওয়েবসাইট থেকে যে ইউজার/রিসেলার অর্ডারটি প্লেস করেছেন তাকেই উক্ত ডেলিভারি চার্জ বহন করতে হবে।'
                  : 'If a customer refuses/does not receive an ordered product, it must be returned with the delivery charge paid. If unpaid, the user/reseller who placed the order will be responsible for covering that delivery charge.'}
              </span>
            </div>
          </div>
        </div>

        {/* Unified Search and Sort Bar */}
        <div className="glass-card p-3 rounded-2xl mb-4 flex flex-col gap-2.5 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {isBn ? `মোট পণ্য: ${filteredProducts.length} টি` : `Total Products: ${filteredProducts.length}`}
            </span>
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-col min-[380px]:flex-row flex-1 sm:flex-initial items-stretch min-[380px]:items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={isBn ? 'পণ্য খুঁজুন...' : 'Search products...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="relative shrink-0">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'commission' | 'price_low' | 'popularity')}
                className="w-full min-[380px]:w-auto min-h-[38px] px-2.5 py-1.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer font-medium"
              >
                <option value="commission">{isBn ? 'কমিশন (সর্বোচ্চ)' : 'Highest Commission'}</option>
                <option value="popularity">{isBn ? 'জনপ্রিয়তা' : 'Popularity'}</option>
                <option value="price_low">{isBn ? 'দাম (কম-বেশি)' : 'Price: Low to High'}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Compact Products Grid or Empty Inventory State */}
        {filteredProducts.length === 0 ? (
          <div className="text-center py-14 px-5 glass-panel rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 space-y-3.5 max-w-2xl mx-auto animate-in fade-in">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto shadow-inner ${
              favoritesOnly
                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-500 dark:text-rose-400'
                : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400'
            }`}>
              {favoritesOnly ? <Heart className="w-7 h-7" /> : <ShoppingBag className="w-7 h-7" />}
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {favoritesOnly
                  ? isBn ? 'এখনো কোনো প্রিয় পণ্য সেভ করা হয়নি' : 'No Favorite Products Yet'
                  : isBn ? 'বর্তমানে কোনো পণ্য তালিকায় নেই' : 'No Products Available in Store'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {favoritesOnly
                  ? isBn
                    ? 'রিসেলিং শপে যেকোনো পণ্যের হার্ট (♥) আইকনে ট্যাপ করলে সেটি আপনার ব্যক্তিগত ফেভারিট তালিকায় সেভ হয়ে যাবে।'
                    : 'Tap the heart icon on any product in the Reselling store to save it to your personal favorites.'
                  : isBn
                    ? 'স্টোরটি সম্পূর্ণ ফাঁকা শুরু হয়েছে। এডমিন প্যানেল থেকে বাংলা নাম, ইংরেজি নাম, হোলসেল মূল্য ও রিসেলার কমিশনসহ পণ্য যুক্ত করা হলে এখানে লাইভ প্রদর্শিত হবে।'
                    : 'The product inventory starts empty. Products added via the Admin Panel with wholesale price and reseller commission will appear here.'}
              </p>
            </div>
            <div className="pt-1">
              {favoritesOnly && onBrowseAll ? (
                <button
                  type="button"
                  onClick={() => {
                    playSound('click');
                    onBrowseAll();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer transition-colors"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{isBn ? 'রিসেলিং পণ্য ব্রাউজ করুন' : 'Browse Products'}</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>অর্ডার করার সাথে সাথে এস্ক্রো কমিশন ট্র্যাকিং সক্রিয় হবে</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {filteredProducts.map((product) => {
              const isCopied = copiedId === product.id;
              const isDownloading = downloadingId === product.id;
              const isDownloaded = downloadedId === product.id;
              const isFavorited = favoriteSet.has(product.id);

              return (
                <div
                  key={product.id}
                  className="glass-card rounded-2xl overflow-hidden border border-slate-200/85 dark:border-slate-800/85 hover:border-emerald-500/50 hover:shadow-lg transition-all duration-200 flex flex-col group min-w-0"
                >
                  {/* Compact Image Container with Always-Accessible Download & Quick View Buttons */}
                  <div className="relative h-28 sm:h-32 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-7 h-7 text-slate-300 dark:text-slate-600" />
                    <img
                      src={product.image}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />

                    {/* Compact Commission Badge */}
                    <div className="absolute top-1.5 left-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-2 py-0.5 rounded-lg text-[10px] font-black shadow-md flex items-center gap-0.5 border border-white/20 tabular-nums">
                      <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                      <span>{isBn ? `লাভ ৳${product.commission}` : `+৳${product.commission}`}</span>
                    </div>

                    {/* Favorite Heart Toggle Button (Per-User Saved) */}
                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playSound('click');
                          onToggleFavorite(product);
                        }}
                        className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-lg shadow-md flex items-center justify-center border transition-all cursor-pointer active:scale-90 ${
                          isFavorited
                            ? 'bg-rose-500 border-rose-400 text-white'
                            : 'bg-white/95 dark:bg-slate-900/95 border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:text-rose-500'
                        }`}
                        title={
                          isFavorited
                            ? isBn ? 'ফেভারিট থেকে সরান' : 'Remove from Favorites'
                            : isBn ? 'ফেভারিটে যোগ করুন' : 'Add to Favorites'
                        }
                        aria-label={
                          isFavorited
                            ? isBn ? 'ফেভারিট থেকে সরান' : 'Remove from Favorites'
                            : isBn ? 'ফেভারিটে যোগ করুন' : 'Add to Favorites'
                        }
                      >
                        <Heart className={`w-3.5 h-3.5 ${isFavorited ? 'fill-current' : ''}`} />
                      </button>
                    )}

                    {/* Product Image Download Button (Always Visible) */}
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={(e) => handleDownloadProductImage(product, e)}
                      className={`absolute bottom-1.5 left-1.5 px-2 py-1 rounded-lg text-[10px] font-bold shadow-md border backdrop-blur-sm flex items-center gap-1 cursor-pointer transition-all ${
                        isDownloaded
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-slate-950/80 hover:bg-emerald-600 text-white border-white/25'
                      } disabled:opacity-60`}
                      title={isBn ? 'পণ্যের ছবি ডাউনলোড করুন' : 'Download product image'}
                      aria-label={isBn ? 'পণ্যের ছবি ডাউনলোড করুন' : 'Download product image'}
                    >
                      {isDownloaded ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Download className="w-3 h-3 shrink-0" />
                      )}
                      <span>
                        {isDownloading
                          ? isBn
                            ? 'সেভ...'
                            : 'Save...'
                          : isDownloaded
                            ? isBn
                              ? 'সেভড'
                              : 'Saved'
                            : isBn
                              ? 'ছবি সেভ'
                              : 'Save'}
                      </span>
                    </button>

                    {/* Compact Quick View Button */}
                    <button
                      type="button"
                      onClick={() => setQuickViewProduct(product)}
                      className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-lg bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-white shadow-md hover:scale-105 transition-transform cursor-pointer flex items-center justify-center border border-slate-200/70 dark:border-slate-700"
                      title={isBn ? 'বিস্তারিত দেখুন' : 'Quick View'}
                      aria-label={isBn ? 'বিস্তারিত দেখুন' : 'Quick View'}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Compact Card Content */}
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2 min-w-0">
                    <div className="space-y-1.5">
                      {/* Supplier & Rating */}
                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 gap-1">
                        <span className="flex items-center gap-0.5 font-medium text-emerald-600 dark:text-emerald-400 truncate">
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          <span className="truncate">{product.supplier || 'MicroEarn'}</span>
                        </span>
                        <span className="flex items-center gap-0.5 text-amber-500 font-bold tabular-nums shrink-0">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          {product.rating || 4.9}
                        </span>
                      </div>

                      {/* Title */}
                      <h3 className="font-bold text-xs text-slate-900 dark:text-white line-clamp-2 leading-snug group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                        {isBn ? product.title : product.titleEn}
                      </h3>

                      {/* Compact Price & Delivery */}
                      <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80 space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">
                            {isBn ? 'মূল্য:' : 'Price:'}
                          </span>
                          <span className="font-extrabold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                            ৳{product.customerPrice}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 gap-1">
                          <span>{isBn ? 'ডেলিভারি:' : 'Delivery:'}</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums truncate">
                            ৳{product.deliveryChargeInside ?? 60}/{product.deliveryChargeOutside ?? 120}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons (NO Affiliate Links) */}
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click');
                          onSelectProductForOrder(product);
                        }}
                        className="w-full min-h-[34px] py-1.5 px-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-[11px] shadow-sm flex items-center justify-center gap-1 transition-all cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {isBn ? 'অর্ডার করুন' : 'Order Now'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyPost(product)}
                        className={`w-full min-h-[30px] py-1 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                          isCopied
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>{isBn ? 'কপি হয়েছে' : 'Copied'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3 shrink-0" />
                            <span>{isBn ? 'বিবরণ কপি' : 'Copy Post'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick View Modal */}
        {quickViewProduct && (
          <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] px-3 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto">
            <div className="relative my-auto w-full max-w-[420px] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px))] overflow-y-auto">
              <div className="flex justify-between items-center mb-3">
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                  {quickViewProduct.supplier}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playSound('click');
                    setQuickViewProduct(null);
                  }}
                  className="w-9 h-9 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-100 border-2 border-rose-200 dark:border-slate-700 font-black text-xl leading-none flex items-center justify-center transition-all cursor-pointer shadow-sm shrink-0"
                  aria-label="বন্ধ করুন"
                  title={isBn ? 'বন্ধ করুন (×)' : 'Close (×)'}
                >
                  &times;
                </button>
              </div>

              <div className="relative h-44 rounded-2xl mb-3.5 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
                <ShoppingBag className="w-10 h-10 text-slate-300 dark:text-slate-600" />
                <img
                  src={quickViewProduct.image}
                  alt={quickViewProduct.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click');
                      onToggleFavorite(quickViewProduct);
                    }}
                    className={`absolute top-2.5 right-2.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-lg border backdrop-blur-sm flex items-center gap-1.5 cursor-pointer transition-all ${
                      favoriteSet.has(quickViewProduct.id)
                        ? 'bg-rose-500 border-rose-400 text-white'
                        : 'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-rose-500'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${favoriteSet.has(quickViewProduct.id) ? 'fill-current' : ''}`} />
                    <span>
                      {favoriteSet.has(quickViewProduct.id)
                        ? isBn ? 'ফেভারিটে আছে' : 'Saved'
                        : isBn ? 'ফেভারিট' : 'Favorite'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={downloadingId === quickViewProduct.id}
                  onClick={() => handleDownloadProductImage(quickViewProduct)}
                  className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-emerald-600 text-white text-xs font-bold shadow-lg border border-white/25 backdrop-blur-sm flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isBn ? 'ছবি ডাউনলোড' : 'Download Image'}</span>
                </button>
              </div>

              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {isBn ? quickViewProduct.title : quickViewProduct.titleEn}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                {quickViewProduct.description}
              </p>

              <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span>{isBn ? 'বিক্রয় মূল্য:' : 'Price:'} <strong className="text-emerald-600 dark:text-emerald-400">৳{quickViewProduct.customerPrice}</strong></span>
                <span>{isBn ? 'আপনার কমিশন:' : 'Commission:'} <strong className="text-emerald-600 dark:text-emerald-400">৳{quickViewProduct.commission}</strong></span>
              </div>

              <div className="mt-3">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                  {isBn ? 'প্রধান ফিচারসমূহ:' : 'Key Features:'}
                </h4>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {quickViewProduct.features.map((f, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const prod = quickViewProduct;
                    setQuickViewProduct(null);
                    onSelectProductForOrder(prod);
                  }}
                  className="flex-1 min-h-[40px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md cursor-pointer"
                >
                  {isBn ? 'অর্ডার ফর্ম খুলুন' : 'Open Order Form'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyPost(quickViewProduct)}
                  className="min-h-[40px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  {isBn ? 'বিবরণ কপি' : 'Copy Post'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
