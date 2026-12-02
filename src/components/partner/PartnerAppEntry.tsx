import React, { useState } from 'react';
import {
  Truck,
  ArrowRight,
  Download,
  ShieldCheck,
  Navigation,
  IndianRupee,
  Bell,
  Camera,
  UserPlus,
  Smartphone,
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

  return (
    <div className="w-full max-w-md mx-auto py-3 sm:py-6 px-2 space-y-4">
      {/* Primary Mobile-First Partner Card (#0f172a slate + #f97316 orange TWA theme) */}
      <section className="rounded-3xl bg-[#0f172a] text-white border border-slate-800 shadow-2xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#f97316] via-amber-500 to-orange-600" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold uppercase tracking-wider text-orange-400">
              Driver &amp; Fleet Partner Portal
            </span>
            <span className="font-mono text-emerald-400 font-semibold">
              OTP &amp; Push Ready
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 rounded-2xl bg-slate-950 border border-orange-500/30 overflow-hidden flex items-center justify-center shadow-lg shadow-orange-500/15 shrink-0">
              <img
                src="/pwa-192x192.png"
                alt="Zuggi Partner App Icon"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-black tracking-tight text-white leading-tight">
                Zuggi Partner
              </h1>
              <p className="text-xs text-slate-300 mt-1 leading-snug">
                Live Load Board, Trip Execution with Delivery OTP &amp; POD, Fleet KYC, and Commission Ledger.
              </p>
            </div>
          </div>

          {/* Primary Actions: OTP Login & New Driver/Fleet Registration */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => onOpenAuth('driver', 'otp')}
              className="w-full min-h-[48px] py-3.5 px-4 rounded-2xl bg-[#f97316] hover:bg-orange-600 active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-orange-600/25"
            >
              <span>Driver / Fleet Login (OTP)</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('driver', 'otp')}
                className="min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-800/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 text-orange-400" />
                <span>New Registration</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenAuth('driver', 'passcode')}
                className="min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-800/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                <span>Passcode Sign In</span>
              </button>
            </div>

            {/* In-App Install Prompt (auto-hidden when already running in standalone/TWA mode) */}
            {!isInstalled && (
              <button
                type="button"
                onClick={() => {
                  if (isInstallable) {
                    void install();
                  } else if (isIOS) {
                    setShowIosGuide(true);
                  } else if (onOpenInstall) {
                    onOpenInstall();
                  }
                }}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Download className="w-4 h-4 text-orange-400" />
                <span>
                  {isInstallable
                    ? 'Install Zuggi Partner App'
                    : isIOS
                    ? 'Install on iPhone / iPad'
                    : 'Install Partner App on Android'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Driver & Fleet Workspace Capabilities (Strictly Partner-Focused) */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1.5">
          <div className="w-8 h-8 rounded-xl bg-orange-50 text-[#f97316] flex items-center justify-center">
            <Truck className="w-4 h-4" />
          </div>
          <h2 className="text-xs font-extrabold text-slate-900">Live Load Board</h2>
          <p className="text-[11px] text-slate-600 leading-snug">
            Browse verified loads and submit instant bids or accept trips directly.
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Navigation className="w-4 h-4" />
          </div>
          <h2 className="text-xs font-extrabold text-slate-900">Active Trips &amp; OTP</h2>
          <p className="text-[11px] text-slate-600 leading-snug">
            Live GPS milestones, receiver Delivery OTP verification &amp; e-POD upload.
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Camera className="w-4 h-4" />
          </div>
          <h2 className="text-xs font-extrabold text-slate-900">Fleet, KYC &amp; Selfie</h2>
          <p className="text-[11px] text-slate-600 leading-snug">
            Register vehicles, upload RC / DL / PAN &amp; live selfie for quick approval.
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1.5">
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <IndianRupee className="w-4 h-4" />
          </div>
          <h2 className="text-xs font-extrabold text-slate-900">Commission Ledger</h2>
          <p className="text-[11px] text-slate-600 leading-snug">
            Transparent 5% commission ledger, direct freight payouts &amp; push alerts.
          </p>
        </div>
      </section>

      {/* Instant Push Notification Note */}
      <div className="p-3.5 rounded-2xl bg-slate-900 text-slate-200 border border-slate-800 flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center shrink-0 mt-0.5">
          <Bell className="w-4 h-4" />
        </div>
        <div className="text-[11px] leading-relaxed">
          <strong className="text-white block">Instant Load Push Alerts Enabled</strong>
          Allow notifications after sign-in to receive real-time alerts whenever shippers post new loads or confirm your bids.
        </div>
      </div>

      {/* Play Store Mandatory Policy & Data Safety Footer Links */}
      <footer className="pt-2 pb-4 text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Zuggi Partner · Verified Commercial Transport Network</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
          <a
            href="/privacy-policy"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/privacy-policy');
            }}
            className="hover:text-[#f97316] underline font-medium"
          >
            Privacy Policy
          </a>
          <span>•</span>
          <a
            href="/account-deletion"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/account-deletion');
            }}
            className="hover:text-[#f97316] underline font-medium"
          >
            Account &amp; Data Deletion
          </a>
          <span>•</span>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/terms');
            }}
            className="hover:text-[#f97316] underline font-medium"
          >
            Terms
          </a>
        </div>
      </footer>

      {/* iOS Safari Add to Home Screen Modal */}
      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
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
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
