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
    // Fallback if sessionStorage is unavailable
    isAndroidTwa = typeof document !== 'undefined' && document.referrer.includes('android-app://');
  }

  return isStandaloneDisplay || isAndroidTwa;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneOrTwa());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Re-evaluate standalone / Google Play Store Android TWA state on mount
    setIsInstalled(detectStandaloneOrTwa());

    // Detect iOS devices
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      setIsInstalled(detectStandaloneOrTwa());
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      if (detectStandaloneOrTwa()) {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return;
      }
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !isInstalled && !!deferredPrompt,
    isInstalled,
    isIOS,
    install
  };
}
