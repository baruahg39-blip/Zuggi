import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Check,
  Headphones,
  Radio
} from 'lucide-react';
import type { CommercialVehicle, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { showToast } from '../shared/Toast';

interface PartnerTopBarProps {
  currentUser: User;
  activeTab: 'home' | 'find_loads' | 'trip' | 'fleet' | 'earnings' | 'history' | 'profile';
  onOpenSupportTab: () => void;
  onNavigateTab: (tab: 'find_loads' | 'trip' | 'earnings' | 'profile' | 'fleet') => void;
}

export const PartnerTopBar: React.FC<PartnerTopBarProps> = ({
  currentUser,
  onOpenSupportTab
}) => {
  const [myVehicle, setMyVehicle] = useState<CommercialVehicle | null>(() => {
    const all = logisticsStore.getVehicles();
    return all.find((v) => v.ownerId === currentUser.id || v.assignedDriverId === currentUser.id) || null;
  });
  const [isAvailableOnline, setIsAvailableOnline] = useState<boolean>(() => {
    const all = logisticsStore.getVehicles();
    const v = all.find((item) => item.ownerId === currentUser.id || item.assignedDriverId === currentUser.id);
    if (v) return v.isOnline !== false && v.isAvailable !== false;
    return true;
  });
  const [toggling, setToggling] = useState(false);
  const [copied, setCopied] = useState(false);

  const partnerCode = useMemo(() => resolveDisplayPartnerId(currentUser), [currentUser]);

  useEffect(() => {
    const sync = () => {
      const all = logisticsStore.getVehicles();
      const v = all.find((item) => item.ownerId === currentUser.id || item.assignedDriverId === currentUser.id) || null;
      setMyVehicle(v);
      if (v) {
        setIsAvailableOnline(v.isOnline !== false && v.isAvailable !== false);
      }
    };
    sync();
    return logisticsStore.subscribe(sync);
  }, [currentUser.id]);

  const handleToggleOnline = async () => {
    if (toggling) return;
    const nextState = !isAvailableOnline;
    setIsAvailableOnline(nextState);
    if (myVehicle) {
      setToggling(true);
      try {
        const updated: CommercialVehicle = {
          ...myVehicle,
          isOnline: nextState,
          isAvailable: nextState
        };
        await logisticsStore.saveVehicleAndSync(updated, { silent: true });
      } finally {
        setToggling(false);
      }
    }
    showToast(
      nextState
        ? 'You are ONLINE & Available for live Northeast loads.'
        : 'You are Offline. Toggle Online anytime to receive dispatch alerts.',
      nextState ? 'success' : 'info'
    );
  };

  const handleCopyId = async () => {
    try {
      await navigator.clipboard?.writeText(partnerCode);
      setCopied(true);
      showToast(`Partner ID ${partnerCode} copied.`, 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(`Partner ID: ${partnerCode}`, 'info');
    }
  };

  return (
    <div className="mb-4 rounded-2xl bg-[#0B1120] text-white px-4 py-3 shadow-md border border-slate-800 flex items-center justify-between gap-2.5">
      {/* Left: Partner ID + Truck summary */}
      <div className="min-w-0 flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-xl bg-[#060309] border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
          {currentUser.selfieUrl || currentUser.avatarUrl ? (
            <img
              src={currentUser.selfieUrl || currentUser.avatarUrl}
              alt={currentUser.name || 'Partner'}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <img
              src="/zuggi-logo.png"
              alt="Zuggi Partner"
              className="w-full h-full object-contain p-0.5"
            />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyId}
              className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#F97316] hover:text-orange-300 inline-flex items-center gap-1 cursor-pointer"
              title="Copy Partner ID"
            >
              <span>{partnerCode}</span>
              {copied ? <Check className="w-3 h-3 text-[#10B981]" /> : <ClipboardCopy className="w-3 h-3 opacity-80" />}
            </button>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-label="Verified KYC Partner" />
          </div>
          <div className="text-[11px] text-slate-300 truncate font-medium">
            {currentUser.name || 'Zuggi Partner'}
            {myVehicle?.registrationNumber ? ` · ${myVehicle.registrationNumber}` : ''}
          </div>
        </div>
      </div>

      {/* Right: Online/Available Toggle + Support Icon */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleToggleOnline}
          disabled={toggling}
          aria-pressed={isAvailableOnline}
          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer border ${
            isAvailableOnline
              ? 'bg-[#10B981]/20 text-emerald-300 border-[#10B981]/50 hover:bg-[#10B981]/30'
              : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
          }`}
        >
          <Radio className={`w-3.5 h-3.5 shrink-0 ${isAvailableOnline ? 'text-[#10B981]' : 'text-slate-400'}`} />
          <span>{isAvailableOnline ? 'Online' : 'Offline'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenSupportTab}
          aria-label="Partner Support & Help Desk"
          title="Help & Raise Ticket"
          className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer"
        >
          <Headphones className="w-4 h-4 text-[#F97316]" />
          <span className="hidden sm:inline">Support</span>
        </button>
      </div>
    </div>
  );
};
