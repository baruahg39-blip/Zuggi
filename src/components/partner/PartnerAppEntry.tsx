import React, { useState } from 'react';
import {
  Truck,
  ArrowRight,
  Download,
  ShieldCheck,
  Navigation,
  IndianRupee,
  Camera,
  UserPlus,
  KeyRound,
  Share2
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { navigateSpa } from '../../utils/seo';

interface PartnerAppEntryProps {
  onOpenAuth: (role: 'driver', method?: 'passcode' | 'otp') => void;
  onOpenInstall?: () => void;
}

export const PartnerAppEntry: React.FC<PartnerAppEntryProps> = ({
  onOpenAuth,
  onOpenInstall
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  const handleInstallClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIosGuide(true);
    } else if (onOpenInstall) {
      onOpenInstall();
    }
  };

  return (
    <div className="w-full min-h-[100dvh] bg-[#0f172a] text-white">
      <div className="min-h-[100dvh] w-full max-w-md mx-auto px-4 py-4 flex flex-col justify-between gap-6">
        {/* Single Compact Native Partner App Header (replaces duplicate global header on Partner Login) */}
        <header className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-950 border border-orange-500/35 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src="/pwa-192x192.png"
                alt="Zuggi Partner App Icon"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="text-base font-extrabold tracking-tight text-white leading-tight truncate">
                Zuggi Partner
              </div>
              <div className="text-[11px] text-slate-400 leading-tight truncate">
                Driver &amp; Fleet Portal
              </div>
            </div>
          </div>

          {!isInstalled && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-orange-300 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
          )}
        </header>

        {/* Main Center Content: Value Proposition, Thumb-Friendly OTP CTAs, & Key Capabilities */}
        <div className="flex-1 flex flex-col justify-center gap-6 py-2">
          {/* Hero Title & Primary OTP / Registration Actions */}
          <section className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-orange-400">
                Assam · Northeast India · Direct Freight
              </p>
              <h1 className="text-3xl font-extrabold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
                Direct Commercial Loads &amp; Fast Settlements
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Verify your mobile number via OTP to complete 6-step fleet onboarding, unlock live shipper loads, and track earnings directly.
              </p>
            </div>

            {/* Primary Thumb-Friendly Actions (min-h-[50px] text-base) */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => onOpenAuth('driver', 'otp')}
                className="w-full min-h-[52px] py-3.5 px-5 rounded-2xl bg-[#f97316] hover:bg-orange-600 active:scale-[0.99] text-white font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-orange-600/25"
              >
                <span>Driver / Fleet Login (OTP)</span>
                <ArrowRight className="w-5 h-5 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onOpenAuth('driver', 'otp')}
                className="w-full min-h-[50px] py-3 px-5 rounded-2xl bg-slate-800 hover:bg-slate-700/90 active:scale-[0.99] border border-slate-700 text-white font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <UserPlus className="w-5 h-5 text-orange-400 shrink-0" />
                <span>New Partner Registration</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenAuth('driver', 'passcode')}
                className="w-full min-h-[44px] py-2 px-4 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Returning Partner? Sign In with Passcode</span>
              </button>
            </div>
          </section>

          {/* Compact 2x2 Partner Capability Grid */}
          <section className="grid grid-cols-2 gap-3" aria-label="Partner app capabilities">
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center">
                <Truck className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-white leading-snug">Live Load Board</h2>
              <p className="text-xs text-slate-400 leading-snug">
                Direct shipper loads and instant bidding across corridors.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                <Navigation className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-white leading-snug">GPS &amp; Delivery OTP</h2>
              <p className="text-xs text-slate-400 leading-snug">
                Live trip milestones, receiver OTP check &amp; digital POD.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-white leading-snug">Quick 6-Step KYC</h2>
              <p className="text-xs text-slate-400 leading-snug">
                PAN, Aadhaar, DL, RC, live selfie &amp; bank payout setup.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-white leading-snug">Direct Payouts</h2>
              <p className="text-xs text-slate-400 leading-snug">
                Clear 5% commission ledger and fast bank / UPI settlement.
              </p>
            </div>
          </section>
        </div>

        {/* Bottom Policy & Trust Footer (Anchored cleanly at bottom of 100dvh screen) */}
        <footer className="pt-3 border-t border-slate-800/90 safe-area-pb text-center space-y-2">
          <div className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Verified Commercial Transport Network · Guwahati</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-400">
            <a
              href="/privacy-policy"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/privacy-policy');
              }}
              className="hover:text-orange-400 underline underline-offset-2 font-medium"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/account-deletion"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/account-deletion');
              }}
              className="hover:text-orange-400 underline underline-offset-2 font-medium"
            >
              Account Deletion
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/terms');
              }}
              className="hover:text-orange-400 underline underline-offset-2 font-medium"
            >
              Terms
            </a>
          </div>
        </footer>
      </div>

      {/* iOS Safari Add to Home Screen Modal */}
      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#0f172a] border border-slate-700 p-5 text-white shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-orange-400 font-bold text-sm">
              <Share2 className="w-4 h-4" />
              <span>Install Zuggi Partner on iPhone / iPad</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
              <li>
                Tap the <strong className="text-white">Share</strong> button in your Safari toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-orange-400">Add to Home Screen</strong>.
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
