import React, { useMemo } from 'react';
import {
  Crown,
  AlertTriangle,
  UserCheck,
  Truck,
  CheckCircle2,
  Clock,
  ChevronRight,
  ChevronDown,
  Plus,
  Users,
  CloudUpload,
  Package,
  IndianRupee,
  BookOpen,
  BarChart3,
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import type {
  DateRangeKey,
  FirestoreTrip,
  NavKey,
  OwnerAggregatedStats,
} from '../../types';
import { getEffectivePodStatus, timestampToMillis } from '../../firebase/firestore';
import { LIVE_DATE_RANGES } from '../layout/TopHeader';
import { KpiCards } from './KpiCards';
import { OwnerPendingTable } from './OwnerPendingTable';
import { PendingTrendChart, type TrendPoint } from './PendingTrendChart';
import { PodStatusDonut } from './PodStatusDonut';
import { QuickActionsGrid, type QuickActionKey } from './QuickActionsGrid';

interface DashboardOverviewProps {
  adminName: string;
  dateRange: DateRangeKey;
  trips: FirestoreTrip[];
  ownerStats: OwnerAggregatedStats[];
  pendingApprovalCount: number;
  loading: boolean;
  onChangeDateRange: (key: DateRangeKey) => void;
  onCardClick: (target: NavKey, filter?: string) => void;
  onSelectOwner: (owner: OwnerAggregatedStats) => void;
  onViewAllOwners: () => void;
  onQuickAction: (action: QuickActionKey) => void;
  onAddOldPod?: () => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  adminName,
  dateRange,
  trips,
  ownerStats,
  pendingApprovalCount,
  loading,
  onChangeDateRange,
  onCardClick,
  onSelectOwner,
  onViewAllOwners,
  onQuickAction,
  onAddOldPod,
}) => {
  const {
    totalTrips,
    podReceived,
    podPending,
    overdue10,
    unloadedPendingOnly,
    inTransitCount,
    trendData,
  } = useMemo(() => {
    let received = 0;
    let pending = 0;
    let overdue = 0;
    let unloadedPending = 0;
    let inTransit = 0;

    const bucketMap = new Map<
      string,
      { label: string; sort: number; pending: number; received: number; overdue: number }
    >();

    for (const trip of trips) {
      const eff = getEffectivePodStatus(trip);
      if (eff === 'Received') {
        received += 1;
      } else {
        pending += 1;
        if (eff === 'Overdue 10+') {
          overdue += 1;
        } else if (trip.status === 'In Transit' && !trip.unloadedAt) {
          inTransit += 1;
        } else {
          unloadedPending += 1;
        }
      }

      const ms = timestampToMillis(trip.createdAt);
      if (ms > 0) {
        const d = new Date(ms);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        const existing = bucketMap.get(key) ?? {
          label,
          sort: d.setHours(0, 0, 0, 0),
          pending: 0,
          received: 0,
          overdue: 0,
        };
        if (eff === 'Received') existing.received += 1;
        else existing.pending += 1;
        if (eff === 'Overdue 10+') existing.overdue += 1;
        bucketMap.set(key, existing);
      }
    }

    const sortedBuckets = Array.from(bucketMap.values()).sort((a, b) => a.sort - b.sort);
    let cumPending = 0;
    let cumReceived = 0;
    let cumOverdue = 0;
    const trend: TrendPoint[] = sortedBuckets.slice(-10).map((b) => {
      cumPending += b.pending;
      cumReceived += b.received;
      cumOverdue += b.overdue;
      return {
        date: b.label,
        pending: cumPending,
        received: cumReceived,
        overdue: cumOverdue,
      };
    });

    return {
      totalTrips: trips.length,
      podReceived: received,
      podPending: pending,
      overdue10: overdue,
      unloadedPendingOnly: unloadedPending,
      inTransitCount: inTransit,
      trendData: trend,
    };
  }, [trips]);

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  // Mobile 4-segment POD status breakdown (100% live Firestore counts)
  const mobileDonutItems = useMemo(() => {
    const pct = (count: number) => (totalTrips > 0 ? Math.round((count / totalTrips) * 100) : 0);
    return [
      {
        name: 'Received',
        value: podReceived,
        pct: pct(podReceived),
        color: '#0E9C0B',
        target: 'pod' as NavKey,
        filter: 'Received',
      },
      {
        name: 'Pending',
        value: unloadedPendingOnly,
        pct: pct(unloadedPendingOnly),
        color: '#FF7A00',
        target: 'pod' as NavKey,
        filter: 'Pending',
      },
      {
        name: 'Overdue',
        value: overdue10,
        pct: pct(overdue10),
        color: '#D91E18',
        target: 'pod' as NavKey,
        filter: 'Overdue 10+',
      },
      {
        name: 'In Transit',
        value: inTransitCount,
        pct: pct(inTransitCount),
        color: '#94A3B8',
        target: 'trips' as NavKey,
        filter: 'In Transit',
      },
    ];
  }, [totalTrips, podReceived, unloadedPendingOnly, overdue10, inTransitCount]);

  const mobileChartData =
    totalTrips > 0
      ? mobileDonutItems.filter((item) => item.value > 0)
      : [{ name: 'No Trips', value: 1, pct: 0, color: '#E2E8F2', target: 'trips' as NavKey, filter: 'All' }];

  const topPendingOwners = useMemo(
    () =>
      [...ownerStats]
        .filter((o) => o.status === 'active' || o.totalTrips > 0)
        .sort((a, b) => b.overdue10 - a.overdue10 || b.podPending - a.podPending)
        .slice(0, 5),
    [ownerStats]
  );

  return (
    <>
      {/* ============================================================
          MOBILE-FIRST ADMIN DASHBOARD (< lg) matching approved mockup
         ============================================================ */}
      <div className="lg:hidden space-y-3.5">
        {/* Hero Welcome Banner */}
        <section
          aria-label="Admin welcome banner"
          className="relative overflow-hidden rounded-[20px] shadow-[0_8px_22px_rgba(0,32,87,0.18)] min-h-[118px] flex items-center"
          style={{
            background: 'linear-gradient(115deg, #001B4A 0%, #032B6B 58%, #0E3F8A 100%)',
          }}
        >
          <img
            src="/owner-truck-banner.png"
            alt=""
            aria-hidden="true"
            className="absolute right-0 top-0 h-full w-[58%] object-cover object-center opacity-85"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(0,22,61,0.96) 0%, rgba(0,28,74,0.88) 48%, rgba(0,28,74,0.18) 100%)',
            }}
          />
          <div className="relative z-10 px-4 py-4 min-w-0 max-w-[74%]">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF7A00] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-sm">
              <Crown className="w-3 h-3" />
              Admin Panel
            </span>
            <h1 className="mt-2 text-[20px] min-[375px]:text-[22px] font-extrabold text-white tracking-tight leading-tight truncate">
              Welcome, {adminName}
            </h1>
            <p className="mt-0.5 text-[12px] font-medium text-white/85">
              {todayLabel}
              {loading ? ' · Syncing…' : ''}
            </p>
          </div>
        </section>

        {/* Compact Action Alerts (only when real counts > 0) */}
        {(pendingApprovalCount > 0 || overdue10 > 0) && (
          <div className="space-y-2">
            {pendingApprovalCount > 0 && (
              <button
                type="button"
                onClick={() => onCardClick('owners', 'pending')}
                className="w-full flex items-center justify-between gap-2.5 rounded-2xl border border-[#FFD6AD] bg-[#FFF7ED] px-3.5 py-2.5 text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#FF7A00] text-white flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </span>
                  <p className="text-[12.5px] font-extrabold text-[#002057] leading-snug">
                    {pendingApprovalCount} owner request{pendingApprovalCount > 1 ? 's' : ''} awaiting approval
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#E56C00] shrink-0" />
              </button>
            )}
            {overdue10 > 0 && (
              <button
                type="button"
                onClick={() => onCardClick('pod_pending_report', '10+ Days')}
                className="w-full flex items-center justify-between gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#D91E18] text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                  <p className="text-[12.5px] font-extrabold text-[#991B1B] leading-snug tabular-nums">
                    {overdue10} trip{overdue10 > 1 ? 's' : ''} overdue 10+ days for original POD
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#D91E18] shrink-0" />
              </button>
            )}
          </div>
        )}

        {/* 2×2 Clean White KPI Cards with Circular Icon Badges */}
        <section aria-label="Key metrics" className="grid grid-cols-2 gap-2.5">
          {[
            {
              label: 'Total Trips',
              value: totalTrips,
              icon: Truck,
              circleBg: 'bg-[#0B65E8]',
              valueColor: 'text-[#002057]',
              labelColor: 'text-[#0B1F3A]',
              tint: 'bg-white border-[#E2E9F3]',
              target: 'trips' as NavKey,
              filter: 'All',
            },
            {
              label: 'POD Received',
              value: podReceived,
              icon: CheckCircle2,
              circleBg: 'bg-[#0E9C0B]',
              valueColor: 'text-[#002057]',
              labelColor: 'text-[#0B1F3A]',
              tint: 'bg-white border-[#E2E9F3]',
              target: 'pod' as NavKey,
              filter: 'Received',
            },
            {
              label: 'POD Pending',
              value: podPending,
              icon: Clock,
              circleBg: 'bg-[#FF7A00]',
              valueColor: 'text-[#002057]',
              labelColor: 'text-[#0B1F3A]',
              tint: 'bg-[#FFFAF4] border-[#FDE2C4]',
              target: 'pod' as NavKey,
              filter: 'Pending',
            },
            {
              label: 'Overdue (10+ Days)',
              value: overdue10,
              icon: AlertTriangle,
              circleBg: 'bg-[#D91E18]',
              valueColor: 'text-[#B91C1C]',
              labelColor: 'text-[#B91C1C]',
              tint: 'bg-[#FFF6F6] border-[#F9D0D0]',
              target: 'pod' as NavKey,
              filter: 'Overdue 10+',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => onCardClick(card.target, card.filter)}
                className={`rounded-[16px] border px-3 py-3.5 text-left flex items-center gap-2.5 min-w-0 shadow-[0_2px_10px_rgba(0,32,87,0.045)] active:scale-[0.98] transition-transform ${card.tint}`}
              >
                <span
                  className={`w-10 h-10 min-[390px]:w-11 min-[390px]:h-11 rounded-full ${card.circleBg} text-white flex items-center justify-center shrink-0 shadow-sm`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[11px] font-bold leading-tight truncate ${card.labelColor}`}>
                    {card.label}
                  </p>
                  <p className={`text-[22px] min-[390px]:text-[25px] font-extrabold leading-none mt-1 tabular-nums ${card.valueColor}`}>
                    {card.value}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#7A8DA8] shrink-0 hidden min-[355px]:block" />
              </button>
            );
          })}
        </section>

        {/* POD Status Overview Donut Card */}
        <section
          aria-labelledby="mobile-pod-overview"
          className="card-surface rounded-[18px] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="mobile-pod-overview"
              className="text-[16px] font-extrabold text-[#002057] tracking-tight"
            >
              POD Status Overview
            </h2>
            <div className="relative shrink-0">
              <label className="sr-only" htmlFor="mobile-overview-range">
                Filter date range
              </label>
              <select
                id="mobile-overview-range"
                value={dateRange}
                onChange={(e) => onChangeDateRange(e.target.value as DateRangeKey)}
                className="appearance-none rounded-xl border border-[#CBD7E6] bg-white pl-2.5 pr-7 py-1.5 text-[11.5px] font-bold text-[#002057]"
              >
                {LIVE_DATE_RANGES.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.key === 'all'
                      ? 'All Time'
                      : opt.key === 'y2027'
                      ? 'FY 2027'
                      : opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#526581] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col min-[360px]:flex-row items-center gap-3.5 min-[360px]:gap-4">
            <div className="relative w-[132px] h-[132px] min-[390px]:w-[144px] min-[390px]:h-[144px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={mobileChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="92%"
                    startAngle={90}
                    endAngle={-270}
                    paddingAngle={totalTrips > 0 ? 2 : 0}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {mobileChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  {totalTrips > 0 && (
                    <Tooltip
                      formatter={(val, name) => [`${val} trips`, String(name)]}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[22px] font-extrabold text-[#002057] leading-none tabular-nums">
                  {totalTrips}
                </span>
                <span className="text-[11px] font-bold text-[#526581] mt-0.5">Trips</span>
              </div>
            </div>

            <div className="w-full min-w-0 space-y-2">
              {mobileDonutItems.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => onCardClick(item.target, item.filter)}
                  className="w-full flex items-center justify-between gap-2 text-left rounded-lg px-1.5 py-1 hover:bg-[#F3F7FD]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-[4px] shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="text-[12.5px] font-bold text-[#0B1F3A] truncate">
                      {item.name}
                    </span>
                  </span>
                  <span className="text-[12px] font-bold text-[#334663] tabular-nums whitespace-nowrap shrink-0">
                    {item.pct}% ({item.value})
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Quick Actions — 3 Primary Pastel Cards matching reference + Secondary Shortcuts */}
        <section aria-labelledby="mobile-quick-actions" className="space-y-2.5">
          <h2
            id="mobile-quick-actions"
            className="text-[16px] font-extrabold text-[#002057] tracking-tight px-0.5"
          >
            Quick Actions
          </h2>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onQuickAction('new_trip')}
              className="rounded-[16px] bg-[#E8F1FE] border border-[#D2E3FC] px-2 py-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.97] transition-transform min-h-[100px]"
            >
              <span className="w-10 h-10 rounded-full bg-[#0B65E8] text-white flex items-center justify-center shadow-sm">
                <Plus className="w-5 h-5 stroke-[2.6]" />
              </span>
              <span className="text-[12px] font-extrabold text-[#002057] leading-tight">
                New Trip
              </span>
            </button>

            <button
              type="button"
              onClick={() => onCardClick('owners', 'pending')}
              className="relative rounded-[16px] bg-[#FFF4E5] border border-[#FDE2C4] px-2 py-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.97] transition-transform min-h-[100px]"
            >
              {pendingApprovalCount > 0 && (
                <span className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E51616] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                  {pendingApprovalCount}
                </span>
              )}
              <span className="w-10 h-10 rounded-full bg-[#FF7A00] text-white flex items-center justify-center shadow-sm">
                <Users className="w-5 h-5" />
              </span>
              <span className="text-[12px] font-extrabold text-[#002057] leading-tight">
                Approve Owner
              </span>
            </button>

            <button
              type="button"
              onClick={() => (onAddOldPod ? onAddOldPod() : onQuickAction('pod_management'))}
              className="rounded-[16px] bg-[#F1ECFE] border border-[#E0D5FD] px-2 py-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-[0.97] transition-transform min-h-[100px]"
            >
              <span className="w-10 h-10 rounded-full bg-[#6F3DF4] text-white flex items-center justify-center shadow-sm">
                <CloudUpload className="w-5 h-5" />
              </span>
              <span className="text-[12px] font-extrabold text-[#002057] leading-tight">
                Add Old POD
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { key: 'courier_entry' as QuickActionKey, label: 'Courier Entry', icon: Package, color: 'text-[#FF7A00] bg-[#FFF2E6]' },
              { key: 'payments' as QuickActionKey, label: 'Payments & UTR', icon: IndianRupee, color: 'text-[#0B8F08] bg-[#EBF8EB]' },
              { key: 'owner_ledger' as QuickActionKey, label: 'Owner Ledger', icon: BookOpen, color: 'text-[#0B65E8] bg-[#EBF3FF]' },
              { key: 'reports' as QuickActionKey, label: 'Reports', icon: BarChart3, color: 'text-[#6F3DF4] bg-[#F2EDFF]' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onQuickAction(item.key)}
                  className="card-surface rounded-[14px] px-3 py-3 flex items-center gap-2.5 text-left active:scale-[0.98] transition-transform"
                >
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[12.5px] font-extrabold text-[#002057] leading-tight truncate">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Compact Owner-wise Pending POD List (No Horizontal Scroll) */}
        <section className="card-surface rounded-[18px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15.5px] font-extrabold text-[#002057]">
              POD Pending by Owner
            </h2>
            <button
              type="button"
              onClick={onViewAllOwners}
              className="text-xs font-extrabold text-[#0B65E8] whitespace-nowrap"
            >
              View All →
            </button>
          </div>
          {topPendingOwners.length === 0 ? (
            <p className="text-xs text-[#526581] bg-[#F8FAFD] border border-dashed border-[#D3DFEE] rounded-xl px-3 py-5 text-center">
              Approve owners and assign trips to track owner-wise pending PODs here.
            </p>
          ) : (
            <div className="divide-y divide-[#EBF0F7]">
              {topPendingOwners.map((owner) => (
                <button
                  key={owner.ownerUid}
                  type="button"
                  onClick={() => onSelectOwner(owner)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left active:bg-[#F5F8FD]"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold text-[#002057] truncate">
                      {owner.displayName}
                    </p>
                    <p className="text-[11px] text-[#526581] tabular-nums">
                      {owner.totalTrips} trips total
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="rounded-lg bg-[#FFF2E2] px-2 py-1 text-[11.5px] font-extrabold text-[#E66A00]">
                      {owner.podPending} Pending
                    </span>
                    {owner.overdue10 > 0 && (
                      <span className="rounded-lg bg-[#FDEAEA] px-2 py-1 text-[11.5px] font-extrabold text-[#D91E18]">
                        {owner.overdue10} (10+)
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ============================================================
          EXISTING DESKTOP ADMIN DASHBOARD (lg+) — PRESERVED INTACT
         ============================================================ */}
      <div className="hidden lg:block space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div
              className="w-[54px] h-[54px] rounded-full flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(255,122,0,0.32)]"
              style={{ background: 'linear-gradient(135deg, #FF9100 0%, #F16500 100%)' }}
            >
              <Crown className="w-7 h-7 text-white fill-white/15 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[26px] font-extrabold text-[#002057] tracking-tight leading-tight">
                Admin Dashboard
              </h1>
              <p className="text-[15px] font-medium text-[#3B5170] leading-snug">
                Welcome, {adminName}
                {loading ? ' · Syncing Firestore…' : ''}
              </p>
            </div>
          </div>
        </div>

        {(pendingApprovalCount > 0 || overdue10 > 0) && (
          <div className="grid grid-cols-2 gap-3">
            {pendingApprovalCount > 0 && (
              <button
                type="button"
                onClick={() => onCardClick('owners', 'pending')}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#FFD6AD] bg-[#FFF7ED] px-4 py-3 text-left hover:bg-[#FFEDD5] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#FF7A00] text-white flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-extrabold text-[#002057]">
                      {pendingApprovalCount} Owner Registration
                      {pendingApprovalCount > 1 ? 's' : ''} Pending Approval
                    </p>
                    <p className="text-xs text-[#526581]">
                      Review and approve accounts before assigning trips.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#E56C00] whitespace-nowrap">
                  Review →
                </span>
              </button>
            )}

            {overdue10 > 0 && (
              <button
                type="button"
                onClick={() => onCardClick('pod_pending_report', '10+ Days')}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-left hover:bg-[#FEE2E2] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#D91E18] text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-extrabold text-[#991B1B] tabular-nums">
                      {overdue10} Trip{overdue10 > 1 ? 's' : ''} Overdue 10+ Days for Original POD
                    </p>
                    <p className="text-xs text-[#B91C1C]">
                      Reminders stay active until physical receipt is confirmed.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#D91E18] whitespace-nowrap">
                  Open →
                </span>
              </button>
            )}
          </div>
        )}

        <KpiCards
          totalTrips={totalTrips}
          podReceived={podReceived}
          podPending={podPending}
          overdue10={overdue10}
          onCardClick={onCardClick}
        />

        <div className="grid grid-cols-12 gap-5 items-stretch">
          <div className="col-span-5">
            <OwnerPendingTable
              owners={ownerStats}
              onSelectOwner={onSelectOwner}
              onViewAllOwners={onViewAllOwners}
            />
          </div>
          <div className="col-span-4">
            <PendingTrendChart data={trendData} />
          </div>
          <div className="col-span-3">
            <PodStatusDonut
              totalTrips={totalTrips}
              received={podReceived}
              pending={podPending}
              onSegmentClick={(status) => onCardClick('pod', status)}
            />
          </div>
        </div>

        <QuickActionsGrid onAction={onQuickAction} />
      </div>
    </>
  );
};
