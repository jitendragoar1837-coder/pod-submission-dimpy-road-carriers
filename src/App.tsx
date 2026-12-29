import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, AlertTriangle, Loader2, LogOut, X } from 'lucide-react';
import type {
  ComputedNotification,
  DateRangeKey,
  FirestoreCourier,
  FirestoreLedgerEntry,
  FirestorePayment,
  FirestorePod,
  FirestoreTrip,
  NavKey,
  NotificationPreferences,
  OwnerAggregatedStats,
  OwnerNavKey,
} from './types';
import {
  getEffectivePodStatus,
  listAllCouriers,
  listAllLedger,
  listAllPayments,
  listAllPods,
  listAllTrips,
  listAllUserProfiles,
  listOwnerCouriers,
  listOwnerLedger,
  listOwnerPayments,
  listOwnerPods,
  listOwnerTrips,
  listUserNotifications,
  markFirestoreNotificationRead,
  timestampToMillis,
  type CreatedTripResult,
  type UserProfile,
} from './firebase/firestore';
import {
  computeAdminNotifications,
  computeOwnerNotifications,
  DEFAULT_NOTIFICATION_PREFS,
  loadNotificationPreferences,
  loadReadNotificationIds,
  saveNotificationPreferences,
  saveReadNotificationIds,
  showBrowserNotification,
} from './services/notifications/notificationEngine';
import {
  disableFcmForUser,
  subscribeForegroundFcmMessages,
} from './services/notifications/fcmClient';
import { useAuth } from './context/AuthContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { PendingApprovalScreen } from './components/auth/PendingApprovalScreen';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { DashboardOverview } from './components/dashboard/DashboardOverview';
import type { QuickActionKey } from './components/dashboard/QuickActionsGrid';
import { NewTripEntryView } from './components/views/NewTripEntryView';
import { AllTripsView } from './components/views/admin/AllTripsView';
import { TripDetailsView } from './components/views/admin/TripDetailsView';
import { TransportOwnersView } from './components/views/admin/TransportOwnersView';
import { PodManagementView } from './components/views/admin/PodManagementView';
import { PodPendingReportView } from './components/views/admin/PodPendingReportView';
import { CourierDocketView } from './components/views/admin/CourierDocketView';
import { PaymentTransferView } from './components/views/admin/PaymentTransferView';
import { OwnerLedgerView } from './components/views/admin/OwnerLedgerView';
import { ReportsView } from './components/views/admin/ReportsView';
import { NotificationsCenterView } from './components/common/NotificationsCenterView';
import { AccountSettingsView } from './components/common/AccountSettingsView';
import { OwnerSidebar } from './components/owner/OwnerSidebar';
import { OwnerHeader } from './components/owner/OwnerHeader';
import { OwnerMobileBottomNav } from './components/owner/OwnerMobileBottomNav';
import { OwnerDashboardOverview } from './components/owner/OwnerDashboardOverview';
import {
  OwnerCourierView,
  OwnerMyLedgerView,
  OwnerPaymentsView,
  OwnerTripsView,
  OwnerUploadPodView,
} from './components/owner/OwnerViews';
import { OfflineIndicator } from './components/common/OfflineIndicator';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'warning';
}

function filterTripsByDateRange(trips: FirestoreTrip[], range: DateRangeKey): FirestoreTrip[] {
  if (range === 'all') return trips;
  const now = new Date();
  const nowMs = now.getTime();
  return trips.filter((t) => {
    const ms = timestampToMillis(t.createdAt);
    if (!ms) return true;
    if (range === 'this_month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return ms >= start;
    }
    if (range === 'last30') return ms >= nowMs - 30 * 86400000;
    if (range === 'last90') return ms >= nowMs - 90 * 86400000;
    if (range === 'y2027') {
      const d = new Date(ms);
      return d.getFullYear() === 2027;
    }
    return true;
  });
}

