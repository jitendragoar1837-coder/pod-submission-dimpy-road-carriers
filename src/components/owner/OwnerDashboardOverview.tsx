import React, { useMemo } from 'react';
import {
  Truck,
  CheckCircle2,
  Clock,
  AlertTriangle,
  CloudUpload,
  Package,
  IndianRupee,
  BookOpen,
  ArrowRight,
  BellRing,
  Users,
} from 'lucide-react';
import type {
  FirestorePayment,
  FirestoreTrip,
  OwnerNavKey,
} from '../../types';
import {
  formatDateShort,
  formatINR,
  getEffectivePodStatus,
  getTripPendingDays,
  isTripReminderActive,
  type UserProfile,
} from '../../firebase/firestore';
import { PodStatusDonut } from '../dashboard/PodStatusDonut';
import { PodStatusBadge } from '../common/StatusBadge';

interface OwnerDashboardOverviewProps {
  owner: UserProfile;
  trips: FirestoreTrip[];
  payments: FirestorePayment[];
  loading: boolean;
  onCardClick: (target: OwnerNavKey, filter?: string) => void;
  onOpenTrip: (trip: FirestoreTrip) => void;
}

export const OwnerDashboardOverview: React.FC<OwnerDashboardOverviewProps> = ({
  owner,
  trips,
  payments,
  loading,
  onCardClick,
  onOpenTrip,
}) => {
  const displayName = owner.companyName?.trim() || owner.name?.trim() || owner.email;

  const stats = useMemo(() => {
    let received = 0;
    let pending = 0;
    let overdue10 = 0;
    let totalFreight = 0;
    let totalBalance = 0;
    let activeReminders = 0;

    for (const t of trips) {
      const eff = getEffectivePodStatus(t);
      if (eff === 'Received') received += 1;
      else pending += 1;
      if (eff === 'Overdue 10+') overdue10 += 1;
      if (isTripReminderActive(t)) activeReminders += 1;
      totalFreight += t.freightAmount;
      totalBalance += t.balanceAmount;
    }

    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    return {
      totalTrips: trips.length,
      received,
      pending,
      overdue10,
      totalFreight,
      totalPaid,
      totalBalance,
      activeReminders,
    };
  }, [trips, payments]);

  const recentTrips = trips.slice(0, 5);

  const kpiCards: Array<{
    key: string;
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    gradient: string;
    shadow: string;
    filter: string;
  }> = [
    {
      key: 'total',
      label: 'Total Trips',
      value: stats.totalTrips,
      icon: Truck,
      gradient: 'linear-gradient(135deg, #0D70F6 0%, #034BC2 100%)',
      shadow: '0 6px 18px rgba(4, 75, 193, 0.22)',
      filter: 'All',
    },
    {
      key: 'received',
      label: 'POD Received',
      value: stats.received,
      icon: CheckCircle2,
      gradient: 'linear-gradient(135deg, #0E9C0B 0%, #066C04 100%)',
      shadow: '0 6px 18px rgba(6, 108, 4, 0.22)',
      filter: 'Received',
    },
    {
      key: 'pending',
      label: 'POD Pending',
      value: stats.pending,
      icon: Clock,
      gradient: 'linear-gradient(135deg, #FF8B00 0%, #F16200 100%)',
      shadow: '0 6px 18px rgba(241, 98, 0, 0.24)',
      filter: 'Pending',
    },
    {
      key: 'overdue',
      label: '10+ Days Pending',
      value: stats.overdue10,
      icon: AlertTriangle,
      gradient: 'linear-gradient(135deg, #EB1919 0%, #B70707 100%)',
      shadow: '0 6px 18px rgba(183, 7, 7, 0.22)',
      filter: 'Overdue 10+',
    },
  ];

  const quickActions: Array<{
    key: OwnerNavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
    bg: string;
  }> = [
    { key: 'upload_pod', label: 'Upload POD', icon: CloudUpload, color: '#6F3DF4', bg: 'bg-[#F2EDFF]' },
    { key: 'courier', label: 'Courier Entry', icon: Package, color: '#FF7A00', bg: 'bg-[#FFF2E6]' },
    { key: 'payments', label: 'Payments & UTR', icon: IndianRupee, color: '#0B9808', bg: 'bg-[#EBF8EB]' },
    { key: 'ledger', label: 'My Ledger', icon: BookOpen, color: '#0A66EE', bg: 'bg-[#EBF3FF]' },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-[20px] bg-white border border-[#DCE5F1] shadow-[0_8px_24px_rgba(0,32,87,0.06)]">
        <div
          className="relative px-4 py-4 sm:px-6 sm:py-6"
          style={{
            background:
              'linear-gradient(135deg, #FFFFFF 0%, #FFFBF5 58%, #FFF3E4 100%)',
          }}
        >
          {/* Decorative orange corner wave matching mockup (no truck image) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute right-0 bottom-0 h-14 w-32 sm:h-24 sm:w-60"
          >
            <path
              d="M240,0 L240,120 L0,120 C95,112 175,80 240,0 Z"
              fill="#FF7A00"
            />
          </svg>

          <div className="relative z-10 flex items-start sm:items-center gap-3.5 sm:gap-4 w-full min-w-0">
            <div
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-white shrink-0 shadow-[0_6px_16px_rgba(255,122,0,0.34)]"
              style={{ background: 'linear-gradient(135deg, #FF991A 0%, #F16200 100%)' }}
            >
              <Users className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>
            <div className="min-w-0 flex-1 pr-6 sm:pr-12">
              <p className="text-[13px] sm:text-[14.5px] font-bold text-[#002057] leading-tight">
                Welcome,
              </p>
              <h1 className="text-[19px] sm:text-[26px] font-extrabold text-[#002057] tracking-tight leading-snug break-words whitespace-normal mt-0.5">
                {displayName}
              </h1>
              <p className="text-[12.5px] sm:text-[13.5px] font-semibold text-[#334663] mt-1 break-words">
                {owner.ownerCode ? `Owner ID : ${owner.ownerCode}` : owner.email}
                {loading ? ' · Syncing…' : ''}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Active POD Reminder Strip */}
      {stats.activeReminders > 0 && (
        <button
          type="button"
          onClick={() => onCardClick('upload_pod')}
          className={`w-full text-left rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
            stats.overdue10 > 0
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2]'
              : 'border-[#FFD6AD] bg-[#FFF7ED] text-[#9A3412] hover:bg-[#FFEDD5]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <BellRing className="w-5 h-5 shrink-0" />
            <p className="text-[13px] font-bold">
              {stats.overdue10 > 0
                ? `Urgent: ${stats.overdue10} unloaded trip(s) overdue 10+ days for original POD!`
                : `${stats.activeReminders} unloaded trip(s) awaiting original POD confirmation.`}{' '}
              <span className="font-medium">
                Reminders continue until Admin confirms physical receipt.
              </span>
            </p>
          </div>
          <span className="text-xs font-extrabold whitespace-nowrap">Upload POD →</span>
        </button>
      )}

      {/* 4 Summary KPI Cards */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => onCardClick('trips', c.filter)}
              className="kpi-card text-left rounded-[16px] sm:rounded-[18px] px-4 py-4 sm:px-5 sm:py-5 text-white flex items-center gap-3 sm:gap-4 min-h-[92px] sm:min-h-[108px]"
              style={{ background: c.gradient, boxShadow: c.shadow }}
            >
              <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <Icon className="w-6 h-6 sm:w-8 sm:h-8 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-[12px] sm:text-[13.5px] font-semibold text-white/95 truncate">
                  {c.label}
                </p>
                <p className="text-[28px] sm:text-[36px] font-extrabold leading-none tabular-nums mt-0.5">
                  {c.value}
                </p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Recent Trips + POD Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        <section className="lg:col-span-7 card-surface rounded-[18px] p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[16px] sm:text-[17px] font-extrabold text-[#002057]">
              Recent Trips / Consignments
            </h2>
            <button
              type="button"
              onClick={() => onCardClick('trips', 'All')}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0B65E8] hover:text-[#002057]"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentTrips.length === 0 ? (
            <div className="flex-1 min-h-[180px] flex flex-col items-center justify-center text-center rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE] p-6">
              <Truck className="w-8 h-8 text-[#0B65E8] mb-2" />
              <p className="text-sm font-bold text-[#002057]">No trips assigned yet</p>
              <p className="text-xs text-[#526581] mt-1">
                Trips assigned to your account by Dimpy Road Carrier will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full min-w-[460px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-bold text-[#002057]">
                    <th className="py-2.5 px-3 rounded-tl-xl border-b border-[#D5DFEE]">Vehicle / Ref</th>
                    <th className="py-2.5 px-2.5 border-b border-[#D5DFEE]">Date</th>
                    <th className="py-2.5 px-2.5 border-b border-[#D5DFEE]">From – To</th>
                    <th className="py-2.5 px-3 rounded-tr-xl border-b border-[#D5DFEE] text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTrips.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => onOpenTrip(t)}
                      className="cursor-pointer hover:bg-[#F5F8FD] transition-colors"
                    >
                      <td className="py-2.5 px-3 border-b border-[#EBF0F7]">
                        <p className="font-mono font-bold text-[#002057]">{t.vehicleNumber}</p>
                        <p className="text-[11px] font-mono text-[#64748B]">{t.lrNumber}</p>
                      </td>
                      <td className="py-2.5 px-2.5 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">
                        {formatDateShort(t.createdAt)}
                      </td>
                      <td className="py-2.5 px-2.5 border-b border-[#EBF0F7] text-[#334663]">
                        {t.routeFrom} – {t.routeTo}
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right">
                        <PodStatusBadge
                          status={getEffectivePodStatus(t)}
                          pendingDays={getTripPendingDays(t)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="lg:col-span-5">
          <PodStatusDonut
            title="POD Status"
            totalTrips={stats.totalTrips}
            received={stats.received}
            pending={stats.pending}
            onSegmentClick={(st) => onCardClick('trips', st)}
          />
        </div>
      </div>

      {/* Payment Summary + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <section className="lg:col-span-5 card-surface rounded-[18px] p-4 sm:p-5 grid grid-cols-3 gap-3 items-center">
          <div>
            <p className="text-[11px] font-bold text-[#526581]">Total Freight</p>
            <p className="text-[15px] sm:text-[17px] font-extrabold font-mono text-[#002057] tabular-nums mt-0.5">
              {formatINR(stats.totalFreight)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#526581]">Received Paid</p>
            <p className="text-[15px] sm:text-[17px] font-extrabold font-mono text-[#0B8F08] tabular-nums mt-0.5">
              {formatINR(stats.totalPaid)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#526581]">Pending Bal.</p>
            <p className="text-[15px] sm:text-[17px] font-extrabold font-mono text-[#D91E18] tabular-nums mt-0.5">
              {formatINR(stats.totalBalance)}
            </p>
          </div>
        </section>

        <section className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.key}
                type="button"
                onClick={() => onCardClick(a.key)}
                className="card-surface card-surface-hover rounded-[16px] px-3 py-4 flex flex-col items-center justify-center gap-2 text-center"
              >
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center ${a.bg}`}
                  style={{ color: a.color }}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <span className="text-[12.5px] font-extrabold text-[#002057] leading-tight">
                  {a.label}
                </span>
              </button>
            );
          })}
        </section>
      </div>
    </div>
  );
};
