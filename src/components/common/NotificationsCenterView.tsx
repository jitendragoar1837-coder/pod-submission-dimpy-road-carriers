import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  BellOff,
  CheckCheck,
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldCheck,
  Smartphone,
  Loader2,
} from 'lucide-react';
import type { ComputedNotification } from '../../types';
import {
  disableFcmForUser,
  enableFcmForUser,
  inspectFcmEnvironment,
  type FcmEnvironmentState,
} from '../../services/notifications/fcmClient';
import { PageHeader } from './PageHeader';

interface NotificationsCenterViewProps {
  uid: string;
  notifications: ComputedNotification[];
  firestoreHistoryAvailable: boolean;
  onMarkAllRead: () => void;
  onNotificationClick: (item: ComputedNotification) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

type CategoryFilter = 'all' | 'urgent' | 'pod' | 'payment' | 'registration';

export const NotificationsCenterView: React.FC<NotificationsCenterViewProps> = ({
  uid,
  notifications,
  firestoreHistoryAvailable,
  onMarkAllRead,
  onNotificationClick,
  onToast,
}) => {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [env, setEnv] = useState<FcmEnvironmentState | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<{ tone: 'success' | 'info' | 'warning'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void inspectFcmEnvironment(uid).then((next) => {
      if (active) setEnv(next);
    });
    return () => {
      active = false;
    };
  }, [uid]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications;
    if (filter === 'urgent') return notifications.filter((n) => n.severity === 'alert');
    if (filter === 'pod')
      return notifications.filter(
        (n) =>
          n.category === 'pod_daily' ||
          n.category === 'pod_urgent' ||
          n.category === 'pod_submitted' ||
          n.category === 'pod_received' ||
          n.category === 'trip_unloaded' ||
          n.category === 'courier'
      );
    if (filter === 'payment') return notifications.filter((n) => n.category === 'payment');
    return notifications.filter((n) => n.category === 'registration');
  }, [notifications, filter]);

  const handleEnablePush = async () => {
    setBusy(true);
    setStatusNote(null);
    try {
      const result = await enableFcmForUser(uid);
      const refreshed = await inspectFcmEnvironment(uid);
      setEnv(refreshed);
      if (result.ok) {
        setStatusNote({ tone: 'success', text: result.message });
        onToast(result.message, 'success');
      } else {
        const tone = result.code === 'permission_denied' ? 'warning' : 'info';
        setStatusNote({ tone, text: result.message });
        onToast(result.message, tone);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setBusy(true);
    try {
      await disableFcmForUser(uid);
      const refreshed = await inspectFcmEnvironment(uid);
      setEnv(refreshed);
      setStatusNote({ tone: 'info', text: 'Push token removed from this device.' });
      onToast('Push notifications disabled on this device.', 'info');
    } finally {
      setBusy(false);
    }
  };

  const isRegistered = Boolean(env?.registeredTokenDocId && env?.permission === 'granted');

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Notifications"
        subtitle={
          firestoreHistoryAvailable
            ? 'Live alerts synced with Firestore notification history and background FCM push.'
            : 'Live alerts derived from Firestore trips, unloading events, overdue PODs, couriers, and payments.'
        }
        icon={Bell}
        actions={
          unreadCount > 0 ? (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#002057] hover:bg-[#0B3278] px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-[13px] font-bold text-white"
            >
              <CheckCheck className="w-4 h-4 shrink-0" />
              Mark all read ({unreadCount})
            </button>
          ) : undefined
        }
      />

      {/* Explicit Opt-in Push Notification Card */}
      <div
        className={`rounded-2xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          isRegistered
            ? 'border-[#BBF7D0] bg-[#F0FDF4]'
            : env?.permission === 'denied'
            ? 'border-[#FECACA] bg-[#FEF2F2]'
            : 'border-[#C7DCF9] bg-[#EEF5FF]'
        }`}
      >
        <div className="flex items-start gap-3">
          {isRegistered ? (
            <ShieldCheck className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
          ) : env?.isIOS && !env?.isStandalone ? (
            <Smartphone className="w-5 h-5 text-[#0B65E8] shrink-0 mt-0.5" />
          ) : (
            <BellRing className="w-5 h-5 text-[#0B65E8] shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-[13.5px] font-extrabold text-[#002057]">
              {isRegistered
                ? 'Push Notifications Active on This Device'
                : env?.permission === 'denied'
                ? 'Browser Notification Permission Blocked'
                : 'Enable Notifications'}
            </p>
            <p className="text-xs text-[#334663] mt-0.5 leading-relaxed">
              {isRegistered
                ? 'This device token is registered under your account for daily POD reminders, 10+ day urgent alerts, and payment updates.'
                : env?.isIOS && !env?.isStandalone
                ? 'On iPhone/iPad (iOS 16.4+), tap Share → Add to Home Screen in Safari and launch DRC POD from the Home Screen icon to enable push notifications.'
                : env?.permission === 'denied'
                ? 'Enable notifications for DRC POD in your browser or phone site settings to receive alerts.'
                : 'Turn on opt-in alerts for new trips, daily pending POD reminders, 10+ day urgent alerts, and UTR payment confirmations.'}
            </p>
            {statusNote && (
              <p
                className={`text-[11.5px] font-bold mt-1.5 ${
                  statusNote.tone === 'success'
                    ? 'text-[#166534]'
                    : statusNote.tone === 'warning'
                    ? 'text-[#B91C1C]'
                    : 'text-[#0B4D9D]'
                }`}
              >
                {statusNote.text}
              </p>
            )}
            {!isRegistered && env && !env.vapidConfigured && (
              <p className="text-[11px] text-[#526581] mt-1 break-words">
                Note: Background closed-app push requires setting{' '}
                <code className="font-mono font-semibold break-all">VITE_FIREBASE_VAPID_KEY</code>, publishing{' '}
                <code className="font-mono font-semibold break-all">firestore.rules.proposed</code>, and deploying{' '}
                <code className="font-mono font-semibold">functions/</code> on Firebase Blaze.
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-2 w-full sm:w-auto">
          {isRegistered ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisablePush()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F8FAFC] px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-extrabold text-[#334663] disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellOff className="w-3.5 h-3.5" />}
              Disable on Device
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || env?.permission === 'unsupported'}
              onClick={() => void handleEnablePush()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B65E8] hover:bg-[#0452C8] px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-extrabold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
              Enable Notifications
            </button>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="card-surface rounded-[18px] p-3.5 flex flex-wrap gap-2">
        {(
          [
            { key: 'all', label: `All (${notifications.length})` },
            { key: 'urgent', label: '10+ Day Urgent' },
            { key: 'pod', label: 'POD & Courier' },
            { key: 'payment', label: 'Payments' },
            { key: 'registration', label: 'Registrations' },
          ] as Array<{ key: CategoryFilter; label: string }>
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-[12px] sm:text-[12.5px] font-bold transition-colors whitespace-nowrap ${
              filter === item.key
                ? 'bg-[#FF7A00] text-white'
                : 'bg-[#EEF3FA] text-[#334663] hover:bg-[#DCE7F7]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      <section className="card-surface rounded-[18px] overflow-hidden divide-y divide-[#EBF0F7]">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-extrabold text-[#002057]">All caught up</p>
            <p className="text-xs text-[#526581] mt-1">
              No notifications match this filter right now.
            </p>
          </div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNotificationClick(item)}
              className={`w-full text-left px-4 sm:px-5 py-4 flex items-start gap-3.5 transition-colors hover:bg-[#F5F8FD] ${
                item.read ? 'bg-white' : 'bg-[#F3F7FE]'
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {item.severity === 'alert' ? (
                  <AlertTriangle className="w-5 h-5 text-[#D91E18]" />
                ) : item.severity === 'warning' ? (
                  <AlertTriangle className="w-5 h-5 text-[#FF7A00]" />
                ) : item.severity === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-[#0B8F08]" />
                ) : (
                  <Info className="w-5 h-5 text-[#0B65E8]" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p
                    className={`text-[13.5px] leading-snug text-[#002057] ${
                      item.read ? 'font-semibold' : 'font-extrabold'
                    }`}
                  >
                    {item.title}
                  </p>
                  {!item.read && (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FF7A00] shrink-0 mt-1" />
                  )}
                </div>
                <p className="text-[12.5px] text-[#526581] mt-1 leading-snug">
                  {item.description}
                </p>
                <p className="text-[11px] font-semibold text-[#7A8DA8] mt-1.5">
                  {item.timeLabel}
                </p>
              </div>
            </button>
          ))
        )}
      </section>
    </div>
  );
};
