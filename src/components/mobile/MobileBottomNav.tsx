import React from 'react';
import {
  Truck,
  PlusCircle,
  Navigation,
  IndianRupee,
  LifeBuoy,
  User as UserIcon,
  ShieldAlert,
  Package
} from 'lucide-react';
import { User } from '../../types';

export type PartnerBottomTab = 'home' | 'find_loads' | 'trip' | 'fleet' | 'earnings' | 'profile';

interface MobileBottomNavProps {
  currentUser: User;
  activeDriverSubView?: PartnerBottomTab;
  hasActiveTrip?: boolean;
  onDriverNavigate?: (subView: PartnerBottomTab) => void;
  onCustomerPostLoad?: () => void;
  onCustomerHome?: () => void;
  onOpenSupport: () => void;
  onOpenInstall: () => void;
  onOpenProfile: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentUser,
  activeDriverSubView = 'find_loads',
  hasActiveTrip = false,
  onDriverNavigate,
  onCustomerPostLoad,
  onCustomerHome,
  onOpenSupport,
  onOpenProfile
}) => {
  const isPartner =
    currentUser.role === 'driver' ||
    currentUser.role === 'vehicle_owner' ||
    currentUser.role === 'fleet_partner' ||
    currentUser.role === 'transporter';

  const isLoadBoardActive =
    activeDriverSubView === 'find_loads' || activeDriverSubView === 'home';
  const isProfileActive =
    activeDriverSubView === 'profile' || activeDriverSubView === 'fleet';

  return (
    <nav
      aria-label="Primary App Navigation"
      className={`${
        isPartner
          ? 'fixed bottom-0 left-0 right-0 md:left-1/2 md:right-auto md:-translate-x-1/2 md:bottom-3 md:w-[520px] md:rounded-2xl md:border md:border-slate-200'
          : 'md:hidden fixed bottom-0 left-0 right-0'
      } z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-1.5 shadow-[0_-4px_20px_rgba(11,17,32,0.08)] safe-area-pb no-print`}
    >
      <div className="w-full text-[11px] font-semibold text-slate-500">
        {/* 1. CUSTOMER / SHIPPER MOBILE BAR */}
        {(currentUser.role === 'customer' || currentUser.role === 'shipper') && (
          <div className="grid grid-cols-4 w-full items-center text-center">
            <button
              type="button"
              onClick={onCustomerHome}
              className="min-h-[48px] flex flex-col items-center justify-center gap-1 p-1 hover:text-[#0B1120] transition active:scale-95 cursor-pointer w-full text-[#0B1120]"
            >
              <Package className="w-5 h-5 text-[#F97316]" />
              <span>Loads</span>
            </button>

            <button
              type="button"
              onClick={onCustomerPostLoad}
              className="min-h-[48px] flex flex-col items-center justify-center gap-1 text-white bg-[#F97316] rounded-2xl px-2.5 py-1.5 font-bold shadow-md shadow-orange-500/30 active:scale-95 cursor-pointer -mt-2 max-w-[92px] mx-auto w-full"
            >
              <PlusCircle className="w-5 h-5 text-white" />
              <span className="text-[11px] whitespace-nowrap">Post Load</span>
            </button>

            <button
              type="button"
              onClick={onOpenSupport}
              className="min-h-[48px] flex flex-col items-center justify-center gap-1 p-1 hover:text-[#0B1120] transition active:scale-95 cursor-pointer w-full text-slate-600"
            >
              <LifeBuoy className="w-5 h-5" />
              <span>Support</span>
            </button>

            <button
              type="button"
              onClick={onOpenProfile}
              className="min-h-[48px] flex flex-col items-center justify-center gap-1 p-1 hover:text-[#0B1120] transition active:scale-95 cursor-pointer w-full text-slate-600"
            >
              <div className="w-5 h-5 rounded-full bg-[#0B1120] text-white flex items-center justify-center font-bold text-[10px] mx-auto">
                {(currentUser.name || 'U').charAt(0).toUpperCase()}
              </div>
              <span>Profile</span>
            </button>
          </div>
        )}

        {/* 2. VERIFIED PARTNER APP NATIVE 4-TAB BAR (Load Board, My Trips, Earnings, Profile) */}
        {isPartner && (
          <div className="grid grid-cols-4 w-full items-center text-center">
            <button
              type="button"
              onClick={() => onDriverNavigate && onDriverNavigate('find_loads')}
              className={`min-h-[54px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition active:scale-95 cursor-pointer w-full ${
                isLoadBoardActive
                  ? 'text-[#F97316] font-extrabold bg-orange-50/70'
                  : 'text-slate-500 hover:text-[#0B1120]'
              }`}
            >
              <Truck className="w-5 h-5" />
              <span className="whitespace-nowrap">Load Board</span>
            </button>

            <button
              type="button"
              onClick={() => onDriverNavigate && onDriverNavigate('trip')}
              className={`min-h-[54px] relative flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition active:scale-95 cursor-pointer w-full ${
                activeDriverSubView === 'trip'
                  ? 'text-[#F97316] font-extrabold bg-orange-50/70'
                  : 'text-slate-500 hover:text-[#0B1120]'
              }`}
            >
              <span className="relative">
                <Navigation className="w-5 h-5" />
                {hasActiveTrip && (
                  <span className="absolute -top-0.5 -right-1.5 w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-white" />
                )}
              </span>
              <span className="whitespace-nowrap">My Trips</span>
            </button>

            <button
              type="button"
              onClick={() => onDriverNavigate && onDriverNavigate('earnings')}
              className={`min-h-[54px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition active:scale-95 cursor-pointer w-full ${
                activeDriverSubView === 'earnings'
                  ? 'text-[#F97316] font-extrabold bg-orange-50/70'
                  : 'text-slate-500 hover:text-[#0B1120]'
              }`}
            >
              <IndianRupee className="w-5 h-5" />
              <span className="whitespace-nowrap">Earnings</span>
            </button>

            <button
              type="button"
              onClick={() => onDriverNavigate && onDriverNavigate('profile')}
              className={`min-h-[54px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition active:scale-95 cursor-pointer w-full ${
                isProfileActive
                  ? 'text-[#F97316] font-extrabold bg-orange-50/70'
                  : 'text-slate-500 hover:text-[#0B1120]'
              }`}
            >
              <UserIcon className="w-5 h-5" />
              <span className="whitespace-nowrap">Profile</span>
            </button>
          </div>
        )}

        {/* 3. ADMIN MOBILE BAR */}
        {currentUser.role === 'admin' && (
          <div className="flex items-center justify-between px-4 py-1.5">
            <span className="flex items-center gap-2 text-xs font-bold text-[#0B1120]">
              <ShieldAlert className="w-4 h-4 text-[#F97316]" />
              <span>Zuggi Operations Admin</span>
            </span>

            <button
              type="button"
              onClick={onOpenProfile}
              className="flex items-center gap-1 text-xs text-slate-700 font-semibold px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200"
            >
              <span>{currentUser.name}</span>
            </button>
          </div>
        )}
      </div>
    </nav>
  );
};
