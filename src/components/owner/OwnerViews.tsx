import React, { useMemo, useState } from 'react';
import {
  Truck,
  Search,
  CloudUpload,
  Package,
  IndianRupee,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  ExternalLink,
  HardDrive,
  Lock,
  BellRing,
  Eye,
  X,
  Info,
} from 'lucide-react';
import type {
  FirestoreCourier,
  FirestoreLedgerEntry,
  FirestorePayment,
  FirestorePod,
  FirestoreTrip,
  PodStatus,
} from '../../types';
import {
  createCourierEntry,
  formatDateShort,
  formatDateTime,
  formatINR,
  getEffectivePodStatus,
  getTripPendingDays,
  isTripReminderActive,
  markTripUnloadedByOwner,
  submitOwnerPodLinks,
  timestampToMillis,
} from '../../firebase/firestore';
import {
  isValidHttpsDocumentUrl,
  validateDocumentFile,
} from '../../services/storage/podStorage';
import { PageHeader } from '../common/PageHeader';
import { TripAmountSummaryCard } from '../common/TripAmountSummaryCard';
import {
  CourierStatusBadge,
  PaymentStatusBadge,
  PodStatusBadge,
  TripStatusBadge,
} from '../common/StatusBadge';

// ============================================================
// 1. Owner My Trips View (with Mark Truck Unloaded)
// ============================================================

