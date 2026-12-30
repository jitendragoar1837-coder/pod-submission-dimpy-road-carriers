import React from 'react';
import {
  Home,
  PlusCircle,
  Truck,
  Users,
  FileText,
  Clock,
  Package,
  IndianRupee,
  BookOpen,
  BarChart3,
  Bell,
  Settings,
  LogOut,
  Power,
  X,
  ArrowLeftRight,
  Crown,
} from 'lucide-react';
import type { NavKey } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface SidebarProps {
  activeNav: NavKey;
  unreadNotifications: number;
  pendingApprovalCount?: number;
  collapsed: boolean;
  mobileOpen: boolean;
  onSelectNav: (nav: NavKey) => void;
  onCloseMobile: () => void;
  onSwitchToOwner?: () => void;
  onLogoutClick: () => void;
}

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: 'notifications' | 'owners';
}> = [
  { key: 'dashboard', label: 'Dashboard', mobileLabel: 'Dashboard', icon: Home },
  { key: 'new_trip', label: 'New Trip', mobileLabel: 'New Trip Entry', icon: PlusCircle },
  { key: 'trips', label: 'All Trips', mobileLabel: 'All Trips', icon: Truck },
  {
    key: 'owners',
    label: 'Transport Owners',
    mobileLabel: 'Transport Owners',
    icon: Users,
    badge: 'owners',
  },
  { key: 'pod', label: 'POD Management', mobileLabel: 'POD Management', icon: FileText },
  {
    key: 'pod_pending_report',
    label: 'POD Pending Report',
    mobileLabel: 'POD Pending Report',
    icon: Clock,
  },
  { key: 'courier', label: 'Courier / Docket', mobileLabel: 'Courier / Docket', icon: Package },
  {
    key: 'payments',
    label: 'Payment Transfer',
    mobileLabel: 'Payment Transfer & UTR',
    icon: IndianRupee,
  },
  { key: 'ledger', label: 'Owner Ledger', mobileLabel: 'Owner Ledger', icon: BookOpen },
  { key: 'reports', label: 'Reports', mobileLabel: 'Reports', icon: BarChart3 },
  {
    key: 'notifications',
    label: 'Notifications',
    mobileLabel: 'Notifications',
    icon: Bell,
    badge: 'notifications',
  },
  { key: 'settings', label: 'Settings', mobileLabel: 'Account Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  unreadNotifications,
  pendingApprovalCount = 0,
  collapsed,
  mobileOpen,
  onSelectNav,
  onCloseMobile,
  onSwitchToOwner,
  onLogoutClick,
}) => {
  const handleNavClick = (key: NavKey) => {
    onSelectNav(key);
    onCloseMobile();
  };

  const getBadgeCount = (badge?: 'notifications' | 'owners') => {
    if (badge === 'notifications') return unreadNotifications;
    if (badge === 'owners') return pendingApprovalCount;
    return 0;
  };

  // Preserved Desktop Navy Sidebar (upgraded to circular POD document logo)
  const renderDesktopSidebar = () => (
    <div
      className="flex flex-col h-full text-white select-none"
      style={{
        background: 'linear-gradient(180deg, #022663 0%, #001B4A 52%, #001233 100%)',
      }}
    >
      <div
        className={`relative flex flex-col items-center shrink-0 ${
          collapsed ? 'px-2 pt-5 pb-4' : 'px-5 pt-5 pb-4'
        }`}
      >
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="focus-visible:outline-white rounded-full transition-transform active:scale-[0.98]"
          aria-label="Go to DRC POD Dashboard"
        >
          <BrandLogo variant="circular" compact={collapsed} />
        </button>
        {!collapsed && (
          <div className="mt-2.5 text-center">
            <p className="text-[18px] font-extrabold italic tracking-tight text-white leading-none">
              DRC <span className="text-[#FF8C1A]">POD</span>
            </p>
            <p className="mt-1 text-[11px] font-semibold text-white/85 leading-tight">
              Dimpy Road Carrier Hyderabad
            </p>
          </div>
        )}
      </div>

      <nav
        aria-label="Main navigation"
        className="flex-1 overflow-y-auto sidebar-scroll px-2.5 space-y-0.5 pb-4"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const badgeCount = getBadgeCount(item.badge);
          const isActive =
            activeNav === item.key ||
            (item.key === 'trips' && activeNav === 'trip_details');

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavClick(item.key)}
              title={collapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center rounded-xl text-left transition-all duration-150 ${
                collapsed ? 'justify-center px-2 py-2.5 relative' : 'justify-between gap-2 px-3 py-2.5'
              } ${
                isActive
                  ? 'bg-[#FF7A00] text-white font-bold shadow-[0_4px_14px_rgba(255,122,0,0.38)]'
                  : 'text-white/92 font-semibold hover:bg-white/10'
              }`}
            >
              <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-3'}`}>
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && (
                  <span className="text-[13.5px] leading-snug whitespace-nowrap truncate">
                    {item.label}
                  </span>
                )}
              </span>

              {badgeCount > 0 && (
                <span
                  className={`${
                    collapsed
                      ? 'absolute top-1.5 right-2 min-w-[16px] h-[16px] text-[9px]'
                      : 'min-w-[20px] h-[20px] text-[11px]'
                  } px-1 rounded-full bg-[#E51616] text-white font-bold flex items-center justify-center leading-none tabular-nums`}
                >
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              )}
            </button>
          );
        })}

        {!collapsed && (
          <div className="pt-2.5">
            <PWAInstallButton variant="sidebar" />
          </div>
        )}
      </nav>

      <div className="shrink-0 px-3 pb-5 pt-3 border-t border-white/20 mx-2.5 space-y-1">
        {onSwitchToOwner && (
          <button
            type="button"
            onClick={() => {
              onSwitchToOwner();
              onCloseMobile();
            }}
            title={collapsed ? 'Owner Portal' : undefined}
            className={`w-full flex items-center rounded-xl text-white/85 hover:text-white hover:bg-white/10 transition-colors font-medium ${
              collapsed ? 'justify-center py-2.5' : 'gap-3 px-2.5 py-2'
            }`}
          >
            <ArrowLeftRight className="w-[17px] h-[17px] shrink-0" />
            {!collapsed && <span className="text-[13px] whitespace-nowrap">Owner Portal</span>}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onLogoutClick();
            onCloseMobile();
          }}
          title={collapsed ? 'Logout' : undefined}
          className={`w-full flex items-center rounded-xl text-white/90 hover:bg-white/10 transition-colors font-semibold ${
            collapsed ? 'justify-center py-2.5' : 'gap-3 px-2.5 py-2'
          }`}
        >
          <Power className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span className="text-[13.5px] whitespace-nowrap">Logout</span>}
        </button>
      </div>
    </div>
  );

  // Approved Mobile Slide-Out Drawer matching attached Admin Mobile Reference
  const renderMobileDrawer = () => (
    <div className="flex flex-col h-full bg-white text-[#002057] select-none overflow-hidden">
      {/* Curved Navy Header with Orange Arc */}
      <div className="relative shrink-0 bg-[#002057] pt-safe">
        <div className="px-4 pt-5 pb-7 flex items-center gap-3.5 relative z-10">
          <BrandLogo variant="circular" compact={false} className="w-[62px] h-[62px] p-1 shrink-0" />
          <div className="min-w-0 flex-1 pr-6">
            <p className="text-[20px] font-extrabold tracking-tight text-white leading-none">
              DRC POD
            </p>
            <p className="text-[11px] font-medium text-white/85 mt-1 leading-tight">
              Dimpy Road Carrier Hyderabad
            </p>
            <span className="inline-flex items-center gap-1 mt-2 rounded-full bg-[#FF7A00] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-sm">
              <Crown className="w-3 h-3" />
              Admin Panel
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="absolute top-3 right-3 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {/* Subtle Orange & White Curved Wave Divider */}
        <svg
          viewBox="0 0 320 26"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="block w-full h-[22px] -mb-px"
        >
          <path d="M0,18 Q160,32 320,2 L320,26 L0,26 Z" fill="#FF7A00" />
          <path d="M0,22 Q170,34 320,8 L320,26 L0,26 Z" fill="#FFFFFF" />
        </svg>
      </div>

      {/* White Navigation Items */}
      <nav
        aria-label="Mobile admin navigation"
        className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const badgeCount = getBadgeCount(item.badge);
          const isActive =
            activeNav === item.key ||
            (item.key === 'trips' && activeNav === 'trip_details');

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavClick(item.key)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 min-h-[44px] text-left transition-colors ${
                isActive
                  ? 'bg-[#FFEFE2] text-[#D94E00] font-extrabold'
                  : 'text-[#0B1F3A] font-semibold hover:bg-[#F3F7FD] active:bg-[#E8F0FA]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-[19px] h-[19px] shrink-0 ${
                    isActive ? 'text-[#E55800]' : 'text-[#002057]'
                  }`}
                />
                <span className="text-[14px] leading-snug truncate">{item.mobileLabel}</span>
              </span>

              {badgeCount > 0 && (
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#E51616] text-white text-[11px] font-extrabold flex items-center justify-center leading-none tabular-nums shrink-0">
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              )}
            </button>
          );
        })}

        {onSwitchToOwner && (
          <button
            type="button"
            onClick={() => {
              onSwitchToOwner();
              onCloseMobile();
            }}
            className="w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 min-h-[44px] text-left text-[#0B65E8] font-bold hover:bg-[#EEF5FF] mt-1"
          >
            <ArrowLeftRight className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[13.5px] truncate">Owner Portal Preview</span>
          </button>
        )}
      </nav>

      {/* Bottom Logout Button */}
      <div className="shrink-0 px-4 pt-2 pb-safe border-t border-[#EBF0F7]">
        <button
          type="button"
          onClick={() => {
            onLogoutClick();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#FDECEC] hover:bg-[#FADADA] active:bg-[#F5C7C7] text-[#C81E1E] font-extrabold text-[14.5px] py-3 min-h-[46px] transition-colors mb-1"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[78px]' : 'w-[248px]'
        }`}
      >
        {renderDesktopSidebar()}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
        >
          <div
            className="fixed inset-0 bg-[#001433]/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-[290px] max-w-[85vw] h-[100dvh] shadow-2xl z-10">
            {renderMobileDrawer()}
          </aside>
        </div>
      )}
    </>
  );
};
