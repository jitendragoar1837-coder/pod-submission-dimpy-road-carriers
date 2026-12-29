import React from 'react';
import {
  Home,
  Truck,
  CloudUpload,
  Package,
  IndianRupee,
  BookOpen,
  Bell,
  Settings,
  Power,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import type { OwnerNavKey } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface OwnerSidebarProps {
  activeNav: OwnerNavKey;
  unreadNotifications: number;
  collapsed: boolean;
  mobileOpen: boolean;
  onSelectNav: (nav: OwnerNavKey) => void;
  onCloseMobile: () => void;
  onSwitchToAdmin?: () => void;
  onLogoutClick: () => void;
}

const OWNER_NAV_ITEMS: Array<{
  key: OwnerNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: boolean;
}> = [
  { key: 'dashboard', label: 'Dashboard', icon: Home },
  { key: 'trips', label: 'My Trips', icon: Truck },
  { key: 'upload_pod', label: 'Upload POD', icon: CloudUpload },
  { key: 'courier', label: 'Courier / Docket', icon: Package },
  { key: 'payments', label: 'Payments & UTR', icon: IndianRupee },
  { key: 'ledger', label: 'My Ledger', icon: BookOpen },
  { key: 'notifications', label: 'Notifications', icon: Bell, badge: true },
];

export const OwnerSidebar: React.FC<OwnerSidebarProps> = ({
  activeNav,
  unreadNotifications,
  collapsed,
  mobileOpen,
  onSelectNav,
  onCloseMobile,
  onSwitchToAdmin,
  onLogoutClick,
}) => {
  const handleSelect = (key: OwnerNavKey) => {
    onSelectNav(key);
    onCloseMobile();
  };

  const renderContent = (isMobileDrawer: boolean) => {
    const isNarrow = collapsed && !isMobileDrawer;

    return (
      <div
        className="flex flex-col h-full text-white select-none"
        style={{
          background: 'linear-gradient(180deg, #022663 0%, #001B4A 55%, #001233 100%)',
        }}
      >
        <div
          className={`relative flex flex-col items-center shrink-0 ${
            isNarrow ? 'px-2 pt-5 pb-4' : 'px-5 pt-4 pb-5'
          }`}
        >
          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="focus-visible:outline-white rounded-full transition-transform active:scale-[0.98]"
            aria-label="Go to Transport Owner Dashboard"
          >
            <BrandLogo variant="circular" compact={isNarrow} />
          </button>
          {!isNarrow && (
            <div className="mt-2.5 flex flex-col items-center text-center gap-1">
              <p className="text-[16px] font-extrabold tracking-tight text-white leading-tight">
                POD Submission
              </p>
              <span className="inline-block rounded-full bg-[#FF7A00] px-2.5 py-0.5 text-[10.5px] font-bold text-white leading-tight">
                Dimpy Road Carrier Hyderabad
              </span>
            </div>
          )}
        </div>

        <nav
          aria-label="Transport owner navigation"
          className="flex-1 overflow-y-auto sidebar-scroll px-2.5 space-y-1 pb-4"
        >
          {OWNER_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.key;

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelect(item.key)}
                title={isNarrow ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center rounded-xl text-left transition-all duration-150 ${
                  isNarrow
                    ? 'justify-center px-2 py-3 relative'
                    : 'justify-between gap-2 px-3.5 py-2.5'
                } ${
                  isActive
                    ? 'bg-[#FF7A00] text-white font-bold shadow-[0_4px_14px_rgba(255,122,0,0.38)]'
                    : 'text-white/92 font-semibold hover:bg-white/10'
                }`}
              >
                <span className={`flex items-center min-w-0 ${isNarrow ? '' : 'gap-3.5'}`}>
                  <Icon className="w-[19px] h-[19px] shrink-0" />
                  {!isNarrow && (
                    <span className="text-[14px] leading-snug whitespace-nowrap truncate">
                      {item.label}
                    </span>
                  )}
                </span>
                {item.badge && unreadNotifications > 0 && (
                  <span
                    className={`${
                      isNarrow
                        ? 'absolute top-1.5 right-2 min-w-[16px] h-[16px] text-[9px]'
                        : 'min-w-[20px] h-[20px] text-[11px]'
                    } px-1 rounded-full bg-[#E51616] text-white font-bold flex items-center justify-center leading-none tabular-nums`}
                  >
                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}

          {!isNarrow && (
            <div className="pt-2">
              <PWAInstallButton variant="sidebar" />
            </div>
          )}
        </nav>

        <div className="shrink-0 px-2.5 pb-5 pt-3 border-t border-white/20 mx-2.5 space-y-1">
          <button
            type="button"
            onClick={() => handleSelect('settings')}
            title={isNarrow ? 'Profile & Settings' : undefined}
            aria-current={activeNav === 'settings' ? 'page' : undefined}
            className={`w-full flex items-center rounded-xl text-left transition-colors font-semibold ${
              isNarrow ? 'justify-center py-2.5' : 'gap-3.5 px-2.5 py-2.5'
            } ${
              activeNav === 'settings'
                ? 'bg-[#FF7A00] text-white font-bold'
                : 'text-white/92 hover:bg-white/10'
            }`}
          >
            <Settings className="w-[19px] h-[19px] shrink-0" />
            {!isNarrow && <span className="text-[14px] whitespace-nowrap">Profile & Settings</span>}
          </button>

          {onSwitchToAdmin && (
            <button
              type="button"
              onClick={() => {
                onSwitchToAdmin();
                onCloseMobile();
              }}
              title={isNarrow ? 'Switch to Admin View' : undefined}
              className={`w-full flex items-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors font-medium ${
                isNarrow ? 'justify-center py-2.5' : 'gap-3.5 px-2.5 py-2'
              }`}
            >
              <ArrowLeftRight className="w-[17px] h-[17px] shrink-0" />
              {!isNarrow && <span className="text-[13px] whitespace-nowrap">Admin View</span>}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onLogoutClick();
              onCloseMobile();
            }}
            title={isNarrow ? 'Logout' : undefined}
            className={`w-full flex items-center rounded-xl text-white/90 hover:bg-white/10 transition-colors font-semibold ${
              isNarrow ? 'justify-center py-2.5' : 'gap-3.5 px-2.5 py-2.5'
            }`}
          >
            <Power className="w-[19px] h-[19px] shrink-0" />
            {!isNarrow && <span className="text-[14px] whitespace-nowrap">Logout</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[78px]' : 'w-[248px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Owner navigation drawer"
        >
          <div
            className="fixed inset-0 bg-[#001433]/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-[272px] max-w-[84vw] h-full shadow-2xl z-10">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