function buildOwnerStats(
  profiles: UserProfile[],
  trips: FirestoreTrip[],
  ledger: FirestoreLedgerEntry[]
): OwnerAggregatedStats[] {
  return profiles
    .filter((p) => p.role === 'owner')
    .map((owner) => {
      const oTrips = trips.filter((t) => t.ownerUid === owner.uid);
      const oLedger = ledger.filter((e) => e.ownerUid === owner.uid);
      let podReceived = 0;
      let podPending = 0;
      let overdue10 = 0;
      let totalFreight = 0;
      let totalAdvance = 0;
      let totalDeductions = 0;
      for (const t of oTrips) {
        const eff = getEffectivePodStatus(t);
        if (eff === 'Received') podReceived += 1;
        else podPending += 1;
        if (eff === 'Overdue 10+') overdue10 += 1;
        totalFreight += t.freightAmount;
        totalAdvance += t.advancePaid;
        totalDeductions += t.commissionAmount + t.loadingExpenses + t.tdsAmount;
      }
      const debitTotal = oLedger.reduce((s, e) => s + e.debit, 0);
      const creditTotal = oLedger.reduce((s, e) => s + e.credit, 0);
      const balanceAmount =
        oLedger.length > 0
          ? debitTotal - creditTotal
          : Math.max(0, totalFreight - totalDeductions - totalAdvance);
      return {
        ownerUid: owner.uid,
        displayName: owner.companyName?.trim() || owner.name?.trim() || owner.email,
        ownerCode: owner.ownerCode || '',
        email: owner.email,
        phone: owner.phone || '',
        status: owner.status,
        totalTrips: oTrips.length,
        podReceived,
        podPending,
        overdue10,
        totalFreight,
        totalAdvance,
        totalFinalPaid: 0,
        totalDeductions,
        balanceAmount,
      };
    });
}

