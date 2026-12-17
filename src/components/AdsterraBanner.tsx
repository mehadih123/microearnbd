import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AdsConfig, Language, TaskAdSlotKey } from '../types';
import { DEFAULT_ADS_CONFIG, subscribeAdsConfig } from '../firebase';

export type BannerPlacement = 'top320x50' | 'bottom300x250' | 'all';

interface AdsterraBannerProps {
  adsConfig?: AdsConfig;
  language?: Language;
  placement?: BannerPlacement;
}

export function useLiveAdsConfig(providedConfig?: AdsConfig): AdsConfig {
  const [liveConfig, setLiveConfig] = useState<AdsConfig>(providedConfig ?? DEFAULT_ADS_CONFIG);

  useEffect(() => {
    if (providedConfig) {
      setLiveConfig(providedConfig);
      return;
    }
    const unsub = subscribeAdsConfig(nextConfig => {
      setLiveConfig(nextConfig);
    });
    return () => unsub();
  }, [providedConfig]);

  return providedConfig ?? liveConfig;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class AdRenderErrorBoundary extends Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.warn('Safe ad container caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function normalizeSmartQuotesInScript(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
}

function normalizeAdSnippet(
  rawCode: string,
  slotWidth: number,
  slotHeight: number
): string {
  const trimmed = normalizeSmartQuotesInScript(rawCode.trim());
  if (!trimmed) return '';

  const unwrappedKey = trimmed.replace(/^["'`]|["'`]$/g, '').trim();

  // Case 1: Admin pasted a plain 32-char Adsterra hex key (e.g. "a1b2c3...")
  if (/^[a-fA-F0-9]{32}$/.test(unwrappedKey)) {
    return `<script type="text/javascript">
  window.atOptions = {
    'key' : ${JSON.stringify(unwrappedKey)},
    'format' : 'iframe',
    'height' : ${slotHeight},
    'width' : ${slotWidth},
    'params' : {}
  };
</script>
<script type="text/javascript" src="https://www.highperformanceformat.com/${unwrappedKey}/invoke.js"></script>`;
  }

  // Case 2: Admin pasted a direct script URL (https://... or //...)
  if (/^(https?:)?\/\/[^\s<>"]+$/i.test(trimmed)) {
    const safeUrl = (trimmed.startsWith('//') ? `https:${trimmed}` : trimmed.replace(/^http:\/\//i, 'https://'));
    const keyMatch = safeUrl.match(/\/([a-fA-F0-9]{32})\/invoke\.js(?:[?#]|$)/i);
    if (keyMatch) {
      return `<script type="text/javascript">
  window.atOptions = {
    'key' : ${JSON.stringify(keyMatch[1])},
    'format' : 'iframe',
    'height' : ${slotHeight},
    'width' : ${slotWidth},
    'params' : {}
  };
</script>
<script type="text/javascript" src="${safeUrl.replace(/"/g, '&quot;')}"></script>`;
    }
    return `<script type="text/javascript" src="${safeUrl.replace(/"/g, '&quot;')}"></script>`;
  }

  // Case 3: Admin pasted raw JS (e.g. atOptions = {...}) without <script> wrapper
  if (!/<[a-z][\s\S]*>/i.test(trimmed) && /\batOptions\b|document\.write/i.test(trimmed)) {
    const normalizedJs = trimmed.replace(/\b(?:const|let|var)\s+atOptions\b/g, 'window.atOptions');
    const embeddedKeyMatch = normalizedJs.match(/['"]key['"]\s*:\s*['"]([a-fA-F0-9]{32})['"]/i);
    const hasInvoke = /invoke\.js/i.test(normalizedJs);
    if (embeddedKeyMatch && !hasInvoke) {
      return `<script type="text/javascript">\n${normalizedJs}\n</script>\n<script type="text/javascript" src="https://www.highperformanceformat.com/${embeddedKeyMatch[1]}/invoke.js"></script>`;
    }
    return `<script type="text/javascript">\n${normalizedJs}\n</script>`;
  }

  // Case 4: Standard HTML/script snippet — normalize protocol-relative // and http:// script URLs to https://
  let html = trimmed
    .replace(/(<script\b[^>]*\bsrc\s*=\s*["'])\/\/([^"']+["'])/gi, '$1https://$2')
    .replace(/(<script\b[^>]*\bsrc\s*=\s*["'])http:\/\/([^"']+["'])/gi, '$1https://$2')
    .replace(/\b(?:const|let|var)\s+atOptions\b/g, 'window.atOptions');

  // Adsterra invoke.js relies on synchronous document.write when paired with atOptions
  if (/\batOptions\b/i.test(html) && !/\bcontainer-[a-f0-9]+\b/i.test(html)) {
    html = html.replace(/(<script\b[^>]*?)\s+(?:async|defer)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '$1');
  }

  return html;
}

function getSafePublicOriginReferrer(): string {
  try {
    if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
      return `${window.location.origin}/`;
    }
  } catch {
    // Ignore window access issues
  }
  return '';
}

function buildSandboxedAdDocument(
  rawCode: string,
  frameId: string,
  slotWidth: number,
  slotHeight: number
): string {
  const normalizedCode = normalizeAdSnippet(rawCode, slotWidth, slotHeight);
  const safeParentOriginReferrer = getSafePublicOriginReferrer();
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent !important;
        width: 100%;
        text-align: center;
        overflow: hidden;
        font-family: system-ui, -apple-system, sans-serif;
      }
      #ad-root {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        width: 100%;
        max-width: ${slotWidth}px;
        min-height: ${slotHeight}px;
        margin: 0 auto;
        text-align: center;
        background: transparent;
      }
      img, iframe {
        max-width: 100% !important;
        border: 0;
      }
    </style>
    <script>
      (function () {
        function createMemStorage() {
          var store = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
            setItem: function (k, v) { store[String(k)] = String(v); },
            removeItem: function (k) { delete store[String(k)]; },
            clear: function () { store = {}; },
            key: function (i) { var keys = Object.keys(store); return keys[i] || null; },
            get length() { return Object.keys(store).length; }
          };
        }
        try {
          var memLocal = createMemStorage();
          var memSession = createMemStorage();
          Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return memLocal; } });
          Object.defineProperty(window, 'sessionStorage', { configurable: true, get: function () { return memSession; } });
        } catch (e) {}
        try {
          var memCookie = '';
          Object.defineProperty(document, 'cookie', {
            configurable: true,
            get: function () { return memCookie; },
            set: function (v) { memCookie = String(v || ''); }
          });
        } catch (e) {}
        try {
          var fallbackRef = ${JSON.stringify(safeParentOriginReferrer)};
          if (!document.referrer && fallbackRef) {
            Object.defineProperty(document, 'referrer', {
              configurable: true,
              get: function () { return fallbackRef; }
            });
          }
        } catch (e) {}
      })();
      window.__adScriptFailed = false;
      window.onerror = function() { return true; };
      window.addEventListener('error', function(e) {
        if (e && e.target && e.target.tagName === 'SCRIPT') {
          window.__adScriptFailed = true;
        }
      }, true);
      window.addEventListener('unhandledrejection', function(e) { e.preventDefault(); });
    </script>
  </head>
  <body>
    <div id="ad-root">${normalizedCode}</div>
    <script id="microearn-ad-probe">
      (function () {
        var FRAME_ID = ${JSON.stringify(frameId)};

        function isVisibleNode(node, minW, minH) {
          if (!node || typeof node.getBoundingClientRect !== 'function') return false;
          var style = window.getComputedStyle ? window.getComputedStyle(node) : null;
          if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) {
            return false;
          }
          var rect = node.getBoundingClientRect();
          return rect.width >= minW && rect.height >= minH;
        }

        function detectAdContent() {
          var root = document.getElementById('ad-root');
          var scope = document.body || root;
          if (!scope) return false;

          var imgs = scope.querySelectorAll('img');
          for (var i = 0; i < imgs.length; i++) {
            var img = imgs[i];
            if (img.complete && img.naturalWidth >= 24 && img.naturalHeight >= 20) {
              return true;
            }
          }

          var frames = scope.querySelectorAll('iframe');
          for (var f = 0; f < frames.length; f++) {
            var fr = frames[f];
            if (isVisibleNode(fr, 24, 20)) {
              return true;
            }
          }

          var richMedia = scope.querySelectorAll('svg, canvas, video, object, embed');
          for (var m = 0; m < richMedia.length; m++) {
            if (isVisibleNode(richMedia[m], 24, 20)) {
              return true;
            }
          }

          var containers = scope.querySelectorAll('a, ins, div, span');
          for (var j = 0; j < containers.length; j++) {
            var el = containers[j];
            if (el.id === 'ad-root' || el.id === 'microearn-ad-probe') continue;
            var txt = (el.innerText || '').trim();
            var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
            var hasBgImg = cs && cs.backgroundImage && cs.backgroundImage !== 'none';
            if ((txt.length > 0 || hasBgImg) && isVisibleNode(el, 24, 16)) {
              return true;
            }
          }

          return false;
        }

        function measureHeight() {
          var root = document.getElementById('ad-root');
          var body = document.body;
          var candidates = [
            root ? root.scrollHeight : 0,
            root ? Math.ceil(root.getBoundingClientRect().height) : 0,
            body ? body.scrollHeight : 0
          ];

          var framesAndImages = body ? body.querySelectorAll('iframe, img, ins, canvas') : [];
          for (var i = 0; i < framesAndImages.length; i++) {
            var rect = framesAndImages[i].getBoundingClientRect();
            if (rect.height >= 20) {
              candidates.push(Math.ceil(rect.height));
            }
          }

          var maxH = 0;
          for (var k = 0; k < candidates.length; k++) {
            if (candidates[k] > maxH) maxH = candidates[k];
          }
          return maxH;
        }

        function postState() {
          try {
            var hasContent = detectAdContent();
            var h = measureHeight();
            parent.postMessage(
              {
                type: 'MICROEARN_AD_STATUS',
                id: FRAME_ID,
                hasContent: hasContent,
                height: h
              },
              '*'
            );
          } catch (e) {}
        }

        window.addEventListener('load', postState);
        document.addEventListener('load', postState, true);
        window.addEventListener('message', function (e) {
          if (e && e.data && e.data.type === 'MICROEARN_AD_PING' && e.data.id === FRAME_ID) {
            postState();
          }
        });
        setTimeout(postState, 150);
        setTimeout(postState, 500);
        setTimeout(postState, 1200);
        setTimeout(postState, 2500);
        setTimeout(postState, 4500);
        setTimeout(postState, 7200);
        setTimeout(postState, 10500);

        if (typeof MutationObserver !== 'undefined' && document.body) {
          try {
            new MutationObserver(postState).observe(document.body, {
              childList: true,
              subtree: true,
              attributes: true
            });
          } catch (e) {}
        }

        if (typeof ResizeObserver !== 'undefined' && document.body) {
          try {
            new ResizeObserver(postState).observe(document.body);
          } catch (e) {}
        }
      })();
    </script>
  </body>
</html>`;
}

type AdRenderPhase = 'loading' | 'loaded' | 'collapsing' | 'hidden';

interface BannerUnitConfig {
  key: string;
  code: string;
  initialWidth: number;
  initialHeight: number;
  maxHeight: number;
  containerClass: string;
}

// Isolated data:text/html iframes always hold an opaque cross-origin relative to the parent app;
// including allow-same-origin preserves the third-party origin for nested banner <iframe> creatives
// (320x50 / 300x250) so their own cookies/storage don't throw SecurityError while parent remains unreachable.
const AD_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation';

const AdsterraBannerUnit: React.FC<{
  unitKey: string;
  code: string;
  isBn: boolean;
  initialWidth: number;
  initialHeight: number;
  maxHeight?: number;
  containerClass?: string;
  configTimestamp?: number;
}> = ({
  unitKey,
  code,
  isBn,
  initialWidth,
  initialHeight,
  maxHeight = 680,
  containerClass = 'max-w-[360px] sm:max-w-full',
  configTimestamp
}) => {
  const trimmedCode = code.trim();
  const shouldRender = trimmedCode.length > 0;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState<number>(initialHeight);
  const [phase, setPhase] = useState<AdRenderPhase>(shouldRender ? 'loading' : 'hidden');
  const [retryCount, setRetryCount] = useState<number>(0);
  const hasContentRef = useRef<boolean>(false);
  const lastConfigTsRef = useRef<number | undefined>(configTimestamp);

  const codeSignature = useMemo(() => {
    let hash = 0;
    for (let i = 0; i < trimmedCode.length; i++) {
      hash = (hash * 31 + trimmedCode.charCodeAt(i)) | 0;
    }
    return `${unitKey}_${trimmedCode.length}_${hash}_${retryCount}`;
  }, [unitKey, trimmedCode, retryCount]);

  const frameId = `ad-slot-${codeSignature}`;

  const frameSrc = useMemo(() => {
    if (!shouldRender) return '';
    const html = buildSandboxedAdDocument(trimmedCode, frameId, initialWidth, initialHeight);
    return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  }, [shouldRender, trimmedCode, frameId, initialWidth, initialHeight]);

  useEffect(() => {
    hasContentRef.current = false;
    setFrameHeight(initialHeight);
    setPhase(shouldRender ? 'loading' : 'hidden');
  }, [codeSignature, shouldRender, initialHeight]);

  useEffect(() => {
    if (!shouldRender || typeof configTimestamp !== 'number') return;
    const prevTs = lastConfigTsRef.current;
    lastConfigTsRef.current = configTimestamp;
    if (
      typeof prevTs === 'number' &&
      configTimestamp - prevTs > 1500 &&
      phase === 'hidden'
    ) {
      hasContentRef.current = false;
      setFrameHeight(initialHeight);
      setPhase('loading');
      setRetryCount(c => c + 1);
    }
  }, [configTimestamp, shouldRender, phase, initialHeight]);

  useEffect(() => {
    if (!shouldRender) return;

    let unmountTimer: ReturnType<typeof setTimeout> | undefined;

    const collapseGracefully = () => {
      if (hasContentRef.current) return;
      setPhase('collapsing');
      unmountTimer = setTimeout(() => {
        setPhase('hidden');
      }, 280);
    };

    const handleMessage = (event: MessageEvent) => {
      try {
        if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
          return;
        }
        const payload = event.data as {
          type?: string;
          id?: string;
          hasContent?: boolean;
          height?: number;
        } | null;

        if (payload && payload.type === 'MICROEARN_AD_STATUS' && payload.id === frameId) {
          if (payload.hasContent) {
            hasContentRef.current = true;
            if (unmountTimer) clearTimeout(unmountTimer);
            setPhase('loaded');
            if (
              typeof payload.height === 'number' &&
              Number.isFinite(payload.height) &&
              payload.height > 0
            ) {
              const clamped = Math.min(maxHeight, Math.max(initialHeight, Math.ceil(payload.height)));
              setFrameHeight(clamped);
            }
          }
        }
      } catch {
        // Ignore cross-frame messaging errors
      }
    };

    window.addEventListener('message', handleMessage);

    // Ping opaque sandbox frame before 12s collapse threshold
    const pingTimer = setTimeout(() => {
      if (hasContentRef.current) return;
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'MICROEARN_AD_PING', id: frameId },
          '*'
        );
      } catch {
        // Ignore cross-frame post errors
      }
    }, 11000);

    // 12-second fallback: collapse smoothly if ad-blocker or zero-fill prevented visible ad content
    const fallbackTimer = setTimeout(collapseGracefully, 12000);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(pingTimer);
      clearTimeout(fallbackTimer);
      if (unmountTimer) clearTimeout(unmountTimer);
    };
  }, [shouldRender, codeSignature, frameId, maxHeight, initialHeight]);

  if (!shouldRender || phase === 'hidden') {
    return null;
  }

  const isLoaded = phase === 'loaded';
  const isCollapsing = phase === 'collapsing';

  return (
    <div
      aria-hidden={isCollapsing}
      className={`w-full flex justify-center transition-all duration-300 ease-out overflow-hidden ${
        isCollapsing ? 'max-h-0 opacity-0 pointer-events-none !m-0' : 'max-h-[760px] opacity-100'
      }`}
    >
      <div
        className={`w-full ${containerClass} rounded-2xl transition-colors duration-300 ${
          isLoaded
            ? 'border border-slate-200/80 dark:border-slate-800/70 bg-white/80 dark:bg-slate-900/40 p-1.5 sm:p-2.5 shadow-xs'
            : 'border border-transparent bg-transparent p-0'
        }`}
      >
        {isLoaded && (
          <div className="flex items-center justify-center pb-1 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100/80 dark:bg-slate-800/50 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isBn ? 'Sponsored / বিজ্ঞাপন' : 'Sponsored / Advertisement'}
            </span>
          </div>
        )}
        <div className="w-full flex justify-center items-center bg-transparent overflow-hidden rounded-xl">
          <iframe
            key={codeSignature}
            ref={iframeRef}
            title="Sponsored Advertisement"
            src={frameSrc}
            sandbox={AD_IFRAME_SANDBOX}
            referrerPolicy="strict-origin-when-cross-origin"
            scrolling="no"
            style={{
              width: `${initialWidth}px`,
              maxWidth: '100%',
              height: `${frameHeight}px`,
              backgroundColor: 'transparent'
            }}
            className="border-0 bg-transparent overflow-hidden block transition-[height] duration-300 ease-out"
          />
        </div>
      </div>
    </div>
  );
};

const AdsterraBannerInner: React.FC<AdsterraBannerProps> = ({
  adsConfig: providedConfig,
  language = 'bn',
  placement = 'all'
}) => {
  const adsConfig = useLiveAdsConfig(providedConfig);
  const isBn = language === 'bn';

  if (!adsConfig.adsEnabled) {
    return null;
  }

  // Backward compatibility: Banner 300x250 falls back to legacy bannerEnabled / bannerCode
  const banner300x250Enabled = adsConfig.banner300x250Enabled ?? adsConfig.bannerEnabled;
  const banner300x250Code = (adsConfig.banner300x250Code ?? adsConfig.bannerCode ?? '').trim();
  const banner320x50Enabled = Boolean(adsConfig.banner320x50Enabled);
  const banner320x50Code = (adsConfig.banner320x50Code || '').trim();

  const activeUnits: BannerUnitConfig[] = [];

  if (placement === 'top320x50') {
    if (banner320x50Enabled && banner320x50Code) {
      activeUnits.push({
        key: 'banner320x50',
        code: banner320x50Code,
        initialWidth: 320,
        initialHeight: 50,
        maxHeight: 90,
        containerClass: 'max-w-[348px]'
      });
    }
  } else if (placement === 'bottom300x250') {
    if (banner300x250Enabled && banner300x250Code) {
      activeUnits.push({
        key: 'banner300x250',
        code: banner300x250Code,
        initialWidth: 300,
        initialHeight: 250,
        maxHeight: 300,
        containerClass: 'max-w-[340px]'
      });
    }
  } else {
    if (banner300x250Enabled && banner300x250Code) {
      activeUnits.push({
        key: 'banner300x250',
        code: banner300x250Code,
        initialWidth: 300,
        initialHeight: 250,
        maxHeight: 300,
        containerClass: 'max-w-[340px]'
      });
    }
    if (adsConfig.banner468x60Enabled && (adsConfig.banner468x60Code || '').trim()) {
      activeUnits.push({
        key: 'banner468x60',
        code: (adsConfig.banner468x60Code || '').trim(),
        initialWidth: 468,
        initialHeight: 60,
        maxHeight: 160,
        containerClass: 'max-w-[520px] sm:max-w-full'
      });
    }
    if (banner320x50Enabled && banner320x50Code) {
      activeUnits.push({
        key: 'banner320x50',
        code: banner320x50Code,
        initialWidth: 320,
        initialHeight: 50,
        maxHeight: 90,
        containerClass: 'max-w-[348px]'
      });
    }
    if (adsConfig.banner728x90Enabled && (adsConfig.banner728x90Code || '').trim()) {
      activeUnits.push({
        key: 'banner728x90',
        code: (adsConfig.banner728x90Code || '').trim(),
        initialWidth: 728,
        initialHeight: 90,
        maxHeight: 180,
        containerClass: 'max-w-full'
      });
    }
    if (adsConfig.banner160x300Enabled && (adsConfig.banner160x300Code || '').trim()) {
      activeUnits.push({
        key: 'banner160x300',
        code: (adsConfig.banner160x300Code || '').trim(),
        initialWidth: 160,
        initialHeight: 300,
        maxHeight: 380,
        containerClass: 'max-w-[260px]'
      });
    }
    if (adsConfig.banner160x600Enabled && (adsConfig.banner160x600Code || '').trim()) {
      activeUnits.push({
        key: 'banner160x600',
        code: (adsConfig.banner160x600Code || '').trim(),
        initialWidth: 160,
        initialHeight: 600,
        maxHeight: 680,
        containerClass: 'max-w-[260px]'
      });
    }
    if (adsConfig.nativeBannerEnabled && (adsConfig.nativeBannerCode || '').trim()) {
      activeUnits.push({
        key: 'nativeBanner',
        code: (adsConfig.nativeBannerCode || '').trim(),
        initialWidth: 468,
        initialHeight: 220,
        maxHeight: 680,
        containerClass: 'max-w-full'
      });
    }
  }

  if (activeUnits.length === 0) {
    return null;
  }

  return (
    <div className="w-full space-y-3 empty:hidden">
      {activeUnits.map(unit => (
        <AdsterraBannerUnit
          key={unit.key}
          unitKey={unit.key}
          code={unit.code}
          isBn={isBn}
          initialWidth={unit.initialWidth}
          initialHeight={unit.initialHeight}
          maxHeight={unit.maxHeight}
          containerClass={unit.containerClass}
          configTimestamp={adsConfig.updatedAtMs}
        />
      ))}
    </div>
  );
};

export const AdsterraBanner: React.FC<AdsterraBannerProps> = props => (
  <AdRenderErrorBoundary>
    <AdsterraBannerInner {...props} />
  </AdRenderErrorBoundary>
);

function mountExecutableAdScript(container: HTMLElement, rawCode: string) {
  container.innerHTML = '';
  const trimmed = rawCode.trim();
  if (!trimmed) return;

  try {
    const template = document.createElement('template');
    template.innerHTML = trimmed;
    const fragment = template.content;
    const scripts = Array.from(fragment.querySelectorAll('script'));

    Array.from(fragment.childNodes)
      .filter(node => !(node instanceof HTMLScriptElement))
      .forEach(node => container.appendChild(node));

    scripts.forEach(oldScript => {
      const scriptEl = document.createElement('script');
      Array.from(oldScript.attributes).forEach(attr => {
        let value = attr.value;
        if (attr.name.toLowerCase() === 'src' && value.startsWith('//')) {
          value = `${window.location.protocol}${value}`;
        }
        scriptEl.setAttribute(attr.name, value);
      });
      if (oldScript.textContent) {
        scriptEl.textContent = oldScript.textContent;
      }
      container.appendChild(scriptEl);
    });
  } catch (err) {
    console.warn('Global ad script mount skipped:', err);
  }
}

const GlobalScriptSlot: React.FC<{ enabled: boolean; code: string; slotName: string }> = ({
  enabled,
  code,
  slotName
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const trimmedCode = code.trim();

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    if (!enabled || !trimmedCode) {
      host.innerHTML = '';
      return;
    }
    mountExecutableAdScript(host, trimmedCode);
    return () => {
      host.innerHTML = '';
    };
  }, [enabled, trimmedCode, slotName]);

  return <div ref={containerRef} data-ad-script-slot={slotName} className="hidden" aria-hidden="true" />;
};

export const AdsterraGlobalScripts: React.FC<{ adsConfig: AdsConfig }> = ({ adsConfig }) => {
  const globalOn = Boolean(adsConfig.adsEnabled);
  return (
    <AdRenderErrorBoundary>
      <GlobalScriptSlot
        slotName="social-bar"
        enabled={globalOn && Boolean(adsConfig.socialBarEnabled)}
        code={adsConfig.socialBarCode || ''}
      />
      <GlobalScriptSlot
        slotName="popunder"
        enabled={globalOn && Boolean(adsConfig.popunderEnabled)}
        code={adsConfig.popunderCode || ''}
      />
    </AdRenderErrorBoundary>
  );
};

export interface ResolvedTaskAdUnit {
  slotKey: TaskAdSlotKey;
  code: string;
  modalWidthClass: string;
  initialWidth: number;
  initialHeight: number;
  maxHeight: number;
}

function getSlotCandidate(
  adsConfig: AdsConfig,
  slotKey: TaskAdSlotKey
): ResolvedTaskAdUnit | null {
  switch (slotKey) {
    case 'banner300x250': {
      const enabled = adsConfig.banner300x250Enabled ?? adsConfig.bannerEnabled;
      const code = (adsConfig.banner300x250Code ?? adsConfig.bannerCode ?? '').trim();
      return enabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[390px]',
            initialWidth: 300,
            initialHeight: 250,
            maxHeight: 360
          }
        : null;
    }
    case 'banner468x60': {
      const code = (adsConfig.banner468x60Code || '').trim();
      return adsConfig.banner468x60Enabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[520px]',
            initialWidth: 468,
            initialHeight: 80,
            maxHeight: 160
          }
        : null;
    }
    case 'banner320x50': {
      const code = (adsConfig.banner320x50Code || '').trim();
      return adsConfig.banner320x50Enabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[380px]',
            initialWidth: 320,
            initialHeight: 70,
            maxHeight: 140
          }
        : null;
    }
    case 'banner728x90': {
      const code = (adsConfig.banner728x90Code || '').trim();
      return adsConfig.banner728x90Enabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[780px]',
            initialWidth: 728,
            initialHeight: 110,
            maxHeight: 180
          }
        : null;
    }
    case 'banner160x300': {
      const code = (adsConfig.banner160x300Code || '').trim();
      return adsConfig.banner160x300Enabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[340px]',
            initialWidth: 160,
            initialHeight: 300,
            maxHeight: 380
          }
        : null;
    }
    case 'banner160x600': {
      const code = (adsConfig.banner160x600Code || '').trim();
      return adsConfig.banner160x600Enabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[340px]',
            initialWidth: 160,
            initialHeight: 420,
            maxHeight: 640
          }
        : null;
    }
    case 'nativeBanner': {
      const code = (adsConfig.nativeBannerCode || '').trim();
      return adsConfig.nativeBannerEnabled && code
        ? {
            slotKey,
            code,
            modalWidthClass: 'max-w-[440px]',
            initialWidth: 400,
            initialHeight: 240,
            maxHeight: 520
          }
        : null;
    }
  }
}

export function resolveTaskSubmissionAdUnit(adsConfig: AdsConfig): ResolvedTaskAdUnit | null {
  if (!adsConfig.adsEnabled) return null;
  const targetSlot: TaskAdSlotKey = adsConfig.taskAdSlot || 'banner300x250';
  const primary = getSlotCandidate(adsConfig, targetSlot);
  if (primary) return primary;

  const fallbackOrder: TaskAdSlotKey[] = [
    'banner300x250',
    'nativeBanner',
    'banner320x50',
    'banner468x60',
    'banner728x90',
    'banner160x300',
    'banner160x600'
  ];
  for (const slot of fallbackOrder) {
    if (slot === targetSlot) continue;
    const candidate = getSlotCandidate(adsConfig, slot);
    if (candidate) return candidate;
  }
  return null;
}

interface TaskSubmissionAdModalProps {
  isOpen: boolean;
  onClose: () => void;
  adsConfig: AdsConfig;
  language?: Language;
  totalAdsToShow?: number;
}

const TaskSubmissionAdModalInner: React.FC<TaskSubmissionAdModalProps> = ({
  isOpen,
  onClose,
  adsConfig,
  language = 'bn',
  totalAdsToShow = 1
}) => {
  const isBn = language === 'bn';
  const unit = useMemo(() => resolveTaskSubmissionAdUnit(adsConfig), [adsConfig]);
  const totalCount = Math.max(1, Math.min(20, Math.floor(totalAdsToShow || 1)));

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hasContentRef = useRef<boolean>(false);
  const [openInstance, setOpenInstance] = useState<number>(0);
  const [currentAdIndex, setCurrentAdIndex] = useState<number>(1);
  const [phase, setPhase] = useState<AdRenderPhase>('loading');
  const [frameHeight, setFrameHeight] = useState<number>(unit?.initialHeight ?? 250);
  const [secondsLeft, setSecondsLeft] = useState<number>(2);

  useEffect(() => {
    if (!isOpen || !unit) return;
    hasContentRef.current = false;
    setCurrentAdIndex(1);
    setOpenInstance(n => n + 1);
    setPhase('loading');
    setFrameHeight(unit.initialHeight);
    setSecondsLeft(2);
  }, [isOpen, unit?.slotKey, unit?.code, unit?.initialHeight]);

  // Brief 2-second grace delay before enabling Close / Continue / Next Ad
  useEffect(() => {
    if (!isOpen || !unit || secondsLeft <= 0) return;
    const timer = setTimeout(() => {
      setSecondsLeft(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [isOpen, unit, secondsLeft]);

  const frameId = unit ? `task-ad-${unit.slotKey}-${openInstance}-n${currentAdIndex}` : 'task-ad-none';

  const frameSrc = useMemo(() => {
    if (!isOpen || !unit) return '';
    const html = buildSandboxedAdDocument(
      unit.code,
      frameId,
      unit.initialWidth,
      unit.initialHeight
    );
    return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  }, [isOpen, unit, frameId]);

  const handleNextOrClose = () => {
    if (secondsLeft > 0) return;
    if (currentAdIndex < totalCount && unit) {
      hasContentRef.current = false;
      setCurrentAdIndex(prev => prev + 1);
      setOpenInstance(n => n + 1);
      setPhase('loading');
      setFrameHeight(unit.initialHeight);
      setSecondsLeft(2);
      return;
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen || !unit) return;

    let closeTimer: ReturnType<typeof setTimeout> | undefined;

    const collapseAndClose = () => {
      if (hasContentRef.current) return;
      if (currentAdIndex < totalCount && unit) {
        hasContentRef.current = false;
        setCurrentAdIndex(prev => prev + 1);
        setOpenInstance(n => n + 1);
        setPhase('loading');
        setFrameHeight(unit.initialHeight);
        setSecondsLeft(2);
        return;
      }
      setPhase('collapsing');
      closeTimer = setTimeout(() => {
        setPhase('hidden');
        onClose();
      }, 240);
    };

    const handleMessage = (event: MessageEvent) => {
      try {
        if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
          return;
        }
        const payload = event.data as {
          type?: string;
          id?: string;
          hasContent?: boolean;
          height?: number;
        } | null;

        if (payload && payload.type === 'MICROEARN_AD_STATUS' && payload.id === frameId) {
          if (payload.hasContent) {
            hasContentRef.current = true;
            if (closeTimer) clearTimeout(closeTimer);
            setPhase('loaded');
            if (
              typeof payload.height === 'number' &&
              Number.isFinite(payload.height) &&
              payload.height > 0
            ) {
              setFrameHeight(Math.min(unit.maxHeight, Math.max(unit.initialHeight, Math.ceil(payload.height))));
            }
          }
        }
      } catch {
        // Ignore cross-frame messaging errors
      }
    };

    window.addEventListener('message', handleMessage);

    // Ping opaque sandbox frame before 5.5s auto-close threshold
    const pingTimer = setTimeout(() => {
      if (hasContentRef.current) return;
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'MICROEARN_AD_PING', id: frameId },
          '*'
        );
      } catch {
        // Ignore cross-frame post errors
      }
    }, 4800);

    // 5.5-second fallback: auto-hide & close smoothly if ad-blocker or zero-fill renders nothing
    const fallbackTimer = setTimeout(collapseAndClose, 5500);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(pingTimer);
      clearTimeout(fallbackTimer);
      if (closeTimer) clearTimeout(closeTimer);
    };
  }, [isOpen, unit, frameId, onClose, currentAdIndex, totalCount]);

  if (!isOpen || !unit || phase === 'hidden') {
    return null;
  }

  const canClose = secondsLeft === 0;
  const isCollapsing = phase === 'collapsing';
  const isLoaded = phase === 'loaded';
  const hasMoreAds = currentAdIndex < totalCount;

  return (
    <div
      className={`fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm transition-opacity duration-200 ${
        isCollapsing ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={isBn ? 'বিজ্ঞাপন' : 'Sponsored Advertisement'}
    >
      <div
        className={`w-full ${unit.modalWidthClass} rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden transition-transform duration-200 ${
          isCollapsing ? 'scale-95' : 'scale-100'
        }`}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-200/70 dark:bg-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {totalCount > 1
              ? isBn
                ? `Sponsored / বিজ্ঞাপন (${currentAdIndex}/${totalCount})`
                : `Sponsored / Ad (${currentAdIndex}/${totalCount})`
              : isBn
                ? 'Sponsored / বিজ্ঞাপন'
                : 'Sponsored / Advertisement'}
          </span>

          <button
            type="button"
            disabled={!canClose}
            onClick={handleNextOrClose}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
              canClose
                ? 'bg-slate-200/80 hover:bg-rose-600 text-slate-700 hover:text-white dark:bg-slate-800 dark:hover:bg-rose-600 dark:text-slate-200 cursor-pointer'
                : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 cursor-not-allowed'
            }`}
            aria-label={isBn ? 'বিজ্ঞাপন বন্ধ করুন' : 'Close Advertisement'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centered Transparent Ad Frame */}
        <div className="p-4 sm:p-5 flex flex-col items-center justify-center bg-transparent">
          {!isLoaded && (
            <p className="text-xs font-medium text-slate-400 dark:text-slate-500 mb-2">
              {isBn ? 'বিজ্ঞাপন লোড হচ্ছে...' : 'Loading sponsored content...'}
            </p>
          )}
          <div className="w-full min-w-[160px] flex items-center justify-center bg-transparent overflow-hidden rounded-2xl">
            <iframe
              key={frameId}
              ref={iframeRef}
              title="Task Sponsored Advertisement"
              src={frameSrc}
              sandbox={AD_IFRAME_SANDBOX}
              referrerPolicy="strict-origin-when-cross-origin"
              scrolling="no"
              style={{
                height: `${frameHeight}px`,
                maxWidth: `${Math.max(unit.initialWidth, 320)}px`,
                backgroundColor: 'transparent'
              }}
              className="w-full max-w-full border-0 bg-transparent overflow-hidden block transition-[height] duration-300 ease-out"
            />
          </div>
        </div>

        {/* Footer Continue / Next / Close Button */}
        <div className="px-4 pb-4 pt-1">
          <button
            type="button"
            disabled={!canClose}
            onClick={handleNextOrClose}
            className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              canClose
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm cursor-pointer'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-wait'
            }`}
          >
            {canClose
              ? hasMoreAds
                ? isBn
                  ? `পরবর্তী বিজ্ঞাপন দেখুন (${currentAdIndex}/${totalCount}) →`
                  : `Next Ad (${currentAdIndex}/${totalCount}) →`
                : isBn
                  ? 'চালিয়ে যান / বন্ধ করুন (Continue)'
                  : 'Continue / Close'
              : isBn
                ? `অপেক্ষা করুন (${secondsLeft} সেকেন্ড)...`
                : `Please wait (${secondsLeft}s)...`}
          </button>
        </div>
      </div>
    </div>
  );
};

export const TaskSubmissionAdModal: React.FC<TaskSubmissionAdModalProps> = props => (
  <AdRenderErrorBoundary>
    <TaskSubmissionAdModalInner {...props} />
  </AdRenderErrorBoundary>
);