export const OwnerTripsView: React.FC<{
  trips: FirestoreTrip[];
  initialFilter?: string;
  isPreviewMode?: boolean;
  onGoUploadPod: (tripId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}> = ({ trips, initialFilter, isPreviewMode, onGoUploadPod, onRefresh, onToast }) => {
  const [search, setSearch] = useState('');
  const [podFilter, setPodFilter] = useState<'All' | PodStatus>(
    initialFilter === 'Received' ||
      initialFilter === 'Pending' ||
      initialFilter === 'Overdue 10+'
      ? initialFilter
      : 'All'
  );
  const [unloadingTrip, setUnloadingTrip] = useState<FirestoreTrip | null>(null);
  const [viewingTrip, setViewingTrip] = useState<FirestoreTrip | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      const eff = getEffectivePodStatus(t);
      if (podFilter === 'Pending' && eff === 'Received') return false;
      if (podFilter === 'Received' && eff !== 'Received') return false;
      if (podFilter === 'Overdue 10+' && eff !== 'Overdue 10+') return false;
      if (q) {
        return (
          t.vehicleNumber.toLowerCase().includes(q) ||
          t.lrNumber.toLowerCase().includes(q) ||
          t.routeFrom.toLowerCase().includes(q) ||
          t.routeTo.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [trips, search, podFilter]);

  const handleConfirmUnload = async () => {
    if (!unloadingTrip) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await markTripUnloadedByOwner(unloadingTrip.id);
      await onRefresh();
      setUnloadingTrip(null);
      onToast(
        'Truck marked Unloaded. Daily POD reminders are now active until Admin confirms physical receipt.',
        'info'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to mark truck as unloaded.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="My Trips / Consignments"
        subtitle="Mark trucks unloaded after actual unloading and monitor POD & payment status."
        icon={Truck}
      />

      {errorMsg && (
        <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="card-surface rounded-[18px] p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vehicle, ref, or route…"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white pl-9 pr-3 py-2 text-[13px]"
          />
        </div>
        <select
          value={podFilter}
          onChange={(e) => setPodFilter(e.target.value as 'All' | PodStatus)}
          className="rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 text-[13px] font-semibold text-[#002057]"
        >
          <option value="All">All Trips</option>
          <option value="Pending">POD Pending</option>
          <option value="Overdue 10+">10+ Days Overdue</option>
          <option value="Received">POD Received</option>
        </select>
      </section>

      <section className="card-surface rounded-[18px] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center text-xs text-[#526581]">
            No trips found in your account.
          </div>
        ) : (
          <>
            {/* Mobile Compact Stacked Cards (zero horizontal scroll) */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {filtered.map((t) => {
                const eff = getEffectivePodStatus(t);
                const days = getTripPendingDays(t);
                const canUnload = t.status === 'In Transit' && !t.unloadedAt;

                return (
                  <div key={t.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[15px] font-extrabold text-[#002057] truncate">
                          {t.vehicleNumber}
                        </p>
                        <p className="text-[11.5px] font-mono text-[#64748B] truncate">
                          {t.lrNumber}
                        </p>
                        <p className="text-[12.5px] text-[#334663] mt-0.5 break-words">
                          {t.routeFrom} → {t.routeTo}
                        </p>
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <PodStatusBadge status={eff} pendingDays={days} />
                        <TripStatusBadge status={t.status} />
                      </div>
                    </div>

                    <div className="space-y-1.5 rounded-xl bg-[#F4F7FB] p-2.5">
                      <div className="grid grid-cols-4 gap-1 text-center">
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Freight</p>
                          <p className="text-[11px] font-mono font-bold text-[#002057] tabular-nums break-all">
                            {formatINR(t.freightAmount)}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Comm.</p>
                          <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">
                            {formatINR(t.commissionAmount)}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Loading</p>
                          <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">
                            {formatINR(t.loadingExpenses)}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                          <p className="text-[9.5px] font-bold text-[#64748B]">TDS</p>
                          <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">
                            {formatINR(t.tdsAmount)}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[#DDE6F2] text-center">
                        <div className="rounded-lg bg-white py-1 px-1.5">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Advance</p>
                          <p className="text-[12px] font-mono font-extrabold text-[#0B8F08] tabular-nums">
                            {formatINR(t.advancePaid)}
                          </p>
                        </div>
                        <div className={`rounded-lg py-1 px-1.5 ${t.balanceAmount < 0 ? 'bg-[#FEF2F2]' : 'bg-[#E8FBE8]'}`}>
                          <p className={`text-[9.5px] font-bold ${t.balanceAmount < 0 ? 'text-[#B91C1C]' : 'text-[#0B8F08]'}`}>Balance</p>
                          <p className={`text-[12px] font-mono font-extrabold tabular-nums ${t.balanceAmount < 0 ? 'text-[#D91E18]' : 'text-[#0B8F08]'}`}>
                            {formatINR(t.balanceAmount)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px] text-[#526581]">
                        <span>Trip: {formatDateShort(t.createdAt)}</span>
                        <span>Unload: {t.unloadedAt ? formatDateShort(t.unloadedAt) : 'Pending'}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingTrip(t)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF4FC] hover:bg-[#DCE7F7] px-3 py-2 text-xs font-extrabold text-[#002057]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                        View Details
                      </button>
                      {canUnload && !isPreviewMode && (
                        <button
                          type="button"
                          onClick={() => setUnloadingTrip(t)}
                          className="rounded-xl bg-[#0B65E8] hover:bg-[#0452C8] px-3 py-2 text-xs font-bold text-white"
                        >
                          Truck Unloaded
                        </button>
                      )}
                      {!t.adminConfirmedPhysicalPod && t.unloadedAt && (
                        <button
                          type="button"
                          onClick={() => onGoUploadPod(t.id)}
                          className="rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] px-3 py-2 text-xs font-bold text-white"
                        >
                          Upload POD
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[1080px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Vehicle / Ref</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">From – To</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Freight</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Comm.</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Loading</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">TDS</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Advance</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Balance</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Trip Date</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Unloading</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">POD Status</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((t) => {
                    const eff = getEffectivePodStatus(t);
                    const days = getTripPendingDays(t);
                    const canUnload = t.status === 'In Transit' && !t.unloadedAt;

                    return (
                      <tr key={t.id} className="hover:bg-[#F5F8FD]">
                        <td className="py-3 px-4 border-b border-[#EBF0F7]">
                          <p className="font-mono font-extrabold text-[#002057]">{t.vehicleNumber}</p>
                          <p className="text-[11px] font-mono text-[#64748B]">{t.lrNumber}</p>
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#334663]">
                          {t.routeFrom} → {t.routeTo}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">
                          {formatINR(t.freightAmount)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono text-[#334663] tabular-nums">
                          {formatINR(t.commissionAmount)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono text-[#334663] tabular-nums">
                          {formatINR(t.loadingExpenses)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono text-[#334663] tabular-nums">
                          {formatINR(t.tdsAmount)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#0B8F08] tabular-nums">
                          {formatINR(t.advancePaid)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-extrabold text-[#0B8F08] bg-[#F2FCF2] tabular-nums">
                          {formatINR(t.balanceAmount)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">
                          {formatDateShort(t.createdAt)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">
                          {t.unloadedAt ? formatDateShort(t.unloadedAt) : '—'}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7]">
                          <PodStatusBadge status={eff} pendingDays={days} />
                        </td>
                        <td className="py-3 px-4 border-b border-[#EBF0F7] text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingTrip(t)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] hover:bg-[#DCE7F7] px-2.5 py-1.5 text-xs font-bold text-[#002057]"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                              View
                            </button>
                            {canUnload && !isPreviewMode && (
                              <button
                                type="button"
                                onClick={() => setUnloadingTrip(t)}
                                className="rounded-lg bg-[#0B65E8] hover:bg-[#0452C8] px-2.5 py-1.5 text-xs font-bold text-white whitespace-nowrap"
                              >
                                Unloaded
                              </button>
                            )}
                            {!t.adminConfirmedPhysicalPod && t.unloadedAt && (
                              <button
                                type="button"
                                onClick={() => onGoUploadPod(t.id)}
                                className="rounded-lg bg-[#FF7A00] hover:bg-[#E56C00] px-2.5 py-1.5 text-xs font-bold text-white whitespace-nowrap"
                              >
                                POD
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Read-Only Owner Trip Details Modal (matching Desktop & Mobile mockup, strictly non-editable) */}
      {viewingTrip && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewingTrip(null)}
        >
          <div
            className="bg-[#EEF3FA] rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-2xl w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 space-y-4 pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[17px] font-extrabold text-[#002057]">
                  Trip Details (View Only)
                </h3>
                <p className="text-xs font-mono text-[#526581] break-words">
                  {viewingTrip.vehicleNumber} · {viewingTrip.lrNumber} · {viewingTrip.routeFrom} → {viewingTrip.routeTo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingTrip(null)}
                aria-label="Close trip details"
                className="p-2 rounded-xl bg-white hover:bg-[#EEF3FA] text-[#526581] border border-[#DCE5F1] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <section className="bg-white rounded-[18px] border border-[#DCE5F1] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
                <div className="flex items-center gap-2">
                  <IndianRupee className="w-4 h-4 shrink-0" />
                  <h4 className="text-[14.5px] font-extrabold">Trip & Payment Details</h4>
                </div>
                <PodStatusBadge
                  status={getEffectivePodStatus(viewingTrip)}
                  pendingDays={getTripPendingDays(viewingTrip)}
                />
              </div>

              <dl className="divide-y divide-[#EBF0F7] text-[13.5px]">
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-[#1E3354]">Freight Amount</dt>
                  <dd className="font-mono font-extrabold text-[#002057] tabular-nums">
                    {formatINR(viewingTrip.freightAmount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-[#1E3354]">Commission</dt>
                  <dd className="font-mono font-bold text-[#002057] tabular-nums">
                    {formatINR(viewingTrip.commissionAmount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-[#1E3354]">Loading Expenses</dt>
                  <dd className="font-mono font-bold text-[#002057] tabular-nums">
                    {formatINR(viewingTrip.loadingExpenses)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-[#1E3354]">TDS</dt>
                  <dd className="font-mono font-bold text-[#002057] tabular-nums">
                    {formatINR(viewingTrip.tdsAmount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-[#1E3354]">Advance Amount</dt>
                  <dd className="font-mono font-extrabold text-[#0B8F08] bg-[#ECFDF3] border border-[#A7F3D0] rounded-lg px-2.5 py-0.5 tabular-nums">
                    {formatINR(viewingTrip.advancePaid)}
                  </dd>
                </div>
                <div className="-mx-2 px-2 py-2.5 rounded-xl bg-[#E8FBE8] flex items-center justify-between gap-3">
                  <dt className="font-extrabold text-[#002057]">Balance Amount</dt>
                  <dd className="font-mono font-extrabold text-[#0B8F08] text-[15px] tabular-nums">
                    {formatINR(viewingTrip.balanceAmount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="font-semibold text-[#1E3354]">Trip Date</dt>
                  <dd className="inline-flex items-center gap-1.5 font-semibold text-[#0B1F3A] text-[12.5px]">
                    <Calendar className="w-3.5 h-3.5 text-[#526581]" />
                    {formatDateTime(viewingTrip.createdAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="font-semibold text-[#1E3354]">Unloading Date</dt>
                  <dd className="inline-flex items-center gap-1.5 font-semibold text-[#0B1F3A] text-[12.5px]">
                    <Calendar className="w-3.5 h-3.5 text-[#526581]" />
                    {viewingTrip.unloadedAt
                      ? formatDateTime(viewingTrip.unloadedAt)
                      : 'Not unloaded yet'}
                  </dd>
                </div>
              </dl>

              <p className="inline-flex items-start gap-1.5 text-[11.5px] font-semibold text-[#526581] pt-1">
                <Info className="w-3.5 h-3.5 text-[#0B65E8] shrink-0 mt-0.5" />
                <span>
                  Balance = Freight − (Commission + Loading Expenses + TDS + Advance). Financial values are managed by Dimpy Road Carrier Admin.
                </span>
              </p>
            </section>

            <TripAmountSummaryCard
              freightAmount={viewingTrip.freightAmount}
              commissionAmount={viewingTrip.commissionAmount}
              loadingExpenses={viewingTrip.loadingExpenses}
              tdsAmount={viewingTrip.tdsAmount}
              advancePaid={viewingTrip.advancePaid}
              balanceAmount={viewingTrip.balanceAmount}
            />
          </div>
        </div>
      )}

      {unloadingTrip && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-md w-full p-5 space-y-4">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#EEF4FC] text-[#0B65E8] flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-[16px] font-extrabold text-[#002057]">
                  Mark Truck as Unloaded?
                </h3>
                <p className="text-xs font-mono text-[#526581]">
                  {unloadingTrip.vehicleNumber} · {unloadingTrip.routeFrom} → {unloadingTrip.routeTo}
                </p>
              </div>
            </div>
            <p className="text-[13px] text-[#334663] leading-relaxed">
              Confirm only <strong>after actual unloading</strong>. The system will record the
              current unloading date & time and start daily POD reminders until Dimpy Road
              Carrier confirms physical receipt of the original POD.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnloadingTrip(null)}
                className="px-4 py-2 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmUnload()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B65E8] hover:bg-[#0452C8] text-xs font-extrabold text-white disabled:opacity-70"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Confirm Truck Unloaded
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 2. Owner Upload POD View (Front & Back Required)
// ============================================================

export const OwnerUploadPodView: React.FC<{
  ownerUid: string;
  trips: FirestoreTrip[];
  pods: FirestorePod[];
  initialTripId?: string;
  isPreviewMode?: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}> = ({ ownerUid, trips, pods, initialTripId, isPreviewMode, onRefresh, onToast }) => {
  const pendingTrips = useMemo(
    () =>
      trips.filter(
        (t) => !t.adminConfirmedPhysicalPod && t.podStatus !== 'Received'
      ),
    [trips]
  );

  const [selectedTripId, setSelectedTripId] = useState(
    initialTripId || pendingTrips[0]?.id || ''
  );
  const [frontUrl, setFrontUrl] = useState('');
  const [backUrl, setBackUrl] = useState('');
  const [frontFileName, setFrontFileName] = useState<string | null>(null);
  const [backFileName, setBackFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const existingPod = useMemo(
    () => pods.find((p) => p.tripId === selectedTripId),
    [pods, selectedTripId]
  );

  const handleFilePick = (side: 'front' | 'back', e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) {
      if (side === 'front') setFrontFileName(null);
      else setBackFileName(null);
      return;
    }
    const validation = validateDocumentFile(file, side === 'front' ? 'pod_front' : 'pod_back');
    if (validation.ok === false) {
      setErrorMsg(validation.error);
      return;
    }
    if (side === 'front') setFrontFileName(file.name);
    else setBackFileName(file.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isPreviewMode) {
      setErrorMsg('POD submission is disabled while Admin is previewing an owner portal.');
      return;
    }
    if (!selectedTripId) {
      setErrorMsg('Select a pending trip first.');
      return;
    }
    if (!isValidHttpsDocumentUrl(frontUrl) || !isValidHttpsDocumentUrl(backUrl)) {
      setErrorMsg(
        'Both Front POD and Back POD must be valid HTTPS URLs (required by Firestore security rules). Direct local file upload activates once Cloudflare R2 is connected.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitOwnerPodLinks({
        existingPodId: existingPod?.id,
        ownerUid,
        tripId: selectedTripId,
        frontUrl,
        backUrl,
      });
      await onRefresh();
      setFrontUrl('');
      setBackUrl('');
      onToast(
        'Both POD sides submitted. Reminders remain active until Admin confirms physical original receipt.',
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit POD links.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Upload POD (Front & Back)"
        subtitle="Submit both Front and Back sides of the signed POD copy."
        icon={CloudUpload}
      />

      <div className="rounded-2xl border border-[#C7DCF9] bg-[#F1F6FE] px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-[#002057]">
        <HardDrive className="w-4 h-4 text-[#0B65E8] shrink-0 mt-0.5" />
        <p>
          <strong>Cloudflare R2 Upload Pending:</strong> You can validate JPG, PNG, WebP, or PDF
          files locally (up to 10 MB). Direct binary file upload will turn on once Cloudflare R2
          storage is configured. In the meantime, you can submit hosted <code>https://</code>{' '}
          links for both Front & Back POD sides directly to Firestore.
        </p>
      </div>

      <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-4">
        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#002057] mb-1">
              Select Pending POD Trip *
            </label>
            <select
              required
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 text-[13.5px]"
            >
              {pendingTrips.length === 0 && <option value="">No pending POD trips</option>}
              {pendingTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.vehicleNumber} ({t.lrNumber}) — {t.routeFrom} → {t.routeTo}
                  {t.unloadedAt ? '' : ' [Not marked unloaded yet]'}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Front Side */}
            <div className="rounded-2xl border border-[#DCE5F1] bg-[#F8FAFD] p-4 space-y-3">
              <p className="text-sm font-extrabold text-[#002057]">Front POD Side *</p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => handleFilePick('front', e)}
                className="block w-full text-xs text-[#526581] file:mr-3 file:rounded-lg file:border-0 file:bg-[#EEF4FC] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-[#002057]"
              />
              {frontFileName && (
                <p className="text-[11px] font-semibold text-[#E66A00]">
                  Selected locally: {frontFileName} (awaiting R2 backend)
                </p>
              )}
              <div>
                <label className="block text-[11.5px] font-bold text-[#526581] mb-1">
                  Front POD HTTPS URL *
                </label>
                <input
                  type="url"
                  required
                  value={frontUrl}
                  onChange={(e) => setFrontUrl(e.target.value)}
                  placeholder="https://example.com/pod-front.pdf"
                  className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 text-[13px]"
                />
              </div>
            </div>

            {/* Back Side */}
            <div className="rounded-2xl border border-[#DCE5F1] bg-[#F8FAFD] p-4 space-y-3">
              <p className="text-sm font-extrabold text-[#002057]">Back POD Side *</p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => handleFilePick('back', e)}
                className="block w-full text-xs text-[#526581] file:mr-3 file:rounded-lg file:border-0 file:bg-[#EEF4FC] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-[#002057]"
              />
              {backFileName && (
                <p className="text-[11px] font-semibold text-[#E66A00]">
                  Selected locally: {backFileName} (awaiting R2 backend)
                </p>
              )}
              <div>
                <label className="block text-[11.5px] font-bold text-[#526581] mb-1">
                  Back POD HTTPS URL *
                </label>
                <input
                  type="url"
                  required
                  value={backUrl}
                  onChange={(e) => setBackUrl(e.target.value)}
                  placeholder="https://example.com/pod-back.pdf"
                  className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 text-[13px]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between flex-wrap gap-3">
            <p className="text-xs text-[#526581]">
              Both sides are mandatory per Firestore Security Rules.
            </p>
            <button
              type="submit"
              disabled={submitting || pendingTrips.length === 0 || isPreviewMode}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] disabled:opacity-60 px-6 py-2.5 text-[13.5px] font-extrabold text-white"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
              Submit Both POD Sides
            </button>
          </div>
        </form>
      </section>

      {/* Submitted POD List */}
      <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-3">
        <h2 className="text-[15px] font-extrabold text-[#002057]">Your POD Submissions</h2>
        {pods.length === 0 ? (
          <p className="text-xs text-[#526581]">No digital PODs submitted yet.</p>
        ) : (
          <div className="divide-y divide-[#EBF0F7]">
            {pods.map((p) => {
              const trip = trips.find((t) => t.id === p.tripId);
              return (
                <div
                  key={p.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px]"
                >
                  <div>
                    <p className="font-mono font-bold text-[#002057]">
                      {trip ? `${trip.vehicleNumber} (${trip.lrNumber})` : p.tripId}
                    </p>
                    <p className="text-xs text-[#526581]">
                      Status: <strong>{p.status}</strong> ·{' '}
                      {p.confirmedAt
                        ? `Confirmed ${formatDateTime(p.confirmedAt)}`
                        : p.submittedAt
                          ? `Submitted ${formatDateTime(p.submittedAt)}`
                          : 'Pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.frontUrl && (
                      <a
                        href={p.frontUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] px-2.5 py-1.5 text-xs font-bold text-[#0B65E8]"
                      >
                        <ExternalLink className="w-3 h-3" /> Front
                      </a>
                    )}
                    {p.backUrl && (
                      <a
                        href={p.backUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] px-2.5 py-1.5 text-xs font-bold text-[#0B65E8]"
                      >
                        <ExternalLink className="w-3 h-3" /> Back
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

// ============================================================
// 3. Owner Courier / Docket Entry View
// ============================================================

export const OwnerCourierView: React.FC<{
  ownerUid: string;
  trips: FirestoreTrip[];
  couriers: FirestoreCourier[];
  isPreviewMode?: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}> = ({ ownerUid, trips, couriers, isPreviewMode, onRefresh, onToast }) => {
  const pendingTrips = useMemo(
    () =>
      trips.filter(
        (t) => !t.adminConfirmedPhysicalPod && t.podStatus !== 'Received'
      ),
    [trips]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [courierName, setCourierName] = useState('');
  const [docketNumber, setDocketNumber] = useState('');
  const [slipUrl, setSlipUrl] = useState('');
  const [localSlip, setLocalSlip] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleId = (id: string) =>
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isPreviewMode) {
      setErrorMsg('Courier entry is disabled in Admin preview mode.');
      return;
    }
    if (selectedIds.length === 0) {
      setErrorMsg('Select at least one pending POD trip.');
      return;
    }
    if (slipUrl.trim() && !isValidHttpsDocumentUrl(slipUrl)) {
      setErrorMsg('Courier slip link must be a valid HTTPS URL.');
      return;
    }

    const lrNumbers = pendingTrips
      .filter((t) => selectedIds.includes(t.id))
      .map((t) => t.lrNumber);

    setSaving(true);
    try {
      await createCourierEntry({
        ownerUid,
        tripIds: selectedIds,
        lrNumbers,
        courierName,
        docketNumber,
        slipUrl: slipUrl.trim() || undefined,
        isAdminAction: false,
      });
      await onRefresh();
      setSelectedIds([]);
      setCourierName('');
      setDocketNumber('');
      setSlipUrl('');
      setLocalSlip(null);
      onToast(
        'Courier docket submitted. Reminders continue until Admin confirms physical receipt.',
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save courier entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Courier / Docket Entry"
        subtitle="Submit courier details after dispatching original physical PODs. Multiple trips can share one docket."
        icon={Package}
      />

      <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-4">
        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#002057] mb-1">
              Select Pending POD Trips (multi-select) *
            </label>
            {pendingTrips.length === 0 ? (
              <p className="text-xs text-[#526581] bg-[#F8FAFD] border border-dashed border-[#D3DFEE] rounded-xl p-3">
                No pending POD trips available.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto rounded-xl border border-[#CBD7E6] divide-y divide-[#EBF0F7]">
                {pendingTrips.map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-[#F5F8FD] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(t.id)}
                      onChange={() => toggleId(t.id)}
                    />
                    <span className="font-mono font-bold text-[#002057]">
                      {t.vehicleNumber}
                    </span>
                    <span className="text-[#526581] truncate">
                      {t.routeFrom} → {t.routeTo} ({t.lrNumber})
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Courier Company *
              </label>
              <input
                type="text"
                required
                value={courierName}
                onChange={(e) => setCourierName(e.target.value)}
                placeholder="Bluedart / DTDC / India Post"
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Docket Number *
              </label>
              <input
                type="text"
                required
                value={docketNumber}
                onChange={(e) => setDocketNumber(e.target.value.toUpperCase())}
                placeholder="e.g. 7894561230"
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2 text-[13px] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Courier Slip HTTPS URL (optional)
              </label>
              <input
                type="url"
                value={slipUrl}
                onChange={(e) => setSlipUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Or Pick Slip File (R2 pending)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) {
                    setLocalSlip(null);
                    return;
                  }
                  const v = validateDocumentFile(file, 'courier_slip');
                  if (v.ok === false) setErrorMsg(v.error);
                  else setLocalSlip(file.name);
                }}
                className="block w-full text-xs text-[#526581] file:mr-2 file:rounded-lg file:border-0 file:bg-[#EEF4FC] file:px-2.5 file:py-1.5 file:text-xs file:font-bold file:text-[#002057]"
              />
              {localSlip && (
                <p className="text-[11px] text-[#E66A00] mt-1">
                  Validated locally: {localSlip}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || isPreviewMode}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] disabled:opacity-60 px-5 py-2.5 text-[13px] font-extrabold text-white"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Submit Courier Docket
            </button>
          </div>
        </form>
      </section>

      <section className="card-surface rounded-[18px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EBF0F7]">
          <h2 className="text-[15px] font-extrabold text-[#002057]">Submitted Dockets</h2>
        </div>
        {couriers.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#526581]">No courier entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-2.5 px-4 border-b border-[#D5DFEE]">Courier</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE]">Docket</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE]">Trips</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE]">Date</th>
                  <th className="py-2.5 px-4 border-b border-[#D5DFEE] text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {couriers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F5F8FD]">
                    <td className="py-2.5 px-4 border-b border-[#EBF0F7] font-bold text-[#002057]">
                      {c.courierName}
                    </td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] font-mono">
                      {c.docketNumber}
                    </td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-xs font-mono text-[#526581]">
                      {c.lrNumbers.join(', ')}
                    </td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-xs text-[#526581]">
                      {formatDateShort(c.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-right">
                      <CourierStatusBadge status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

// ============================================================
// 4. Owner Payments & UTR View
// ============================================================

export const OwnerPaymentsView: React.FC<{
  trips: FirestoreTrip[];
  payments: FirestorePayment[];
}> = ({ trips, payments }) => {
  const lockedTrips = trips.filter((t) => !t.adminConfirmedPhysicalPod).length;
  const eligibleTrips = trips.filter((t) => t.adminConfirmedPhysicalPod && t.balanceAmount > 0);
  const advanceTotal = payments
    .filter((p) => p.type === 'Advance')
    .reduce((s, p) => s + p.amount, 0);
  const finalTotal = payments
    .filter((p) => p.type === 'Final Balance')
    .reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Payments & UTR"
        subtitle="Track Advance transfers, Final Balance eligibility, and bank UTR references."
        icon={IndianRupee}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card-surface rounded-2xl p-4">
          <p className="text-xs font-bold text-[#526581]">Advance Received</p>
          <p className="text-xl font-extrabold font-mono text-[#0B65E8] tabular-nums mt-1">
            {formatINR(advanceTotal)}
          </p>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <p className="text-xs font-bold text-[#526581]">Final Balance Received</p>
          <p className="text-xl font-extrabold font-mono text-[#0B8F08] tabular-nums mt-1">
            {formatINR(finalTotal)}
          </p>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <p className="text-xs font-bold text-[#526581]">Balance Eligibility</p>
          <p className="text-sm font-extrabold text-[#002057] mt-1.5">
            {eligibleTrips.length} Unlocked · {lockedTrips} Awaiting Original POD
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-[#CBD7E6] bg-[#F8FAFD] px-4 py-3 flex items-start gap-2.5 text-xs text-[#334663]">
        <Lock className="w-4 h-4 text-[#002057] shrink-0 mt-0.5" />
        <span>
          Final Balance payments are released <strong>only after</strong> Dimpy Road Carrier
          confirms physical receipt of the original signed POD. Advance payments remain separate.
        </span>
      </div>

      <section className="card-surface rounded-[18px] overflow-hidden">
        {payments.length === 0 ? (
          <p className="p-10 text-center text-xs text-[#526581]">
            No payment transfers recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Date</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Trip Ref</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Type / Mode</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">UTR Number</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Amount</th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F5F8FD]">
                    <td className="py-3 px-4 border-b border-[#EBF0F7] text-xs text-[#526581]">
                      {formatDateShort(p.createdAt)}
                    </td>
                    <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono text-xs">
                      {p.lrNumber}
                    </td>
                    <td className="py-3 px-3 border-b border-[#EBF0F7] font-bold text-[#002057]">
                      {p.type} {p.mode ? `(${p.mode})` : ''}
                    </td>
                    <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono text-xs">
                      {p.utrNumber}
                    </td>
                    <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-extrabold text-[#0B8F08] tabular-nums">
                      {formatINR(p.amount)}
                    </td>
                    <td className="py-3 px-4 border-b border-[#EBF0F7] text-right">
                      <PaymentStatusBadge status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

// ============================================================
// 5. Owner Ledger / Statement View
// ============================================================

export const OwnerMyLedgerView: React.FC<{
  ledger: FirestoreLedgerEntry[];
  trips: FirestoreTrip[];
}> = ({ ledger, trips }) => {
  const tripMap = useMemo(() => new Map(trips.map((t) => [t.id, t])), [trips]);

  const rows = useMemo(() => {
    const sorted = [...ledger].sort(
      (a, b) => timestampToMillis(a.createdAt) - timestampToMillis(b.createdAt)
    );
    let run = 0;
    return sorted
      .map((entry) => {
        run += entry.debit - entry.credit;
        return { entry, runningBalance: run };
      })
      .reverse();
  }, [ledger]);

  const tripFinancials = useMemo(() => {
    let freight = 0;
    let commission = 0;
    let loading = 0;
    let tds = 0;
    let advance = 0;
    let balance = 0;
    for (const t of trips) {
      freight += t.freightAmount;
      commission += t.commissionAmount;
      loading += t.loadingExpenses;
      tds += t.tdsAmount;
      advance += t.advancePaid;
      balance += t.balanceAmount;
    }
    return { freight, commission, loading, tds, advance, balance };
  }, [trips]);

  const totalDebit = ledger.reduce((s, e) => s + e.debit, 0);
  const totalCredit = ledger.reduce((s, e) => s + e.credit, 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="My Ledger / Statement"
        subtitle="Your live account statement from Dimpy Road Carrier."
        icon={BookOpen}
      />

      <div className="rounded-2xl border border-[#C7DCF9] bg-[#EEF5FF] px-4 py-3 flex items-start gap-3">
        <Calendar className="w-5 h-5 text-[#0B65E8] shrink-0 mt-0.5" />
        <div className="text-[13px] text-[#002057]">
          <p className="font-extrabold">System Starting 1 January 2027</p>
          <p className="text-xs text-[#334663] mt-0.5">
            Historical trips and prior transactions remain accessible and are never blocked.
          </p>
        </div>
      </div>

      {/* Trip Financial Summary (Read-Only) */}
      <TripAmountSummaryCard
        title={`Trip Financial Summary (${trips.length} ${trips.length === 1 ? 'Trip' : 'Trips'})`}
        freightAmount={tripFinancials.freight}
        commissionAmount={tripFinancials.commission}
        loadingExpenses={tripFinancials.loading}
        tdsAmount={tripFinancials.tds}
        advancePaid={tripFinancials.advance}
        balanceAmount={tripFinancials.balance}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card-surface rounded-2xl p-4">
          <p className="text-xs font-bold text-[#526581]">Total Freight (Dr)</p>
          <p className="text-xl font-extrabold font-mono text-[#002057] tabular-nums mt-1">
            {formatINR(totalDebit)}
          </p>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <p className="text-xs font-bold text-[#526581]">Total Paid / Credits (Cr)</p>
          <p className="text-xl font-extrabold font-mono text-[#0B8F08] tabular-nums mt-1">
            {formatINR(totalCredit)}
          </p>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <p className="text-xs font-bold text-[#526581]">Closing Balance</p>
          <p className="text-xl font-extrabold font-mono text-[#D91E18] tabular-nums mt-1">
            {formatINR(totalDebit - totalCredit)}
          </p>
        </div>
      </div>

      {/* Read-only Per-Trip Breakdown */}
      {trips.length > 0 && (
        <section className="card-surface rounded-[18px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EBF0F7]">
            <h2 className="text-[15px] font-extrabold text-[#002057]">
              Trip-wise Financial Breakdown (View Only)
            </h2>
            <p className="text-[11.5px] text-[#526581]">
              Balance = Freight − (Commission + Loading Expenses + TDS + Advance)
            </p>
          </div>
          <div className="md:hidden divide-y divide-[#EBF0F7]">
            {trips.map((t) => (
              <div key={t.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[14px] font-extrabold text-[#002057]">
                      {t.vehicleNumber}
                    </p>
                    <p className="text-[11.5px] font-mono text-[#64748B]">{t.lrNumber}</p>
                    <p className="text-[12px] text-[#526581] break-words">
                      {t.routeFrom} → {t.routeTo}
                    </p>
                  </div>
                  <PodStatusBadge status={getEffectivePodStatus(t)} />
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#F4F7FB] px-2 py-2 text-center">
                  <div className="min-w-0">
                    <p className="text-[9.5px] font-bold text-[#64748B]">Freight</p>
                    <p className="text-[11px] font-mono font-bold text-[#002057] tabular-nums break-all">{formatINR(t.freightAmount)}</p>
                  </div>
                  <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                    <p className="text-[9.5px] font-bold text-[#64748B]">Comm.</p>
                    <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">{formatINR(t.commissionAmount)}</p>
                  </div>
                  <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                    <p className="text-[9.5px] font-bold text-[#64748B]">Loading</p>
                    <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">{formatINR(t.loadingExpenses)}</p>
                  </div>
                  <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                    <p className="text-[9.5px] font-bold text-[#64748B]">TDS</p>
                    <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">{formatINR(t.tdsAmount)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-center">
                  <div className="rounded-lg border border-[#DCE5F1] bg-white py-1.5 px-2">
                    <p className="text-[10px] font-bold text-[#64748B]">Advance</p>
                    <p className="text-[12.5px] font-mono font-extrabold text-[#0B8F08] tabular-nums">{formatINR(t.advancePaid)}</p>
                  </div>
                  <div className={`rounded-lg border py-1.5 px-2 ${t.balanceAmount < 0 ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#BBF7D0] bg-[#E8FBE8]'}`}>
                    <p className={`text-[10px] font-bold ${t.balanceAmount < 0 ? 'text-[#B91C1C]' : 'text-[#0B8F08]'}`}>Balance</p>
                    <p className={`text-[12.5px] font-mono font-extrabold tabular-nums ${t.balanceAmount < 0 ? 'text-[#D91E18]' : 'text-[#0B8F08]'}`}>{formatINR(t.balanceAmount)}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#526581]">
                  <span>Trip: {formatDateShort(t.createdAt)}</span>
                  <span>Unloaded: {t.unloadedAt ? formatDateShort(t.unloadedAt) : '—'}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[920px] border-separate border-spacing-0 text-left text-[12.5px]">
              <thead>
                <tr className="bg-[#EEF4FC] text-[11.5px] font-extrabold text-[#002057]">
                  <th className="py-2.5 px-4 border-b border-[#D5DFEE]">Vehicle / Ref</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE] text-right">Freight</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE] text-right">Commission</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE] text-right">Loading Exp.</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE] text-right">TDS</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE] text-right">Advance</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE] text-right">Balance</th>
                  <th className="py-2.5 px-3 border-b border-[#D5DFEE]">Trip Date</th>
                  <th className="py-2.5 px-4 border-b border-[#D5DFEE]">Unloading Date</th>
                </tr>
              </thead>
              <tbody>
                {trips.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F5F8FD]">
                    <td className="py-2.5 px-4 border-b border-[#EBF0F7]">
                      <p className="font-mono font-bold text-[#002057]">{t.vehicleNumber}</p>
                      <p className="text-[11px] font-mono text-[#64748B]">{t.lrNumber}</p>
                    </td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">{formatINR(t.freightAmount)}</td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">{formatINR(t.commissionAmount)}</td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">{formatINR(t.loadingExpenses)}</td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">{formatINR(t.tdsAmount)}</td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#0B8F08] tabular-nums">{formatINR(t.advancePaid)}</td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono font-extrabold text-[#0B8F08] bg-[#F2FCF2] tabular-nums">{formatINR(t.balanceAmount)}</td>
                    <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">{formatDateShort(t.createdAt)}</td>
                    <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">{t.unloadedAt ? formatDateShort(t.unloadedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card-surface rounded-[18px] overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-10 text-center text-xs text-[#526581]">
            No ledger entries posted yet.
          </p>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {rows.map(({ entry, runningBalance }) => {
                const t = entry.tripId ? tripMap.get(entry.tripId) : undefined;
                return (
                  <div key={entry.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[13.5px] font-extrabold text-[#002057] break-all">
                          {entry.reference}
                        </p>
                        <p className="text-[11.5px] text-[#526581]">
                          {formatDateShort(entry.createdAt)}
                        </p>
                      </div>
                      {t && <PodStatusBadge status={getEffectivePodStatus(t)} />}
                    </div>
                    <p className="text-[12.5px] text-[#334663] break-words">
                      {entry.particulars || '—'}
                    </p>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F4F7FB] px-2.5 py-2 text-center">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#64748B]">Debit</p>
                        <p className="text-[12px] font-mono font-bold text-[#002057] tabular-nums truncate">
                          {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#64748B]">Credit</p>
                        <p className="text-[12px] font-mono font-bold text-[#0B8F08] tabular-nums truncate">
                          {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#64748B]">Balance</p>
                        <p className="text-[12px] font-mono font-extrabold text-[#D91E18] tabular-nums truncate">
                          {formatINR(runningBalance)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Date</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Ref / UTR</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Particulars</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">POD</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Debit</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Credit</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ entry, runningBalance }) => {
                    const t = entry.tripId ? tripMap.get(entry.tripId) : undefined;
                    return (
                      <tr key={entry.id} className="hover:bg-[#F5F8FD]">
                        <td className="py-3 px-4 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">
                          {formatDateShort(entry.createdAt)}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono text-xs font-bold text-[#002057]">
                          {entry.reference}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-xs text-[#334663]">
                          {entry.particulars || '—'}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7]">
                          {t ? (
                            <PodStatusBadge status={getEffectivePodStatus(t)} />
                          ) : (
                            <span className="text-xs text-[#7A8DA8]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">
                          {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                        </td>
                        <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#0B8F08] tabular-nums">
                          {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                        </td>
                        <td className="py-3 px-4 border-b border-[#EBF0F7] text-right font-mono font-extrabold text-[#D91E18] tabular-nums">
                          {formatINR(runningBalance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