export function App() {
  const { user, profile, authReady, profileError, logout, refreshProfile } = useAuth();

  // Navigation state
  const [adminNav, setAdminNav] = useState<NavKey>('dashboard');
  const [ownerNav, setOwnerNav] = useState<OwnerNavKey>('dashboard');
  const [adminPreviewOwnerMode, setAdminPreviewOwnerMode] = useState(false);
  const [previewOwnerUid, setPreviewOwnerUid] = useState<string>('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRangeKey>('all');

  // Cross-view selection / filters
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [tripsFilter, setTripsFilter] = useState<string | undefined>(undefined);
  const [podFilter, setPodFilter] = useState<string | undefined>(undefined);
  const [pendingReportFilter, setPendingReportFilter] = useState<string | undefined>(undefined);
  const [pendingReportOwnerUid, setPendingReportOwnerUid] = useState<string | undefined>(undefined);
  const [ownersTab, setOwnersTab] = useState<string | undefined>(undefined);
  const [paymentTripId, setPaymentTripId] = useState<string | undefined>(undefined);
  const [ledgerOwnerUid, setLedgerOwnerUid] = useState<string | undefined>(undefined);
  const [ownerTripsFilter, setOwnerTripsFilter] = useState<string | undefined>(undefined);
  const [ownerUploadTripId, setOwnerUploadTripId] = useState<string | undefined>(undefined);
  const [openHistoricalModal, setOpenHistoricalModal] = useState(false);

  // Live Firestore state
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [trips, setTrips] = useState<FirestoreTrip[]>([]);
  const [pods, setPods] = useState<FirestorePod[]>([]);
  const [couriers, setCouriers] = useState<FirestoreCourier[]>([]);
  const [payments, setPayments] = useState<FirestorePayment[]>([]);
  const [ledger, setLedger] = useState<FirestoreLedgerEntry[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Notifications & Preferences (persisted Firestore when available + localStorage fallback)
  const [firestoreNotifs, setFirestoreNotifs] = useState<ComputedNotification[]>([]);
  const [firestoreNotifsAvailable, setFirestoreNotifsAvailable] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFS);
  const pushedBrowserIdsRef = useRef<Set<string>>(new Set());
  const handledDeepLinkRef = useRef<boolean>(false);

  // UI feedback
  const [toast, setToast] = useState<ToastState | null>(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const showToast = useCallback(
    (message: string, tone: ToastState['tone'] = 'info') => {
      const id = Date.now();
      setToast({ id, message, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 4200);
    },
    []
  );

  // Load read-state & prefs when UID changes
  useEffect(() => {
    if (!profile?.uid) return;
    setReadIds(loadReadNotificationIds(profile.uid));
    setNotifPrefs(loadNotificationPreferences(profile.uid));
  }, [profile?.uid]);

  // Live Firestore Loader strictly scoped by role & active status
  const loadLiveData = useCallback(async () => {
    if (!authReady || !user || !profile || profile.status !== 'active') return;
    setDataLoading(true);
    setDataError(null);
    try {
      if (profile.role === 'admin') {
        const [uList, tList, pList, cList, payList, lList] = await Promise.all([
          listAllUserProfiles(),
          listAllTrips(),
          listAllPods(),
          listAllCouriers(),
          listAllPayments(),
          listAllLedger(),
        ]);
        setAllUsers(uList);
        setTrips(tList);
        setPods(pList);
        setCouriers(cList);
        setPayments(payList);
        setLedger(lList);
        const firstApproved = uList.find((u) => u.role === 'owner' && u.status === 'active');
        if (firstApproved) {
          setPreviewOwnerUid((prev) => prev || firstApproved.uid);
        }
      } else {
        const [tList, pList, cList, payList, lList] = await Promise.all([
          listOwnerTrips(profile.uid),
          listOwnerPods(profile.uid),
          listOwnerCouriers(profile.uid),
          listOwnerPayments(profile.uid),
          listOwnerLedger(profile.uid),
        ]);
        setTrips(tList);
        setPods(pList);
        setCouriers(cList);
        setPayments(payList);
        setLedger(lList);
      }
      // Best-effort load of persistent server-created notifications (graceful no-op until rules published)
      const notifRes = await listUserNotifications(profile.uid, profile.role === 'admin');
      setFirestoreNotifsAvailable(notifRes.available);
      setFirestoreNotifs(notifRes.items);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Unable to load live data from Firestore.'
      );
    } finally {
      setDataLoading(false);
    }
  }, [authReady, user, profile]);

  useEffect(() => {
    void loadLiveData();
  }, [loadLiveData]);

  // Foreground FCM message handler while the app is open
  useEffect(() => {
    if (!profile || profile.status !== 'active') return;
    return subscribeForegroundFcmMessages((payload) => {
      const title = payload.notification?.title || payload.data?.title || 'DMP POD Alert';
      const body = payload.notification?.body || payload.data?.body || '';
      showToast(body ? `${title}: ${body}` : title, payload.data?.severity === 'alert' ? 'warning' : 'info');
      void loadLiveData();
    });
  }, [profile, loadLiveData, showToast]);

  // Handle deep-link URL query parameters from push notification clicks (?nav=...&tripId=...&nid=...)
  useEffect(() => {
    if (handledDeepLinkRef.current || !profile || profile.status !== 'active' || dataLoading) return;
    const params = new URLSearchParams(window.location.search);
    const navParam = params.get('nav');
    const tripIdParam = params.get('tripId');
    const nidParam = params.get('nid');
    if (!navParam && !tripIdParam && !nidParam) return;
    handledDeepLinkRef.current = true;

    if (nidParam) {
      setReadIds((prev) => {
        const next = new Set(prev);
        next.add(nidParam);
        saveReadNotificationIds(profile.uid, next);
        return next;
      });
      void markFirestoreNotificationRead(nidParam);
    }

    if (profile.role === 'admin') {
      const adminAllowed = new Set<NavKey>([
        'dashboard', 'new_trip', 'trips', 'trip_details', 'owners', 'pod',
        'pod_pending_report', 'courier', 'payments', 'ledger', 'reports',
        'notifications', 'settings',
      ]);
      if (tripIdParam && navParam === 'trip_details') {
        setSelectedTripId(tripIdParam);
        setAdminNav('trip_details');
      } else if (navParam && adminAllowed.has(navParam as NavKey)) {
        setAdminNav(navParam as NavKey);
      }
    } else {
      const ownerAllowed = new Set<OwnerNavKey>([
        'dashboard', 'trips', 'upload_pod', 'courier', 'payments',
        'ledger', 'notifications', 'settings',
      ]);
      if (tripIdParam && navParam === 'upload_pod') {
        setOwnerUploadTripId(tripIdParam);
      }
      if (navParam && ownerAllowed.has(navParam as OwnerNavKey)) {
        setOwnerNav(navParam as OwnerNavKey);
      }
    }

    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignore history restriction
    }
  }, [profile, dataLoading]);

  // Aggregations
  const approvedOwners = useMemo(
    () => allUsers.filter((u) => u.role === 'owner' && u.status === 'active'),
    [allUsers]
  );

  const pendingApprovalCount = useMemo(
    () => allUsers.filter((u) => u.role === 'owner' && u.status === 'pending').length,
    [allUsers]
  );

  const filteredDashboardTrips = useMemo(
    () => filterTripsByDateRange(trips, dateRange),
    [trips, dateRange]
  );

  const ownerStats = useMemo(
    () => buildOwnerStats(allUsers, filteredDashboardTrips, ledger),
    [allUsers, filteredDashboardTrips, ledger]
  );

  const activePreviewOwner = useMemo(() => {
    if (!profile) return null;
    if (profile.role === 'owner') return profile;
    return approvedOwners.find((o) => o.uid === previewOwnerUid) ?? approvedOwners[0] ?? null;
  }, [profile, approvedOwners, previewOwnerUid]);

  // Compute live notifications and merge with persisted Firestore notifications when available
  const notifications = useMemo<ComputedNotification[]>(() => {
    if (!profile) return [];
    const liveList =
      profile.role === 'admin' && !adminPreviewOwnerMode
        ? computeAdminNotifications({
            users: allUsers,
            trips,
            pods,
            couriers,
            readIds,
          })
        : computeOwnerNotifications({
            ownerUid: activePreviewOwner?.uid ?? profile.uid,
            trips,
            payments,
            readIds,
          });

    if (!firestoreNotifsAvailable || firestoreNotifs.length === 0 || adminPreviewOwnerMode) {
      return liveList;
    }

    const persisted = firestoreNotifs.map((n) => ({
      ...n,
      read: n.read || readIds.has(n.id),
    }));
    const persistedKeys = new Set(
      persisted.map((p) => `${p.category}:${p.tripId || p.ownerUid || p.id}`)
    );
    const nonDuplicateLive = liveList.filter(
      (l) => !persistedKeys.has(`${l.category}:${l.tripId || l.ownerUid || l.id}`)
    );
    return [...persisted, ...nonDuplicateLive].sort((a, b) => b.sortTime - a.sortTime).slice(0, 80);
  }, [
    profile,
    adminPreviewOwnerMode,
    allUsers,
    trips,
    pods,
    couriers,
    payments,
    readIds,
    activePreviewOwner,
    firestoreNotifsAvailable,
    firestoreNotifs,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Fire opt-in browser alerts once per unread urgent/payment notification while app is open
  useEffect(() => {
    if (!notifPrefs.browserAlertsEnabled || !profile) return;
    for (const n of notifications) {
      if (n.read || pushedBrowserIdsRef.current.has(n.id)) continue;
      const shouldPush =
        (n.category === 'pod_urgent' && notifPrefs.urgent10DayAlertEnabled) ||
        (n.category === 'pod_daily' && notifPrefs.dailyPodReminderEnabled) ||
        (n.category === 'payment' && notifPrefs.paymentAlertEnabled);
      if (shouldPush) {
        pushedBrowserIdsRef.current.add(n.id);
        showBrowserNotification(n.title, n.description);
      }
    }
  }, [notifications, notifPrefs, profile]);

  const handleMarkAllRead = () => {
    if (!profile?.uid) return;
    const next = new Set(readIds);
    notifications.forEach((n) => {
      next.add(n.id);
      if (n.source === 'firestore' && !n.read) {
        void markFirestoreNotificationRead(n.id);
      }
    });
    setReadIds(next);
    saveReadNotificationIds(profile.uid, next);
  };

  const markSingleRead = (id: string) => {
    if (!profile?.uid) return;
    const next = new Set(readIds);
    next.add(id);
    setReadIds(next);
    saveReadNotificationIds(profile.uid, next);
    const found = firestoreNotifs.find((n) => n.id === id);
    if (found && !found.read) {
      void markFirestoreNotificationRead(id);
    }
  };

  const handleUpdatePrefs = (next: NotificationPreferences) => {
    setNotifPrefs(next);
    if (profile?.uid) saveNotificationPreferences(profile.uid, next);
  };

  const handleToggleSidebar = () => {
    if (window.innerWidth >= 1024) setSidebarCollapsed((p) => !p);
    else setMobileMenuOpen((p) => !p);
  };

  const handleAdminCardClick = (target: NavKey, filter?: string) => {
    if (target === 'pod') setPodFilter(filter);
    if (target === 'trips') setTripsFilter(filter);
    if (target === 'owners') setOwnersTab(filter);
    if (target === 'pod_pending_report') {
      setPendingReportFilter(filter);
      setPendingReportOwnerUid(undefined);
    }
    setAdminNav(target);
  };

  const handleAdminQuickAction = (action: QuickActionKey) => {
    if (action === 'new_trip') setAdminNav('new_trip');
    else if (action === 'pod_management') {
      setPodFilter('All');
      setAdminNav('pod');
    } else if (action === 'courier_entry') setAdminNav('courier');
    else if (action === 'payments') setAdminNav('payments');
    else if (action === 'owner_ledger') setAdminNav('ledger');
    else if (action === 'reports') setAdminNav('reports');
  };

  const handleOpenTripDetails = (trip: FirestoreTrip) => {
    setSelectedTripId(trip.id);
    setAdminNav('trip_details');
  };

  const handleTripCreated = async (created: CreatedTripResult, owner: UserProfile) => {
    await loadLiveData();
    setAdminNav('trips');
    showToast(
      `Trip ${created.vehicleNumber} (${created.lrNumber}) saved for ${owner.companyName || owner.name}.`,
      'success'
    );
  };

  const handleLogoutConfirm = async () => {
    setLogoutModalOpen(false);
    setAdminPreviewOwnerMode(false);
    setAdminNav('dashboard');
    setOwnerNav('dashboard');
    if (profile?.uid) {
      await disableFcmForUser(profile.uid);
    }
    await logout();
  };

  // Auth Gates
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#EEF3FA] flex flex-col items-center justify-center gap-3 p-6">
        <img
          src="/dmp-pod-logo.png"
          alt="DMP POD"
          className="w-16 h-16 rounded-2xl object-contain shadow-md bg-white p-1.5"
        />
        <div className="flex items-center gap-2 text-sm font-bold text-[#002057]">
          <Loader2 className="w-4 h-4 animate-spin text-[#FF7A00]" />
          Loading DMP POD…
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (!profile || profile.status !== 'active') {
    return (
      <PendingApprovalScreen
        email={user.email || ''}
        uid={user.uid}
        profile={profile}
        error={profileError}
        onRefresh={refreshProfile}
        onLogout={logout}
      />
    );
  }

  const isActualAdmin = profile.role === 'admin';
  const showOwnerPortal = !isActualAdmin || (adminPreviewOwnerMode && Boolean(activePreviewOwner));

  // Owner-scoped live slices
  const targetOwnerUid = activePreviewOwner?.uid ?? profile.uid;
  const ownerTrips = trips.filter((t) => t.ownerUid === targetOwnerUid);
  const ownerPods = pods.filter((p) => p.ownerUid === targetOwnerUid);
  const ownerCouriers = couriers.filter((c) => c.ownerUid === targetOwnerUid);
  const ownerPayments = payments.filter((p) => p.ownerUid === targetOwnerUid);
  const ownerLedger = ledger.filter((e) => e.ownerUid === targetOwnerUid);

  const selectedTrip = selectedTripId ? trips.find((t) => t.id === selectedTripId) : undefined;

  return (
    <div className="min-h-screen bg-[#EEF3FA] flex">
      <OfflineIndicator />

      {showOwnerPortal && activePreviewOwner ? (
        <>
          <OwnerSidebar
            activeNav={ownerNav}
            unreadNotifications={unreadCount}
            collapsed={sidebarCollapsed}
            mobileOpen={mobileMenuOpen}
            onSelectNav={(nav) => {
              setOwnerNav(nav);
              setOwnerTripsFilter(undefined);
            }}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onSwitchToAdmin={isActualAdmin ? () => setAdminPreviewOwnerMode(false) : undefined}
            onLogoutClick={() => setLogoutModalOpen(true)}
          />

          <div className="flex-1 min-w-0 flex flex-col">
            <OwnerHeader
              owner={activePreviewOwner}
              approvedOwners={isActualAdmin ? approvedOwners : []}
              notifications={notifications}
              refreshing={dataLoading}
              onRefresh={() => void loadLiveData()}
              onToggleSidebar={handleToggleSidebar}
              onMarkAllRead={handleMarkAllRead}
              onNotificationClick={(item) => {
                markSingleRead(item.id);
                if (item.targetOwnerNav) setOwnerNav(item.targetOwnerNav);
              }}
              onNavigate={setOwnerNav}
              onSwitchOwner={isActualAdmin ? (uid) => setPreviewOwnerUid(uid) : undefined}
              onSwitchToAdmin={isActualAdmin ? () => setAdminPreviewOwnerMode(false) : undefined}
              onLogoutClick={() => setLogoutModalOpen(true)}
            />

            <main className="flex-1 px-3 sm:px-5 lg:px-7 py-4 sm:py-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto space-y-4">
              {isActualAdmin && (
                <div className="rounded-xl bg-[#002057] text-white px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold">
                  <span>
                    Admin Preview Mode — Viewing{' '}
                    <strong>{activePreviewOwner.companyName || activePreviewOwner.name}</strong>
                    &apos;s live portal (write actions disabled in preview).
                  </span>
                  <button
                    type="button"
                    onClick={() => setAdminPreviewOwnerMode(false)}
                    className="rounded-lg bg-[#FF7A00] hover:bg-[#E56C00] px-3 py-1 font-extrabold whitespace-nowrap"
                  >
                    Back to Admin
                  </button>
                </div>
              )}

              {dataError && (
                <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-semibold text-[#B91C1C] flex items-center justify-between gap-2">
                  <span>{dataError}</span>
                  <button
                    type="button"
                    onClick={() => void loadLiveData()}
                    className="underline font-extrabold"
                  >
                    Retry
                  </button>
                </div>
              )}

              {ownerNav === 'dashboard' && (
                <OwnerDashboardOverview
                  owner={activePreviewOwner}
                  trips={ownerTrips}
                  payments={ownerPayments}
                  loading={dataLoading}
                  onCardClick={(target, filter) => {
                    if (target === 'trips') setOwnerTripsFilter(filter);
                    setOwnerNav(target);
                  }}
                  onOpenTrip={(trip) => {
                    setOwnerUploadTripId(trip.id);
                    setOwnerNav(trip.unloadedAt && !trip.adminConfirmedPhysicalPod ? 'upload_pod' : 'trips');
                  }}
                />
              )}

              {ownerNav === 'trips' && (
                <OwnerTripsView
                  trips={ownerTrips}
                  initialFilter={ownerTripsFilter}
                  isPreviewMode={isActualAdmin}
                  onGoUploadPod={(tid) => {
                    setOwnerUploadTripId(tid);
                    setOwnerNav('upload_pod');
                  }}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {ownerNav === 'upload_pod' && (
                <OwnerUploadPodView
                  ownerUid={targetOwnerUid}
                  trips={ownerTrips}
                  pods={ownerPods}
                  initialTripId={ownerUploadTripId}
                  isPreviewMode={isActualAdmin}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {ownerNav === 'courier' && (
                <OwnerCourierView
                  ownerUid={targetOwnerUid}
                  trips={ownerTrips}
                  couriers={ownerCouriers}
                  isPreviewMode={isActualAdmin}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {ownerNav === 'payments' && (
                <OwnerPaymentsView trips={ownerTrips} payments={ownerPayments} />
              )}

              {ownerNav === 'ledger' && (
                <OwnerMyLedgerView ledger={ownerLedger} trips={ownerTrips} />
              )}

              {ownerNav === 'notifications' && (
                <NotificationsCenterView
                  uid={targetOwnerUid}
                  notifications={notifications}
                  firestoreHistoryAvailable={firestoreNotifsAvailable}
                  onMarkAllRead={handleMarkAllRead}
                  onNotificationClick={(item) => {
                    markSingleRead(item.id);
                    if (item.targetOwnerNav) setOwnerNav(item.targetOwnerNav);
                  }}
                  onToast={showToast}
                />
              )}

              {ownerNav === 'settings' && (
                <AccountSettingsView
                  profile={activePreviewOwner}
                  isAdmin={false}
                  prefs={notifPrefs}
                  onUpdatePrefs={handleUpdatePrefs}
                  onProfileSaved={async () => {
                    await refreshProfile();
                    await loadLiveData();
                  }}
                  onToast={showToast}
                />
              )}
            </main>
          </div>

          <OwnerMobileBottomNav activeNav={ownerNav} onSelectNav={setOwnerNav} />
        </>
      ) : (
        <>
          <Sidebar
            activeNav={adminNav}
            unreadNotifications={unreadCount}
            pendingApprovalCount={pendingApprovalCount}
            collapsed={sidebarCollapsed}
            mobileOpen={mobileMenuOpen}
            onSelectNav={(nav) => {
              setAdminNav(nav);
              if (nav === 'pod') setPodFilter('All');
              if (nav === 'trips') setTripsFilter('All');
            }}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onSwitchToOwner={
              approvedOwners.length > 0
                ? () => setAdminPreviewOwnerMode(true)
                : undefined
            }
            onLogoutClick={() => setLogoutModalOpen(true)}
          />

          <div className="flex-1 min-w-0 flex flex-col">
            <TopHeader
              adminName={profile.name || 'Jitendra'}
              dateRange={dateRange}
              notifications={notifications}
              refreshing={dataLoading}
              onRefresh={() => void loadLiveData()}
              onChangeDateRange={setDateRange}
              onToggleSidebar={handleToggleSidebar}
              onMarkAllRead={handleMarkAllRead}
              onNotificationClick={(item) => {
                markSingleRead(item.id);
                if (item.tripId) {
                  const found = trips.find((t) => t.id === item.tripId);
                  if (found && item.category !== 'courier' && item.category !== 'registration') {
                    handleOpenTripDetails(found);
                    return;
                  }
                }
                if (item.targetAdminNav) setAdminNav(item.targetAdminNav);
              }}
              onNavigate={setAdminNav}
              onSwitchToOwner={
                approvedOwners.length > 0
                  ? () => setAdminPreviewOwnerMode(true)
                  : undefined
              }
              onLogoutClick={() => setLogoutModalOpen(true)}
            />

            <main className="flex-1 px-3 sm:px-5 lg:px-7 py-4 sm:py-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto space-y-4">
              {dataError && (
                <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-semibold text-[#B91C1C] flex items-center justify-between gap-2">
                  <span>{dataError}</span>
                  <button
                    type="button"
                    onClick={() => void loadLiveData()}
                    className="underline font-extrabold"
                  >
                    Retry
                  </button>
                </div>
              )}

              {adminNav === 'dashboard' && (
                <DashboardOverview
                  adminName={profile.name || 'Jitendra'}
                  dateRange={dateRange}
                  trips={filteredDashboardTrips}
                  ownerStats={ownerStats}
                  pendingApprovalCount={pendingApprovalCount}
                  loading={dataLoading}
                  onChangeDateRange={setDateRange}
                  onCardClick={handleAdminCardClick}
                  onSelectOwner={(owner) => {
                    setPendingReportOwnerUid(owner.ownerUid);
                    setPendingReportFilter('All Pending');
                    setAdminNav('pod_pending_report');
                  }}
                  onViewAllOwners={() => {
                    setOwnersTab('all');
                    setAdminNav('owners');
                  }}
                  onQuickAction={handleAdminQuickAction}
                  onAddOldPod={() => {
                    setOpenHistoricalModal(true);
                    setAdminNav('trips');
                  }}
                />
              )}

              {adminNav === 'new_trip' && (
                <NewTripEntryView
                  onCancel={() => setAdminNav('dashboard')}
                  onTripCreated={handleTripCreated}
                />
              )}

              {adminNav === 'trips' && (
                <AllTripsView
                  trips={trips}
                  owners={allUsers}
                  initialFilter={tripsFilter}
                  openHistoricalOnMount={openHistoricalModal}
                  onHistoricalOpened={() => setOpenHistoricalModal(false)}
                  onNewTrip={() => setAdminNav('new_trip')}
                  onViewTrip={handleOpenTripDetails}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {adminNav === 'trip_details' && selectedTrip && (
                <TripDetailsView
                  trip={selectedTrip}
                  owner={allUsers.find((u) => u.uid === selectedTrip.ownerUid)}
                  pod={pods.find((p) => p.tripId === selectedTrip.id)}
                  couriers={couriers}
                  payments={payments}
                  onBack={() => setAdminNav('trips')}
                  onRefresh={loadLiveData}
                  onGoToPayments={(tid) => {
                    setPaymentTripId(tid);
                    setAdminNav('payments');
                  }}
                  onToast={showToast}
                />
              )}

              {adminNav === 'trip_details' && !selectedTrip && (
                <AllTripsView
                  trips={trips}
                  owners={allUsers}
                  onNewTrip={() => setAdminNav('new_trip')}
                  onViewTrip={handleOpenTripDetails}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {adminNav === 'owners' && (
                <TransportOwnersView
                  profiles={allUsers}
                  ownerStats={ownerStats}
                  trips={trips}
                  initialTab={ownersTab}
                  onRefresh={loadLiveData}
                  onViewTrip={handleOpenTripDetails}
                  onOpenLedger={(uid) => {
                    setLedgerOwnerUid(uid);
                    setAdminNav('ledger');
                  }}
                  onToast={showToast}
                />
              )}

              {adminNav === 'pod' && (
                <PodManagementView
                  trips={trips}
                  pods={pods}
                  owners={allUsers}
                  initialFilter={podFilter}
                  onViewTrip={handleOpenTripDetails}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {adminNav === 'pod_pending_report' && (
                <PodPendingReportView
                  trips={trips}
                  pods={pods}
                  couriers={couriers}
                  owners={allUsers}
                  initialFilter={pendingReportFilter}
                  initialOwnerUid={pendingReportOwnerUid}
                  onViewTrip={handleOpenTripDetails}
                />
              )}

              {adminNav === 'courier' && (
                <CourierDocketView
                  couriers={couriers}
                  trips={trips}
                  owners={allUsers}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {adminNav === 'payments' && (
                <PaymentTransferView
                  trips={trips}
                  payments={payments}
                  owners={allUsers}
                  initialTripId={paymentTripId}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {adminNav === 'ledger' && (
                <OwnerLedgerView
                  owners={allUsers}
                  ledger={ledger}
                  trips={trips}
                  initialOwnerUid={ledgerOwnerUid}
                  onRefresh={loadLiveData}
                  onToast={showToast}
                />
              )}

              {adminNav === 'reports' && (
                <ReportsView
                  trips={trips}
                  payments={payments}
                  ledger={ledger}
                  owners={allUsers}
                  ownerStats={ownerStats}
                />
              )}

              {adminNav === 'notifications' && (
                <NotificationsCenterView
                  uid={profile.uid}
                  notifications={notifications}
                  firestoreHistoryAvailable={firestoreNotifsAvailable}
                  onMarkAllRead={handleMarkAllRead}
                  onNotificationClick={(item) => {
                    markSingleRead(item.id);
                    if (item.tripId) {
                      const found = trips.find((t) => t.id === item.tripId);
                      if (found && item.category !== 'courier' && item.category !== 'registration') {
                        handleOpenTripDetails(found);
                        return;
                      }
                    }
                    if (item.targetAdminNav) setAdminNav(item.targetAdminNav);
                  }}
                  onToast={showToast}
                />
              )}

              {adminNav === 'settings' && (
                <AccountSettingsView
                  profile={profile}
                  isAdmin={true}
                  prefs={notifPrefs}
                  onUpdatePrefs={handleUpdatePrefs}
                  onProfileSaved={async () => {
                    await refreshProfile();
                    await loadLiveData();
                  }}
                  onToast={showToast}
                />
              )}
            </main>
          </div>

          <MobileBottomNav activeNav={adminNav} onSelectNav={setAdminNav} />
        </>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-24 lg:bottom-6 left-3 right-3 sm:left-auto sm:right-4 z-50 sm:max-w-sm rounded-2xl bg-[#002057] text-white shadow-2xl px-4 py-3 flex items-start gap-2.5 text-[13px] font-semibold"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
          ) : toast.tone === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-white/70 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Logout Confirmation Modal */}
      {logoutModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-sm w-full p-5 space-y-4 pb-safe">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#D91E18] flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[16px] font-extrabold text-[#002057]">Sign Out?</h3>
                <p className="text-xs text-[#526581] break-all">{profile.email}</p>
              </div>
            </div>
            <p className="text-[13px] text-[#334663]">
              Are you sure you want to log out of DMP POD?
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogoutModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleLogoutConfirm()}
                className="w-full sm:w-auto px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#D91E18] hover:bg-[#B91C1C] text-xs font-extrabold text-white"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
