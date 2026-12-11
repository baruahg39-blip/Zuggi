import React, { useState } from 'react';
import {
  ArrowRight,
  Download,
  ShieldCheck,
  CheckCircle2,
  KeyRound,
  Share2,
  Headphones
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { navigateSpa } from '../../utils/seo';
import { ZUGGI_ADMIN_WHATSAPP } from '../../constants/whatsapp';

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

  return (
    <div className="w-full min-h-[100dvh] h-[100dvh] bg-[#0B1120] text-white overflow-x-hidden flex flex-col">
      <div className="w-full flex-1 min-h-0 flex flex-col justify-between lg:max-w-lg lg:mx-auto">
        {/* TOP HERO ZONE: Native Porter / Swiggy Partner Brand Header & Value Prop */}
        <section className="flex-1 flex flex-col justify-between p-5 text-white relative overflow-hidden">
          {/* Subtle atmospheric glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#F97316]/15 blur-3xl"
          />

          {/* Compact Single Top Bar: Zuggi Partner + 24x7 Helpline */}
          <header className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                <img
                  src="/zuggi-logo.png"
                  alt="Zuggi Partner"
                  className="w-full h-full object-contain p-0.5"
                />
              </div>
              <div className="min-w-0">
                <div className="text-base font-extrabold tracking-tight text-white leading-tight truncate">
                  Zuggi Partner
                </div>
                <div className="text-[11px] font-medium text-slate-400 leading-tight truncate">
                  Driver &amp; Fleet App
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isInstalled && (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  aria-label="Install Partner App"
                  title="Install Partner App"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-orange-300 inline-flex items-center justify-center transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                </button>
              )}
              <a
                href={helplineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <Headphones className="w-3.5 h-3.5 shrink-0" />
                <span>24x7 Helpline</span>
              </a>
            </div>
          </header>

          {/* Hero Copy + Corridors + 3-Item Trust Strip */}
          <div className="relative z-10 space-y-4 my-auto py-4">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white [text-wrap:balance]">
              Direct Loads &amp; Fast Payouts Across Northeast
            </h1>

            <p className="text-sm text-slate-300 leading-relaxed">
              Guwahati &bull; Dibrugarh &bull; Silchar &bull; Agartala &bull; Shillong &bull; Dimapur
            </p>

            {/* Compact 3-Item Trust Strip */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-semibold text-slate-200">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/10">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>0% Hidden Fees</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/10">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>Direct Bank/UPI</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/10">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>8+ NE Hubs</span>
              </span>
            </div>
          </div>
        </section>

        {/* BOTTOM WHITE APP SHEET: Direct 10-Digit Mobile Entry + Safety Orange OTP CTA */}
        <section className="w-full bg-white text-slate-900 rounded-t-3xl px-5 pt-6 pb-8 shadow-2xl safe-area-pb shrink-0">
          <form onSubmit={handleGetOtpSubmit} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-[#0B1120] tracking-tight">
                Sign in or Register as Partner
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your 10-digit mobile number to receive a 6-digit SMS OTP
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="partner-mobile-input" className="sr-only">
                10-digit Mobile Number
              </label>
              <div
                className={`flex items-center h-14 rounded-xl border-2 bg-slate-50 focus-within:bg-white transition overflow-hidden ${
                  inputError
                    ? 'border-rose-500 focus-within:border-rose-600'
                    : 'border-slate-200 focus-within:border-[#F97316]'
                }`}
              >
                <div className="h-full px-3.5 bg-slate-100 border-r border-slate-200 flex items-center gap-1.5 text-[#0B1120] text-base font-bold shrink-0">
                  <span>+91</span>
                </div>
                <input
                  id="partner-mobile-input"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  value={mobileInput}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="Enter 10-digit mobile number"
                  className="flex-1 h-full px-3.5 bg-transparent text-[#0B1120] text-lg font-semibold tracking-wide placeholder:text-slate-400 placeholder:font-normal placeholder:text-base focus:outline-none tabular-nums"
                />
              </div>
              {inputError && (
                <p className="text-xs font-medium text-rose-600">{inputError}</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full h-14 px-5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white text-base font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-orange-500/25"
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
                className="min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-semibold text-[#0B1120] hover:text-[#F97316] inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-slate-500" />
                <span>Sign in with Passcode</span>
              </button>
            </div>

            <p className="text-xs text-slate-500 text-center leading-relaxed pt-1 border-t border-slate-100">
              By continuing, you agree to Zuggi&apos;s{' '}
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/terms');
                }}
                className="font-semibold text-slate-700 hover:text-[#F97316] underline underline-offset-2"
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
                className="font-semibold text-slate-700 hover:text-[#F97316] underline underline-offset-2"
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
                className="font-semibold text-slate-700 hover:text-[#F97316] underline underline-offset-2"
              >
                Data Safety
              </a>
              .
            </p>
          </form>
        </section>
      </div>

      {/* iOS Safari Add to Home Screen Modal */}
      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#0B1120] border border-slate-700 p-5 text-white shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-[#F97316] font-bold text-sm">
              <Share2 className="w-4 h-4" />
              <span>Install Zuggi Partner on iPhone / iPad</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
              <li>
                Tap the <strong className="text-white">Share</strong> button in your Safari toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-[#F97316]">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-white">Add</strong> to launch Zuggi Partner full-screen.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
