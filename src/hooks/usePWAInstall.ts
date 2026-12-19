import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const TWA_SESSION_FLAG = 'zuggi_android_twa_mode';

function detectStandaloneOrTwa(): boolean {
  if (typeof window === 'undefined') return false;

  const isStandaloneDisplay =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  let isAndroidTwa = false;
  try {
    if (typeof document !== 'undefined' && document.referrer.includes('android-app://')) {
      isAndroidTwa = true;
      sessionStorage.setItem(TWA_SESSION_FLAG, '1');
    } else if (sessionStorage.getItem(TWA_SESSION_FLAG) === '1') {
      isAndroidTwa = true;
    }
  } catch {
    isAndroidTwa = typeof document !== 'undefined' && document.referrer.includes('android-app://');
  }

  return isStandaloneDisplay || isAndroidTwa;
}

// Share the captured beforeinstallprompt event across route transitions & components
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptSubscribers = new Set<(event: BeforeInstallPromptEvent | null) => void>();
let globalListenersAttached = false;

function notifyPromptSubscribers() {
  promptSubscribers.forEach((cb) => cb(globalDeferredPrompt));
}

function ensureGlobalInstallListeners() {
  if (typeof window === 'undefined' || globalListenersAttached) return;
  globalListenersAttached = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    if (detectStandaloneOrTwa()) {
      globalDeferredPrompt = null;
    } else {
      globalDeferredPrompt = e as BeforeInstallPromptEvent;
    }
    notifyPromptSubscribers();
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    notifyPromptSubscribers();
  });
}

if (typeof window !== 'undefined') {
  ensureGlobalInstallListeners();
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneOrTwa());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    ensureGlobalInstallListeners();
    setIsInstalled(detectStandaloneOrTwa());
    setDeferredPrompt(globalDeferredPrompt);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      const standalone = detectStandaloneOrTwa();
      setIsInstalled(standalone);
      if (standalone) {
        globalDeferredPrompt = null;
        setDeferredPrompt(null);
      }
    };

    const handlePromptUpdate = (event: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
    };

    promptSubscribers.add(handlePromptUpdate);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      promptSubscribers.delete(handlePromptUpdate);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || globalDeferredPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
      notifyPromptSubscribers();
      return true;
    }
    globalDeferredPrompt = null;
    setDeferredPrompt(null);
    notifyPromptSubscribers();
    return false;
  };

  return {
    isInstallable: !isInstalled && !!deferredPrompt,
    isInstalled,
    isIOS,
    install
  };
}
