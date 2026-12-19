import React, { useState } from 'react';
import { Download, Smartphone, Share2, MoreVertical } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { BottomSheet } from '../shared/BottomSheet';

interface InstallAppButtonProps {
  variant?: 'orange' | 'dark' | 'compact';
  label?: string;
  className?: string;
}

export const InstallAppButton: React.FC<InstallAppButtonProps> = ({
  variant = 'orange',
  label = 'Install Zuggi App',
  className = ''
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Automatically hide once running in standalone / installed PWA mode
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'compact'
      ? `min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-slate-50 hover:bg-orange-50 text-[#F97316] inline-flex items-center justify-center gap-1.5 text-xs font-bold active:scale-[0.98] transition-all cursor-pointer shrink-0 ${className}`
      : variant === 'dark'
      ? `h-12 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm whitespace-nowrap ${className}`
      : `h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm whitespace-nowrap ${className}`;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={label}
        title={label}
        className={buttonClasses}
      >
        {variant === 'compact' ? (
          <Download className="w-4 h-4 shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" />
        )}
        {variant !== 'compact' && <span>{label}</span>}
      </button>

      <BottomSheet
        isOpen={showGuide}
        onClose={() => setShowGuide(false)}
        title="Install Zuggi App"
        subtitle="Add Zuggi to your Home Screen in 2 quick steps"
        icon={<Download className="w-5 h-5" />}
        maxWidthClass="sm:max-w-sm"
        footer={
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="w-full h-12 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold transition-all cursor-pointer"
          >
            Got It
          </button>
        }
      >
        <div className="space-y-3 text-sm">
          <div
            className={`rounded-2xl p-3.5 border ${
              !isIOS
                ? 'bg-orange-50/70 border-orange-200'
                : 'bg-slate-50 border-slate-100'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-[#0F172A]">
              <MoreVertical className="w-4 h-4 text-[#F97316] shrink-0" />
              <span>Android Chrome</span>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-[#64748B] leading-relaxed">
              Tap menu (<strong className="text-[#0F172A]">⋮</strong>) →{' '}
              <strong className="text-[#0F172A]">Install app / Add to Home screen</strong>
            </p>
          </div>

          <div
            className={`rounded-2xl p-3.5 border ${
              isIOS
                ? 'bg-orange-50/70 border-orange-200'
                : 'bg-slate-50 border-slate-100'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-[#0F172A]">
              <Share2 className="w-4 h-4 text-[#F97316] shrink-0" />
              <span>iPhone Safari</span>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-[#64748B] leading-relaxed">
              Tap <strong className="text-[#0F172A]">Share</strong> →{' '}
              <strong className="text-[#0F172A]">Add to Home Screen</strong>
            </p>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};
