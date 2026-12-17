import React, { useState, useEffect } from 'react';
import {
  Truck,
  Building2,
  ShieldAlert,
  ArrowRightLeft,
  Bell,
  LifeBuoy,
  LogIn,
  LogOut,
  User as UserIcon,
  X,
  Download,
  ShieldCheck,
  Menu,
  Navigation
} from 'lucide-react';
import { User, AppNotification } from '../../types';
import { logisticsStore } from '../../services/store';
import { authService } from '../../services/authService';
import { showToast } from './Toast';
import { AppPortalMode } from '../../utils/portalMode';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { navigateSpa } from '../../utils/seo';
import { formatIstDateTime } from '../../utils/dateTime';
import { isSuperAdminUser, normalizeSuperAdminIdentity } from '../../utils/adminRbac';
import { getCustomerWhatsAppLoadUrl } from '../../constants/whatsapp';
import { WhatsAppIcon } from './FloatingWhatsAppButton';

interface HeaderProps {
  currentUser: User | null;
  portalMode?: AppPortalMode;
  onOpenProfile: () => void;
  onOpenKyc?: () => void;
  onOpenSupport?: () => void;
  onOpenAuth?: () => void;
  onOpenPostLoad?: () => void;
  onOpenInstall?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  portalMode = 'web',
  onOpenProfile,
  onOpenKyc,
  onOpenSupport,
  onOpenAuth,
  onOpenPostLoad,
  onOpenInstall
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const displayUser = normalizeSuperAdminIdentity(currentUser);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activeTicketsCount, setActiveTicketsCount] = useState(0);
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setNotifications([]);
      setActiveTicketsCount(0);
      return;
    }
    const update = () => {
      setNotifications(logisticsStore.getNotifications(currentUser.role, currentUser.id));
      const tickets = logisticsStore.getTickets(currentUser.role, currentUser.id);
      const active = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
      setActiveTicketsCount(active);
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    return unsub;
  }, [currentUser?.role, currentUser?.id]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = () => {
    notifications.forEach((n) => logisticsStore.markNotificationAsRead(n.id));
  };

  const handleLogout = async () => {
    await authService.logout();
  };

  const scrollToLandingSection = (sectionId: string, fallbackPath: string) => {
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname === '/') {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    navigateSpa(fallbackPath);
  };

  const isPartnerHeader = portalMode === 'partner';
  const [refreshingSync, setRefreshingSync] = useState(false);

  const handleManualSync = async () => {
    if (refreshingSync) return;
    setRefreshingSync(true);
    try {
      await logisticsStore.forceLiveRefresh();
      showToast('Status & loads refreshed.', 'success');
    } catch {
      showToast('Synced local view.', 'info');
    } finally {
      setRefreshingSync(false);
    }
  };

  if (isPartnerHeader) {
    const partnerKycApproved = Boolean(
      currentUser?.isVerified ||
        currentUser?.kycStatus === 'approved' ||
        currentUser?.kycStatus === 'verified'
    );
    const kycPillClass = partnerKycApproved
      ? 'bg-emerald-50 text-emerald-700'
      : currentUser?.kycStatus === 'rejected'
      ? 'bg-rose-50 text-rose-700'
      : 'bg-amber-50 text-amber-800';
    const kycLabel = partnerKycApproved
      ? 'KYC Verified'
      : currentUser?.kycStatus === 'rejected'
      ? 'Action Needed'
      : 'KYC Pending';

    return (
      <>
        <header className="no-print print:hidden sticky top-0 z-40 bg-white/95 backdrop-blur-md text-[#0F172A] border-b border-slate-100">
          <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2">
            {/* Brand */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-900 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
                <img
                  src="/zuggi-logo.png"
                  alt="Zuggi Partner Logo"
                  width={40}
                  height={40}
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-full object-contain p-1"
                />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-base font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap">
                    Zuggi Partner
                  </span>
                </div>
                <span className="text-[11px] text-[#64748B] font-medium block truncate">
                  {displayUser?.name || 'Driver & Fleet App'}
                </span>
              </div>
            </div>

            {/* Right: Live KYC Status Pill + Refresh + Help */}
            <div className="flex items-center gap-1.5 shrink-0">
              {currentUser && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${kycPillClass}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      partnerKycApproved
                        ? 'bg-emerald-500'
                        : currentUser?.kycStatus === 'rejected'
                        ? 'bg-rose-500'
                        : 'bg-amber-500'
                    }`}
                  />
                  <span>{kycLabel}</span>
                </span>
              )}

              {currentUser && (
                <button
                  type="button"
                  onClick={handleManualSync}
                  aria-label="Refresh status and loads"
                  title="Refresh"
                  className="min-h-[44px] min-w-[44px] rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                >
                  <ArrowRightLeft className={`w-4 h-4 ${refreshingSync ? 'animate-spin text-[#F97316]' : ''}`} />
                </button>
              )}

              {currentUser && onOpenSupport && (
                <button
                  type="button"
                  onClick={() => onOpenSupport()}
                  aria-label="Help & Support"
                  title="Help & Support"
                  className="relative min-h-[44px] min-w-[44px] rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                >
                  <LifeBuoy className="w-5 h-5 text-[#F97316]" />
                  {activeTicketsCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#F97316] text-white text-[10px] font-bold flex items-center justify-center">
                      {activeTicketsCount}
                    </span>
                  )}
                </button>
              )}

              {currentUser && (
                <button
                  type="button"
                  onClick={() => setShowNotifModal(true)}
                  aria-label="Notifications"
                  title="Notifications"
                  className="relative min-h-[44px] min-w-[44px] rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#F97316] text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>
              )}

              {!currentUser && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="min-h-[44px] px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all cursor-pointer"
                >
                  Partner Login
                </button>
              )}
            </div>
          </div>
        </header>

        {showNotifModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
            onClick={() => setShowNotifModal(false)}
          >
            <div
              className="bottom-sheet-panel bg-white rounded-t-[28px] sm:rounded-3xl max-w-md w-full shadow-[0_24px_60px_rgba(15,23,42,0.18)] border border-slate-100 overflow-hidden flex flex-col max-h-[85vh] text-[#0F172A]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center">
                <span className="w-10 h-1.5 rounded-full bg-slate-300" />
              </div>
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center">
                    <Bell className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight">Alerts &amp; Updates</h3>
                    <p className="text-xs text-[#64748B] tabular-nums">{notifications.length} notifications</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="min-h-[36px] text-xs px-3 rounded-full bg-orange-50 text-[#F97316] font-bold cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                  <button
                    onClick={() => setShowNotifModal(false)}
                    className="min-h-[44px] min-w-[44px] rounded-2xl text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-3 space-y-1">
                {notifications.length === 0 ? (
                  <div className="p-8 text-center text-[#64748B] text-xs space-y-2">
                    <Bell className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="font-bold text-[#0F172A]">No Notifications Yet</p>
                    <p className="text-xs">Load, trip, and KYC updates will appear here.</p>
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => logisticsStore.markNotificationAsRead(n.id)}
                      className={`p-3.5 rounded-2xl transition cursor-pointer text-xs ${
                        n.read ? 'bg-white hover:bg-slate-50 opacity-75' : 'bg-orange-50/70 hover:bg-orange-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
                          {!n.read && <span className="w-2 h-2 rounded-full bg-[#F97316] shrink-0" />}
                          {n.title}
                        </span>
                        <span className="text-[10px] text-[#64748B] shrink-0 font-mono tabular-nums">
                          {formatIstDateTime(n.timestamp)}
                        </span>
                      </div>
                      <p className="text-[#64748B] text-xs leading-relaxed pl-3.5">{n.message}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="p-4 bg-white border-t border-slate-100 safe-area-pb">
                <button
                  onClick={() => setShowNotifModal(false)}
                  className="w-full h-12 rounded-2xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-sm font-bold transition-all cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <header className="no-print print:hidden sticky top-0 z-40 bg-[#0B1120]/95 backdrop-blur-md text-white border-b border-slate-800/90 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Brand Logo & Name */}
          {!currentUser && portalMode === 'web' ? (
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/');
              }}
              className="flex items-center gap-2.5 shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] rounded-xl"
            >
              <div className="w-10 h-10 rounded-xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
                <img
                  src="/zuggi-logo.png"
                  alt="Zuggi Logo"
                  width={40}
                  height={40}
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-full object-contain p-0.5"
                />
              </div>
              <div className="flex flex-col leading-none">
                <span className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
                  Zuggi
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Northeast Freight
                </span>
              </div>
            </a>
          ) : (
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-10 h-10 rounded-xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shadow-md shrink-0">
                <img
                  src="/zuggi-logo.png"
                  alt={portalMode === 'partner' ? 'Zuggi Partner Logo' : 'Zuggi Logo'}
                  width={40}
                  height={40}
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-full object-contain p-0.5"
                />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-base sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
                    {portalMode === 'partner' ? 'Zuggi Partner' : 'Zuggi'}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider bg-[#F97316]/20 text-orange-300 border border-[#F97316]/40 whitespace-nowrap">
                    {portalMode === 'partner' ? 'Driver & Fleet' : 'Freight'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 hidden sm:block">
                  {portalMode === 'partner' ? 'Driver & Fleet Owner App' : 'Commercial Truck Dispatch'}
                </p>
              </div>
            </div>
          )}

          {/* Zone 2: Public Website Navigation Links (Signed-Out Web Portal) */}
          {!currentUser && portalMode === 'web' && (
            <nav
              aria-label="Primary website navigation"
              className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-300"
            >
              <a
                href="/freight"
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateSpa('/freight');
                }}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
              >
                Loads Board
              </a>
              <a
                href="/fleet"
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateSpa('/fleet');
                }}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
              >
                Fleet Types
              </a>
              <a
                href="/about"
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateSpa('/about');
                }}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
              >
                About
              </a>
              <a
                href="/contact"
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateSpa('/contact');
                }}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
              >
                Contact
              </a>
              <a
                href="/track"
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateSpa('/track');
                }}
                className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 font-bold transition-colors whitespace-nowrap shrink-0 py-1"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Track Load</span>
              </a>
              <a
                href="/partner"
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateSpa('/partner');
                }}
                className="hover:text-[#F97316] transition-colors whitespace-nowrap shrink-0 py-1"
              >
                Partner Network
              </a>
            </nav>
          )}

          {/* Zone 3: Right Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Active Portal Badge */}
            {currentUser && (
              <div className="hidden sm:flex items-center">
                {(currentUser.role === 'customer' || currentUser.role === 'shipper') && (
                  <a
                    href="/business/dashboard"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/business/dashboard');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>Business Desk</span>
                  </a>
                )}
                {(currentUser.role === 'driver' ||
                  currentUser.role === 'vehicle_owner' ||
                  currentUser.role === 'fleet_partner' ||
                  currentUser.role === 'transporter') && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-950/80 text-emerald-300 border border-emerald-800/80 text-xs font-bold whitespace-nowrap">
                    <Truck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Verified Partner</span>
                  </span>
                )}
                {displayUser && displayUser.role === 'admin' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-800 text-slate-100 border border-slate-700 text-xs font-semibold max-w-[340px] truncate">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                    <span className="truncate">
                      {displayUser.name || 'Admin'} (
                      {isSuperAdminUser(displayUser)
                        ? 'Super Admin'
                        : displayUser.designation || 'Staff'}
                      )
                      {isSuperAdminUser(displayUser) && displayUser.phone
                        ? ` • ${displayUser.phone}`
                        : ''}
                    </span>
                  </span>
                )}
              </div>
            )}

            {/* Partner Quick KYC Access */}
            {portalMode === 'partner' && currentUser && onOpenKyc && (
              <button
                onClick={onOpenKyc}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 text-xs font-bold transition cursor-pointer active:scale-95 whitespace-nowrap"
                title="KYC & Selfie Documents"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">KYC</span>
              </button>
            )}

            {/* Install Partner App Trigger */}
            {portalMode === 'partner' && !isInstalled && (
              <button
                onClick={() => (isInstallable ? void install() : onOpenInstall?.())}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F97316]/20 hover:bg-[#F97316]/30 border border-[#F97316]/45 text-orange-300 text-xs font-bold transition cursor-pointer active:scale-95 whitespace-nowrap"
                title="Install Zuggi Partner App"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}

            {/* Admin Portal Preview Switcher */}
            {portalMode === 'web' && isSuperAdminUser(currentUser) && (
              <button
                onClick={() => {
                  const switched = authService.switchRole('customer');
                  logisticsStore.setCurrentUser(switched);
                  showToast('Viewing Book a Truck Portal', 'info');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 text-xs font-bold transition cursor-pointer active:scale-95 whitespace-nowrap"
                title="Switch to Book a Truck Portal"
              >
                <Building2 className="w-3.5 h-3.5 text-[#F97316]" />
                <span className="hidden sm:inline">Shipper View</span>
                <ArrowRightLeft className="w-3 h-3 text-[#F97316] sm:hidden" />
              </button>
            )}

            {/* Notifications Trigger Button */}
            {currentUser && (
              <button
                onClick={() => setShowNotifModal(true)}
                className="relative p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition cursor-pointer flex items-center justify-center shrink-0"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-[#F97316] text-white text-[10px] font-black flex items-center justify-center shadow-md">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            {/* Support Quick Action */}
            {currentUser && onOpenSupport && (
              <button
                onClick={() => onOpenSupport()}
                className="hidden sm:flex items-center px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
                title="Operations Support (8:00 AM – 9:00 PM IST)"
              >
                <LifeBuoy className="w-3.5 h-3.5 text-[#F97316]" />
                <span className="ml-1.5">Support</span>
                {activeTicketsCount > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-[#F97316] text-white text-[10px] font-black">
                    {activeTicketsCount}
                  </span>
                )}
              </button>
            )}

            {/* Signed-In User Avatar & Logout OR Signed-Out CTAs */}
            {currentUser ? (
              <div className="flex items-center gap-1 sm:gap-2 pl-2 border-l border-slate-800 shrink-0">
                <button
                  onClick={onOpenProfile}
                  className="flex items-center gap-2 p-1 rounded-xl hover:bg-white/10 active:scale-95 transition cursor-pointer shrink-0"
                  title="Account Profile & Settings"
                  aria-label="Account Profile & Settings"
                >
                  {displayUser?.selfieUrl ? (
                    <img
                      src={displayUser.selfieUrl}
                      alt={displayUser.name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-[#F97316]/60 shrink-0 shadow-sm"
                    />
                  ) : (
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#F97316] flex items-center justify-center text-white font-black text-sm shrink-0 shadow-sm">
                      {displayUser?.name ? displayUser.name.charAt(0).toUpperCase() : <UserIcon className="w-4 h-4" />}
                    </div>
                  )}
                  <div className="hidden md:block text-left text-xs">
                    <div className="font-bold text-white truncate max-w-[130px]">{displayUser?.name}</div>
                    <div className="text-[10px] text-slate-400 truncate max-w-[130px] capitalize">
                      {displayUser?.role === 'customer' || displayUser?.role === 'shipper'
                        ? 'Shipper'
                        : isSuperAdminUser(displayUser)
                        ? displayUser?.phone || 'Super Admin'
                        : displayUser?.role.replace('_', ' ')}
                    </div>
                  </div>
                </button>

                <button
                  onClick={handleLogout}
                  className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition cursor-pointer shrink-0 flex items-center justify-center"
                  title="Log Out"
                  aria-label="Log Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {portalMode === 'web' && (
                  <a
                    href={getCustomerWhatsAppLoadUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-400/50 text-emerald-300 hover:bg-emerald-500/15 hover:text-emerald-200 text-xs font-bold transition whitespace-nowrap shrink-0"
                  >
                    <WhatsAppIcon className="w-4 h-4 shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                )}

                {portalMode === 'web' ? (
                  <>
                    <button
                      type="button"
                      onClick={onOpenPostLoad || onOpenAuth}
                      className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs sm:text-sm font-extrabold transition cursor-pointer shadow-md shadow-orange-600/25 whitespace-nowrap shrink-0"
                    >
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>Post a Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border border-slate-600/80 hover:border-slate-400 text-slate-200 hover:text-white hover:bg-white/10 text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <LogIn className="w-3.5 h-3.5 shrink-0" />
                      <span>Sign In</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs sm:text-sm font-bold transition cursor-pointer shadow-md shadow-orange-600/25 whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-4 h-4 shrink-0" />
                    <span>Partner Login</span>
                  </button>
                )}

                {portalMode === 'web' && (
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen((v) => !v)}
                    aria-label="Toggle navigation menu"
                    className="lg:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Public Navigation Drawer */}
        {!currentUser && portalMode === 'web' && mobileMenuOpen && (
          <div className="lg:hidden bg-[#0B1120] border-t border-slate-800 px-4 py-4 space-y-2">
            <a
              href="#book-truck"
              onClick={(e) => {
                e.preventDefault();
                scrollToLandingSection('book-truck', '/');
              }}
              className="block px-3 py-2.5 rounded-xl text-base font-semibold text-slate-200 hover:bg-white/5"
            >
              Book Truck
            </a>
            <a
              href="/freight"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/freight');
              }}
              className="block px-3 py-2.5 rounded-xl text-base font-semibold text-slate-200 hover:bg-white/5"
            >
              Loads Board
            </a>
            <a
              href="/fleet"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/fleet');
              }}
              className="block px-3 py-2.5 rounded-xl text-base font-semibold text-slate-200 hover:bg-white/5"
            >
              Fleet Types
            </a>
            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/about');
              }}
              className="block px-3 py-2.5 rounded-xl text-base font-semibold text-slate-200 hover:bg-white/5"
            >
              About Zuggi
            </a>
            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/contact');
              }}
              className="block px-3 py-2.5 rounded-xl text-base font-semibold text-slate-200 hover:bg-white/5"
            >
              Contact Dispatch Desk
            </a>
            <a
              href="/track"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/track');
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-base font-bold text-emerald-300 hover:bg-white/5"
            >
              <Navigation className="w-4 h-4" />
              <span>Track Load (Live Map)</span>
            </a>
            <a
              href="/partner"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigateSpa('/partner');
              }}
              className="block px-3 py-2.5 rounded-xl text-base font-semibold text-orange-300 hover:bg-white/5"
            >
              Register Fleet / Join Partner Network
            </a>
            <a
              href={getCustomerWhatsAppLoadUrl()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-2 w-full min-h-[48px] mt-2 rounded-xl border border-emerald-400/50 text-emerald-300 font-bold text-base"
            >
              <WhatsAppIcon className="w-5 h-5" />
              <span>Post Load on WhatsApp</span>
            </a>
          </div>
        )}
      </header>

      {/* FULL NOTIFICATIONS MODAL */}
      {showNotifModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 animate-fadeIn"
          onClick={() => setShowNotifModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh] mt-12 sm:mt-0 text-[#0B1120]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-[#0B1120] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#F97316] flex items-center justify-center text-white">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">Logistics Alerts &amp; Updates</h3>
                  <p className="text-[11px] text-slate-400">{notifications.length} notifications</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-orange-200 font-bold cursor-pointer transition"
                  >
                    Mark All Read
                  </button>
                )}
                <button
                  onClick={() => setShowNotifModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs space-y-2">
                  <Bell className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="font-semibold text-slate-700">No Notifications Yet</p>
                  <p className="text-[11px] text-slate-400">
                    Updates regarding your loads, bids, and trips will appear here.
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => logisticsStore.markNotificationAsRead(n.id)}
                    className={`p-3.5 rounded-xl transition cursor-pointer text-xs ${
                      n.read ? 'bg-white hover:bg-slate-50 opacity-75' : 'bg-orange-50/70 hover:bg-orange-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="font-extrabold text-sm text-[#0B1120] flex items-center gap-1.5">
                        {!n.read && <span className="w-2 h-2 rounded-full bg-[#F97316] shrink-0" />}
                        {n.title}
                      </span>
                      <span className="text-[10px] text-slate-500 shrink-0 font-medium font-mono">
                        {formatIstDateTime(n.timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-600 text-xs leading-relaxed pl-3.5">{n.message}</p>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 text-center">
              <button
                onClick={() => setShowNotifModal(false)}
                className="w-full py-2.5 rounded-xl bg-[#0B1120] hover:bg-slate-900 text-white text-xs font-bold transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
