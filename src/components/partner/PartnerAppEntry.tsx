import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  CheckCircle2,
  KeyRound,
  Share2,
  Headphones,
  Truck,
  IndianRupee
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { navigateSpa } from '../../utils/seo';
import { ZUGGI_ADMIN_WHATSAPP } from '../../constants/whatsapp';
import { BottomSheet } from '../shared/BottomSheet';

interface PartnerAppEntryProps {
  onOpenAuth: (
    role: 'driver',
    method?: 'passcode' | 'otp',
    prefillPhone?: string,
    autoSendOtp?: boolean
  ) => void;
  onOpenInstall?: () => void;
}

export const PartnerAppEntry: React.FC<PartnerAppEntryProps> = ({
  onOpenAuth,
  onOpenInstall
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [mobileInput, setMobileInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [activeNav, setActiveNav] = useState<'home' | 'login' | 'rates' | 'help'>('home');
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const authSectionRef = useRef<HTMLElement | null>(null);

  const helplineUrl = `https://wa.me/${ZUGGI_ADMIN_WHATSAPP}?text=${encodeURIComponent(
    'Hi Zuggi Partner Helpline, I need assistance with Driver / Fleet Partner sign-in or onboarding.'
  )}`;

  const handleInstallClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIosGuide(true);
    } else if (onOpenInstall) {
      onOpenInstall();
    }
  };

  const handlePhoneChange = (val: string) => {
    let digits = val.replace(/\D/g, '');
    if (digits.length > 10 && digits.startsWith('91')) {
      digits = digits.slice(2);
    }
    setMobileInput(digits.slice(0, 10));
    if (inputError) setInputError('');
  };

  const handleGetOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = mobileInput.replace(/\D/g, '').slice(-10);
    if (clean.length !== 10) {
      setInputError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setInputError('');
    onOpenAuth('driver', 'otp', clean, true);
  };

  const handleFocusLogin = () => {
    setActiveNav('login');
    authSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      mobileInputRef.current?.focus();
    }, 180);
  };

  return (
    <div className="w-full min-h-[100dvh] bg-[#F4F6F9] text-[#0F172A] overflow-x-clip flex flex-col">
      {/* Minimal Clean Top Header */}
      <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-slate-100">
        <div className="max-w-lg mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0F172A] overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
              <img
                src="/zuggi-logo.png"
                alt="Zuggi Partner"
                className="w-full h-full object-contain p-1"
              />
            </div>
            <div className="min-w-0">
              <div className="text-base font-extrabold tracking-tight text-[#0F172A] leading-tight truncate">
                Zuggi Partner
              </div>
              <div className="text-[11px] font-medium text-[#64748B] leading-tight truncate">
                Driver &amp; Fleet App
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden xs:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>24x7 Dispatch</span>
            </span>
            {!isInstalled && (
              <button
                type="button"
                onClick={handleInstallClick}
                aria-label="Install Partner App"
                title="Install Partner App"
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#F97316] inline-flex items-center justify-center active:scale-[0.98] transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            <a
              href={helplineUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Partner Helpline"
              className="min-h-[44px] px-3 py-2 rounded-full bg-orange-50 hover:bg-orange-100 text-[#F97316] text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Headphones className="w-3.5 h-3.5 shrink-0" />
              <span>Help</span>
            </a>
          </div>
        </div>
      </header>

      <div className="w-full flex-1 flex flex-col justify-between lg:max-w-lg lg:mx-auto pb-24 md:pb-6">
        {/* HERO ZONE */}
        <section className="flex-1 flex flex-col justify-center px-4 sm:px-6 py-6">
          {/* Hero Copy + Corridors + Trust Chips */}
          <div className="space-y-4 my-auto">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-[#F97316] text-xs font-bold">
              Northeast Commercial Fleet Network
            </span>

            <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight text-[#0F172A] [text-wrap:balance]">
              Direct Loads &amp; Fast Payouts Across Northeast
            </h1>

            <p className="text-sm text-[#64748B] leading-relaxed font-medium">
              Guwahati &bull; Dibrugarh &bull; Silchar &bull; Agartala &bull; Shillong &bull; Dimapur
            </p>

            {/* Compact 3-Item Trust Strip */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Upfront Rates</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-50 text-sky-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Direct Bank / UPI</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-800">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>8+ NE Hubs</span>
              </span>
            </div>
          </div>
        </section>

        {/* BOTTOM WHITE APP SHEET: Direct 10-Digit Mobile Entry + Safety Orange OTP CTA */}
        <section
          ref={authSectionRef}
          className="mx-3 sm:mx-4 lg:mx-0 bg-white text-[#0F172A] rounded-2xl lg:rounded-3xl lg:mb-4 border border-slate-100 px-4 sm:px-5 pt-5 pb-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] shrink-0"
        >
          <form onSubmit={handleGetOtpSubmit} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight">
                Sign in or Register as Partner
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Enter your 10-digit mobile number to receive a 6-digit SMS OTP
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="partner-mobile-input" className="sr-only">
                10-digit Mobile Number
              </label>
              <div
                className={`flex items-center h-12 rounded-xl border bg-slate-50 focus-within:bg-white transition overflow-hidden ${
                  inputError
                    ? 'border-rose-500 focus-within:ring-4 focus-within:ring-rose-500/10'
                    : 'border-slate-200 focus-within:border-[#F97316] focus-within:ring-4 focus-within:ring-orange-500/10'
                }`}
              >
                <div className="h-full px-3.5 bg-slate-100/80 border-r border-slate-200 flex items-center text-[#0F172A] text-base font-bold tabular-nums shrink-0">
                  +91
                </div>
                <input
                  ref={mobileInputRef}
                  id="partner-mobile-input"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  value={mobileInput}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  onFocus={() => setActiveNav('login')}
                  placeholder="Enter 10-digit mobile number"
                  className="flex-1 min-w-0 h-full px-3.5 bg-transparent text-[#0F172A] text-lg font-bold tracking-wide placeholder:text-slate-400 placeholder:font-normal placeholder:text-sm focus:outline-none tabular-nums"
                />
              </div>
              {inputError && (
                <p className="text-xs font-semibold text-rose-600">{inputError}</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-base font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              <span>Get OTP &amp; Continue</span>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>

            <div className="flex items-center justify-center pt-0.5">
              <button
                type="button"
                onClick={() =>
                  onOpenAuth(
                    'driver',
                    'passcode',
                    mobileInput.length === 10 ? mobileInput : undefined,
                    false
                  )
                }
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold text-[#0F172A] hover:text-[#F97316] hover:bg-slate-50 inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-[#64748B]" />
                <span>Sign in with Passcode</span>
              </button>
            </div>

            <p className="text-xs text-[#64748B] text-center leading-relaxed pt-2 border-t border-slate-100">
              By continuing, you agree to Zuggi&apos;s{' '}
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/terms');
                }}
                className="font-semibold text-[#0F172A] hover:text-[#F97316] underline underline-offset-2"
              >
                Terms
              </a>
              ,{' '}
              <a
                href="/privacy-policy"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/privacy-policy');
                }}
                className="font-semibold text-[#0F172A] hover:text-[#F97316] underline underline-offset-2"
              >
                Privacy Policy
              </a>{' '}
              &amp;{' '}
              <a
                href="/account-deletion"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/account-deletion');
                }}
                className="font-semibold text-[#0F172A] hover:text-[#F97316] underline underline-offset-2"
              >
                Data Safety
              </a>
              .
            </p>
          </form>
        </section>
      </div>

      {/* Native App-Like Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Partner App Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-100 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-4 w-full px-2 py-1.5 gap-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveNav('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`min-h-[52px] min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 transition-all active:scale-95 cursor-pointer ${
              activeNav === 'home'
                ? 'bg-orange-50 text-[#F97316] font-bold'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Truck className="w-5 h-5 shrink-0" />
            <span className="truncate">Home</span>
          </button>

          <button
            type="button"
            onClick={handleFocusLogin}
            className={`min-h-[52px] min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 transition-all active:scale-95 cursor-pointer ${
              activeNav === 'login'
                ? 'bg-orange-50 text-[#F97316] font-bold'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <KeyRound className="w-5 h-5 shrink-0" />
            <span className="truncate">Login</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveNav('rates');
              navigateSpa('/tools/freight-calculator');
            }}
            className={`min-h-[52px] min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 transition-all active:scale-95 cursor-pointer ${
              activeNav === 'rates'
                ? 'bg-orange-50 text-[#F97316] font-bold'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <IndianRupee className="w-5 h-5 shrink-0" />
            <span className="truncate">Rates</span>
          </button>

          <a
            href={helplineUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setActiveNav('help')}
            className={`min-h-[52px] min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 transition-all active:scale-95 cursor-pointer ${
              activeNav === 'help'
                ? 'bg-orange-50 text-[#F97316] font-bold'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Headphones className="w-5 h-5 shrink-0" />
            <span className="truncate">Help</span>
          </a>
        </div>
      </nav>

      {/* iOS Safari Add to Home Screen BottomSheet */}
      <BottomSheet
        isOpen={showIosGuide}
        onClose={() => setShowIosGuide(false)}
        title="Install Zuggi Partner"
        subtitle="Add to your iPhone or iPad Home Screen"
        icon={<Share2 className="w-5 h-5" />}
        maxWidthClass="sm:max-w-sm"
        footer={
          <button
            type="button"
            onClick={() => setShowIosGuide(false)}
            className="w-full h-12 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold transition-all cursor-pointer"
          >
            Got It
          </button>
        }
      >
        <ol className="list-decimal list-inside space-y-2.5 text-sm text-[#64748B] leading-relaxed">
          <li>
            Tap the <strong className="text-[#0F172A]">Share</strong> button in your Safari toolbar.
          </li>
          <li>
            Scroll down and tap <strong className="text-[#F97316]">Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong className="text-[#0F172A]">Add</strong> to launch Zuggi Partner full-screen.
          </li>
        </ol>
      </BottomSheet>
    </div>
  );
};
