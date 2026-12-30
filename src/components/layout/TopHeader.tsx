import React, { useEffect, useRef, useState } from 'react';
import {
  Menu,
  Calendar,
  ChevronDown,
  Bell,
  User,
  CheckCheck,
  AlertTriangle,
  CheckCircle2,
  Info,
  Settings,
  Power,
  Smartphone,
  ArrowLeftRight,
  RefreshCw,
} from 'lucide-react';
import type { ComputedNotification, DateRangeKey, NavKey } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

export const LIVE_DATE_RANGES: Array<{ key: DateRangeKey; label: string }> = [
  { key: 'all', label: 'All Time Records' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last30', label: 'Last 30 Days' },
  { key: 'last90', label: 'Last 90 Days' },
  { key: 'y2027', label: 'FY 2027 (Jan–Dec)' },
];

interface TopHeaderProps {
  dateRange: DateRangeKey;
  notifications: ComputedNotification[];
  refreshing?: boolean;
  onRefresh: () => void;
  onChangeDateRange: (range: DateRangeKey) => void;
  onToggleSidebar: () => void;
  onMarkAllRead: () => void;
  onNotificationClick: (item: ComputedNotification) => void;
  onNavigate: (nav: NavKey) => void;
  onSwitchToOwner?: () => void;
  onLogoutClick: () => void;
  adminName?: string;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  dateRange,
  notifications,
  refreshing,
  onRefresh,
  onChangeDateRange,
  onToggleSidebar,
  onMarkAllRead,
  onNotificationClick,
  onNavigate,
  onSwitchToOwner,
  onLogoutClick,
  adminName = 'Jitendra',
}) => {
  const [dateOpen, setDateOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const headerRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeRange =
    LIVE_DATE_RANGES.find((r) => r.key === dateRange) ?? LIVE_DATE_RANGES[0];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setDateOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDateOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 min-h-[58px] sm:h-[64px] bg-white border-b border-[#DCE5F1] px-2.5 sm:px-5 lg:px-7 flex items-center justify-between gap-1.5 sm:gap-3 pt-safe"
    >
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation menu"
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#002057] hover:bg-[#EEF3FA] transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile Circular POD Logo + Brand Title */}
        <div className="flex items-center gap-2 min-w-0 lg:hidden">
          <BrandLogo variant="circular" compact className="w-9 h-9 p-0.5 ring-0 shadow-xs" />
          <div className="min-w-0 leading-none">
            <p className="text-[16px] sm:text-[18px] font-extrabold italic tracking-tight whitespace-nowrap">
              <span className="text-[#002057]">DRC </span>
              <span className="text-[#D91E18]">POD</span>
            </p>
            <p className="text-[10px] font-semibold text-[#526581] whitespace-nowrap truncate mt-0.5 hidden min-[350px]:block">
              Dimpy Road Carrier Hyderabad
            </p>
          </div>
        </div>

        {/* Desktop Brand Title */}
        <div className="hidden lg:flex items-center min-w-0">
          <span className="text-[21px] font-extrabold italic tracking-tight whitespace-nowrap leading-none">
            <span className="text-[#002057]">DRC </span>
            <span className="text-[#D91E18]">POD</span>
          </span>
          <span className="text-[#002057]/50 mx-2 font-bold">–</span>
          <span className="text-[16.5px] font-bold italic text-[#002057] whitespace-nowrap truncate leading-none">
            Dimpy Road Carrier Hyderabad
          </span>
        </div>
      </div>

      <div className="flex items-center gap-0.5 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh Firebase data"
          title="Refresh live data"
          className="hidden sm:flex min-w-[38px] min-h-[38px] items-center justify-center rounded-xl text-[#002057] hover:bg-[#EEF3FA] disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#0B65E8]' : ''}`} />
        </button>

        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => {
              setDateOpen((prev) => !prev);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
            aria-expanded={dateOpen}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F5F8FD] text-[12.5px] font-semibold text-[#0B1F3A] transition-colors whitespace-nowrap"
          >
            <Calendar className="w-4 h-4 text-[#002057] shrink-0" />
            <span>{activeRange.label}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#526581] shrink-0" />
          </button>

          {dateOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-white border border-[#DCE5F1] rounded-2xl shadow-xl py-1.5 z-50">
              {LIVE_DATE_RANGES.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    onChangeDateRange(opt.key);
                    setDateOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-[13px] transition-colors ${
                    opt.key === dateRange
                      ? 'bg-[#EEF4FC] text-[#002057] font-bold'
                      : 'text-[#334663] font-medium hover:bg-[#F5F8FD]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <PWAInstallButton variant="header" />

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setDateOpen(false);
              setProfileOpen(false);
            }}
            aria-label={`Notifications, ${unreadCount} unread`}
            aria-expanded={notifOpen}
            className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#0B1F3A] hover:bg-[#EEF3FA] transition-colors"
          >
            <Bell className="w-[20px] h-[20px] fill-[#0B1F3A] text-[#0B1F3A]" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E51616] text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums ring-2 ring-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed sm:absolute left-2.5 right-2.5 sm:left-auto sm:right-0 top-[62px] sm:top-auto sm:mt-2 sm:w-[356px] bg-white border border-[#DCE5F1] rounded-2xl shadow-2xl overflow-hidden z-50">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8EEF6]">
                <h3 className="text-sm font-bold text-[#002057]">Notifications</h3>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B65E8] hover:underline"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('notifications');
                      setNotifOpen(false);
                    }}
                    className="text-xs font-bold text-[#FF7A00] hover:underline"
                  >
                    View all
                  </button>
                </div>
              </div>
              <div className="max-h-[320px] overflow-y-auto divide-y divide-[#EFF3F8]">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[#526581]">
                    All caught up. No active alerts right now.
                  </p>
                ) : (
                  notifications.slice(0, 8).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNotificationClick(item);
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-[#F5F8FD] ${
                        item.read ? 'bg-white' : 'bg-[#F3F7FE]'
                      }`}
                    >
                      <span className="mt-0.5 shrink-0">
                        {item.severity === 'alert' ? (
                          <AlertTriangle className="w-4 h-4 text-[#E51616]" />
                        ) : item.severity === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-[#FF7A00]" />
                        ) : item.severity === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-[#0B8F08]" />
                        ) : (
                          <Info className="w-4 h-4 text-[#0B65E8]" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[12.5px] leading-snug text-[#0B1F3A] ${
                            item.read ? 'font-medium' : 'font-bold'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[11.5px] text-[#526581] mt-0.5 leading-snug line-clamp-2">
                          {item.description}
                        </p>
                        <p className="text-[11px] text-[#7A8DA8] mt-1">{item.timeLabel}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setDateOpen(false);
              setNotifOpen(false);
            }}
            aria-expanded={profileOpen}
            className="flex items-center gap-2 pl-1 pr-1 sm:pr-2 py-1 rounded-xl hover:bg-[#EEF3FA] transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-[#002057] sm:bg-[#0B65E8] text-white flex items-center justify-center shrink-0 shadow-sm">
              <User className="w-5 h-5" />
            </div>
            <div className="hidden sm:flex flex-col text-left leading-tight">
              <span className="text-[13px] font-bold text-[#002057] whitespace-nowrap">
                {adminName}
              </span>
              <span className="text-[11px] font-medium text-[#526581] whitespace-nowrap">
                Super Admin
              </span>
            </div>
            <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-[#526581]" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white border border-[#DCE5F1] rounded-2xl shadow-xl py-1.5 z-50">
              <div className="px-4 py-2.5 border-b border-[#EDF2F7]">
                <p className="text-sm font-bold text-[#002057]">{adminName}</p>
                <p className="text-xs text-[#526581]">Super Admin · Dimpy Road Carrier Hyderabad</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onRefresh();
                  setProfileOpen(false);
                }}
                className="sm:hidden w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-[#0B1F3A] hover:bg-[#F5F8FD]"
              >
                <RefreshCw className={`w-4 h-4 text-[#526581] ${refreshing ? 'animate-spin text-[#0B65E8]' : ''}`} />
                Refresh Live Data
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-[#0B1F3A] hover:bg-[#F5F8FD]"
              >
                <Settings className="w-4 h-4 text-[#526581]" />
                Settings & Alerts
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-[#0B1F3A] hover:bg-[#F5F8FD]"
              >
                <Smartphone className="w-4 h-4 text-[#526581]" />
                Install Mobile App
              </button>
              {onSwitchToOwner && (
                <button
                  type="button"
                  onClick={() => {
                    onSwitchToOwner();
                    setProfileOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-[#FF7A00] hover:bg-[#FFF6ED]"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  Owner Portal Preview
                </button>
              )}
              <div className="my-1 border-t border-[#EDF2F7]" />
              <button
                type="button"
                onClick={() => {
                  onLogoutClick();
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-[#D91E18] hover:bg-[#FEF2F2]"
              >
                <Power className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
