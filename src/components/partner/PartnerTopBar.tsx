import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Check,
  Headphones,
  Radio,
  RefreshCw,
  Truck,
  Navigation,
  IndianRupee,
  User as UserIcon,
  Wrench
} from 'lucide-react';
import type { CommercialVehicle, User } from '../../types';
import { logisticsStore } from '../../services/store';
import {
  isPartnerKycRejected,
  isPartnerKycVerified,
  resolveDisplayPartnerId
} from '../../utils/partnerOnboarding';
import { showToast } from '../shared/Toast';
import { InstallAppButton } from '../mobile/InstallAppButton';

interface PartnerTopBarProps {
  currentUser: User;
  activeTab: 'home' | 'find_loads' | 'trip' | 'fleet' | 'earnings' | 'history' | 'profile';
  onOpenSupportTab: () => void;
  onNavigateTab: (tab: 'find_loads' | 'trip' | 'earnings' | 'profile' | 'fleet') => void;
}

export const PartnerTopBar: React.FC<PartnerTopBarProps> = ({
  currentUser,
  activeTab,
  onOpenSupportTab,
  onNavigateTab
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
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  const partnerCode = useMemo(() => resolveDisplayPartnerId(currentUser), [currentUser]);
  const isVerified = isPartnerKycVerified(currentUser);
  const isRejected = isPartnerKycRejected(currentUser);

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

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await logisticsStore.forceLiveRefresh();
      showToast('Loads & partner status refreshed.', 'success');
    } catch {
      showToast('Synced local view.', 'info');
    } finally {
      setRefreshing(false);
    }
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

  const desktopTabs: Array<{
    id: 'find_loads' | 'trip' | 'earnings' | 'fleet' | 'profile';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isActive: boolean;
  }> = [
    {
      id: 'find_loads',
      label: 'Loads',
      icon: Truck,
      isActive: activeTab === 'find_loads' || activeTab === 'home'
    },
    {
      id: 'trip',
      label: 'Trips',
      icon: Navigation,
      isActive: activeTab === 'trip' || activeTab === 'history'
    },
    {
      id: 'earnings',
      label: 'Earnings',
      icon: IndianRupee,
      isActive: activeTab === 'earnings'
    },
    {
      id: 'fleet',
      label: 'Fleet',
      icon: Wrench,
      isActive: activeTab === 'fleet'
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: UserIcon,
      isActive: activeTab === 'profile'
    }
  ];

  return (
    <header className="mb-4 rounded-2xl bg-white/95 backdrop-blur-md text-[#0F172A] border border-slate-100 shadow-sm overflow-x-clip">
      {/* Sleek Minimal Top Header: Zuggi Partner Branding, Live KYC/Online Pill, Refresh & Help */}
      <div className="px-3 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2 bg-white/95 backdrop-blur-md border-b border-slate-100">
        {/* Left: Brand Avatar + Zuggi Partner Branding + Copyable ID & KYC Pill */}
        <div className="min-w-0 flex items-center gap-2 sm:gap-2.5 flex-1">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-orange-50 border border-orange-100/70 flex items-center justify-center shrink-0 overflow-hidden">
            {currentUser.selfieUrl || currentUser.avatarUrl ? (
              <img
                src={currentUser.selfieUrl || currentUser.avatarUrl}
                alt={currentUser.name || 'Zuggi Partner'}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <img
                src="/zuggi-logo.png"
                alt="Zuggi Partner"
                className="w-full h-full object-contain p-1.5"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[13px] sm:text-[15px] font-extrabold tracking-tight text-[#0F172A] truncate">
                Zuggi <span className="text-[#F97316]">Partner</span>
              </span>
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 whitespace-nowrap ${
                  isVerified
                    ? 'bg-emerald-50 text-emerald-700'
                    : isRejected
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>{isVerified ? 'KYC Verified' : isRejected ? 'Action Needed' : 'KYC Pending'}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] min-w-0 mt-0.5">
              <span
                className={`sm:hidden inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 whitespace-nowrap ${
                  isVerified
                    ? 'bg-emerald-50 text-emerald-700'
                    : isRejected
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                {isVerified ? 'KYC' : isRejected ? 'Fix KYC' : 'Pending'}
              </span>
              <button
                type="button"
                onClick={handleCopyId}
                className="font-mono tabular-nums font-bold text-[#64748B] hover:text-[#F97316] inline-flex items-center gap-1 cursor-pointer transition truncate min-w-0"
                title="Copy Partner ID"
              >
                <span className="truncate">{partnerCode}</span>
                {copied ? (
                  <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                ) : (
                  <ClipboardCopy className="w-3 h-3 shrink-0" />
                )}
              </button>
              {myVehicle?.registrationNumber && (
                <span className="hidden sm:inline font-mono tabular-nums truncate">
                  · {myVehicle.registrationNumber}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Online Status Pill + Compact Refresh & Help Icon Buttons */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleOnline}
            disabled={toggling}
            aria-pressed={isAvailableOnline}
            className={`min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap ${
              isAvailableOnline
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'bg-slate-100 text-[#64748B] hover:bg-slate-200'
            }`}
          >
            <Radio
              className={`w-3.5 h-3.5 shrink-0 ${
                isAvailableOnline ? 'text-emerald-600' : 'text-slate-400'
              }`}
            />
            <span>{isAvailableOnline ? 'Online' : 'Offline'}</span>
          </button>

          <InstallAppButton variant="compact" label="Install Zuggi App" />

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            aria-label="Refresh loads and status"
            title="Refresh"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-50 hover:bg-slate-100 text-[#64748B] hover:text-[#F97316] inline-flex items-center justify-center active:scale-[0.98] transition-all cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#F97316]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenSupportTab}
            aria-label="Partner Support & Help Desk"
            title="Help & Support"
            className="min-w-[40px] min-h-[40px] sm:px-3 rounded-xl bg-slate-50 hover:bg-orange-50 text-[#0F172A] inline-flex items-center justify-center gap-1.5 text-xs font-bold active:scale-[0.98] transition-all cursor-pointer"
          >
            <Headphones className="w-4 h-4 text-[#F97316] shrink-0" />
            <span className="hidden sm:inline">Help</span>
          </button>
        </div>
      </div>

      {/* Desktop Navigation Tabs (Mobile uses fixed Bottom Navigation Bar) */}
      <nav
        aria-label="Partner Desktop Navigation"
        className="hidden md:flex items-center gap-1.5 px-4 py-2 bg-slate-50/70"
      >
        {desktopTabs.map((tab) => {
          const IconComp = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigateTab(tab.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                tab.isActive
                  ? 'bg-[#F97316] hover:bg-[#EA580C] text-white shadow-sm shadow-orange-500/20'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:bg-white'
              }`}
            >
              <IconComp className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
};
