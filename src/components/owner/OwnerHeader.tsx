import React, { useEffect, useRef, useState } from 'react';
import {
  Menu,
  ChevronDown,
  Bell,
  User,
  CheckCheck,
  AlertTriangle,
  CheckCircle2,
  Info,
  Settings,
  Power,
  ArrowLeftRight,
  Building2,
  RefreshCw,
} from 'lucide-react';
import type { ComputedNotification, OwnerNavKey } from '../../types';
import type { UserProfile } from '../../firebase/firestore';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { BrandLogo } from '../common/BrandLogo';

interface OwnerHeaderProps {
  owner: UserProfile;
  approvedOwners: UserProfile[];
  notifications: ComputedNotification[];
  refreshing?: boolean;
  onRefresh: () => void;
  onToggleSidebar: () => void;
  onMarkAllRead: () => void;
  onNotificationClick: (item: ComputedNotification) => void;
  onNavigate: (nav: OwnerNavKey) => void;
  onSwitchOwner?: (ownerUid: string) => void;
  onSwitchToAdmin?: () => void;
  onLogoutClick: () => void;
}

export const OwnerHeader: React.FC<OwnerHeaderProps> = ({
  owner,
  approvedOwners,
  notifications,
  refreshing,
  onRefresh,
  onToggleSidebar,
  onMarkAllRead,
  onNotificationClick,
  onNavigate,
  onSwitchOwner,
  onSwitchToAdmin,
  onLogoutClick,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const displayName = owner.companyName?.trim() || owner.name?.trim() || owner.email;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
      className="sticky top-0 z-30 min-h-[64px] sm:min-h-[70px] py-2 px-2.5 sm:px-5 lg:px-7 flex items-center justify-between gap-2 sm:gap-3 pt-safe shadow-[0_4px_16px_rgba(0,20,51,0.22)]"
      style={{
        background: 'linear-gradient(180deg, #022663 0%, #001B4A 100%)',
      }}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation menu"
          className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-white hover:bg-white/10 transition-colors shrink-0"
        >
          <Menu className="w-5 h-5 sm:w-[22px] sm:h-[22px]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          aria-label="Go to Transport Owner Dashboard"
          className="shrink-0 rounded-full focus-visible:outline-white"
        >
          <BrandLogo variant="circular" compact className="w-10 h-10 sm:w-11 sm:h-11 ring-white/90" />
        </button>

        <div className="flex flex-col items-start justify-center min-w-0 leading-tight gap-0.5">
          <h1 className="text-[16px] sm:text-[19px] lg:text-[21px] font-extrabold text-white tracking-tight leading-none">
            POD Submission
          </h1>
          <span className="inline-block rounded-full bg-[#FF7A00] px-2 sm:px-2.5 py-[3px] text-[9.5px] sm:text-[11px] font-bold text-white leading-tight shadow-[0_2px_6px_rgba(255,122,0,0.35)]">
            Dimpy Road Carrier Hyderabad
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh trips and payments"
          className="hidden sm:flex min-w-[38px] min-h-[38px] items-center justify-center rounded-xl text-white/90 hover:bg-white/10 disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#FF991A]' : ''}`} />
        </button>

        <PWAInstallButton variant="header" />

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label={`Owner notifications, ${unreadCount} unread`}
            aria-expanded={notifOpen}
            className="relative min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-white hover:bg-white/10 transition-colors"
          >
            <Bell className="w-[20px] h-[20px] sm:w-[21px] sm:h-[21px] text-white" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#E51616] text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums ring-2 ring-[#022663]">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-[-44px] sm:right-0 mt-2 w-[312px] sm:w-[350px] bg-white border border-[#DCE5F1] rounded-2xl shadow-2xl overflow-hidden z-50">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8EEF6]">
                <h3 className="text-sm font-bold text-[#002057]">Alerts & Updates</h3>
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
              <div className="max-h-[300px] overflow-y-auto divide-y divide-[#EFF3F8]">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[#526581]">
                    No pending notifications.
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
              setNotifOpen(false);
            }}
            aria-expanded={profileOpen}
            className="flex items-center gap-2 pl-0.5 pr-0.5 sm:pr-2 py-1 rounded-xl hover:bg-white/10 transition-colors"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white text-[#002057] flex items-center justify-center shrink-0 shadow-sm">
              <User className="w-[18px] h-[18px] sm:w-5 sm:h-5 fill-[#002057]" />
            </div>
            <div className="hidden sm:flex flex-col text-left leading-tight max-w-[165px]">
              <span className="text-[13px] font-bold text-white truncate">
                {displayName}
              </span>
              <span className="text-[11px] font-medium text-white/75 whitespace-nowrap">
                Transport Owner
              </span>
            </div>
            <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-white/80" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-white border border-[#DCE5F1] rounded-2xl shadow-2xl py-2 z-50">
              <div className="px-4 py-2.5 border-b border-[#EDF2F7]">
                <p className="text-sm font-bold text-[#002057] truncate">{displayName}</p>
                <p className="text-xs font-mono text-[#526581] mt-0.5 truncate">
                  {owner.ownerCode ? `ID: ${owner.ownerCode}` : owner.email}
                </p>
              </div>

              {onSwitchOwner && approvedOwners.length > 0 && (
                <div className="px-4 py-2 border-b border-[#EDF2F7]">
                  <p className="text-[11px] font-bold text-[#64748B] mb-1.5 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    Preview approved owner
                  </p>
                  <select
                    aria-label="Switch preview transport owner"
                    value={owner.uid}
                    onChange={(e) => {
                      onSwitchOwner(e.target.value);
                      setProfileOpen(false);
                    }}
                    className="w-full rounded-lg border border-[#CBD7E6] bg-[#F8FAFD] px-2.5 py-2 text-xs font-semibold text-[#0B1F3A]"
                  >
                    {approvedOwners.map((o) => (
                      <option key={o.uid} value={o.uid}>
                        {o.companyName || o.name} {o.ownerCode ? `(${o.ownerCode})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onRefresh();
                  setProfileOpen(false);
                }}
                disabled={refreshing}
                className="sm:hidden w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-medium text-[#0B1F3A] hover:bg-[#F5F8FD] disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 text-[#526581] ${refreshing ? 'animate-spin text-[#0B65E8]' : ''}`} />
                Refresh Data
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
                Profile & Settings
              </button>

              {onSwitchToAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onSwitchToAdmin();
                    setProfileOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-[#0B65E8] hover:bg-[#EEF4FC]"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  Switch to Admin Dashboard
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
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
