import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  Search,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  AlertCircle,
  HardDrive,
} from 'lucide-react';
import type { FirestorePod, FirestoreTrip } from '../../../types';
import {
  confirmPodRecordByAdmin,
  confirmTripOriginalPod,
  formatDateShort,
  getEffectivePodStatus,
  getTripPendingDays,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { PodStatusBadge } from '../../common/StatusBadge';

interface PodManagementViewProps {
  trips: FirestoreTrip[];
  pods: FirestorePod[];
  owners: UserProfile[];
  initialFilter?: string;
  onViewTrip: (trip: FirestoreTrip) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

type PodTab = 'All' | 'Pending' | 'Overdue 10+' | 'Received';

export const PodManagementView: React.FC<PodManagementViewProps> = ({
  trips,
  pods,
  owners,
  initialFilter,
  onViewTrip,
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<PodTab>(
    initialFilter === 'Pending' ||
      initialFilter === 'Overdue 10+' ||
      initialFilter === 'Received'
      ? initialFilter
      : 'All'
  );
  const [search, setSearch] = useState('');
  const [confirmingTripId, setConfirmingTripId] = useState<string | null>(null);
  const [confirmModalTrip, setConfirmModalTrip] = useState<FirestoreTrip | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ownerMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    owners.forEach((o) => map.set(o.uid, o));
    return map;
  }, [owners]);

  const podByTripMap = useMemo(() => {
    const map = new Map<string, FirestorePod>();
    pods.forEach((p) => {
      const existing = map.get(p.tripId);
      if (!existing || p.status === 'Confirmed' || (p.frontUrl && p.backUrl)) {
        map.set(p.tripId, p);
      }
    });
    return map;
  }, [pods]);

  const counts = useMemo(() => {
    let pending = 0;
    let overdue = 0;
    let received = 0;
    for (const t of trips) {
      const eff = getEffectivePodStatus(t);
      if (eff === 'Received') received += 1;
      else pending += 1;
      if (eff === 'Overdue 10+') overdue += 1;
    }
    return { all: trips.length, pending, overdue, received };
  }, [trips]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      const eff = getEffectivePodStatus(t);
      if (tab === 'Received' && eff !== 'Received') return false;
      if (tab === 'Pending' && eff === 'Received') return false;
      if (tab === 'Overdue 10+' && eff !== 'Overdue 10+') return false;
      if (q) {
        const owner = ownerMap.get(t.ownerUid);
        const ownerName = (owner?.companyName || owner?.name || owner?.email || '').toLowerCase();
        return (
          t.vehicleNumber.toLowerCase().includes(q) ||
          t.lrNumber.toLowerCase().includes(q) ||
          t.routeFrom.toLowerCase().includes(q) ||
          t.routeTo.toLowerCase().includes(q) ||
          ownerName.includes(q)
        );
      }
      return true;
    });
  }, [trips, tab, search, ownerMap]);

  const handleConfirmPod = async (trip: FirestoreTrip) => {
    setErrorMsg(null);
    setConfirmingTripId(trip.id);
    try {
      const pod = podByTripMap.get(trip.id);
      await confirmTripOriginalPod(trip.id);
      await confirmPodRecordByAdmin({
        existingPodId: pod?.id,
        ownerUid: trip.ownerUid,
        tripId: trip.id,
      });
      await onRefresh();
      setConfirmModalTrip(null);
      onToast(
        `Original POD confirmed Received for ${trip.vehicleNumber}. Final Balance is now unlocked.`,
        'success'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to confirm physical POD receipt.'
      );
    } finally {
      setConfirmingTripId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="POD Management"
        subtitle="Verify Front & Back POD uploads and confirm physical original POD receipt."
        icon={FileCheck2}
        actions={
          <img
            src="/assets/aistudio/POD_Document_Verification_Badge_159750f7.png"
            alt="POD Verification"
            className="w-11 h-11 object-contain hidden sm:block"
          />
        }
      />

      {/* Storage Note */}
      <div className="rounded-2xl border border-[#C7DCF9] bg-[#F1F6FE] px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-[#002057]">
        <HardDrive className="w-4 h-4 text-[#0B65E8] shrink-0 mt-0.5" />
        <p>
          <strong>Important:</strong> Uploading digital POD images or entering courier details
          does <strong>not</strong> stop reminders. Only Admin confirming physical original POD
          receipt sets status to <strong>Received</strong> and unlocks Final Balance payment.
          Cloudflare R2 binary storage is prepared as a pending adapter for a future phase.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-[13px] font-semibold text-[#B91C1C] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter Tabs + Search */}
      <section className="card-surface rounded-[18px] p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'All', label: `All Trips (${counts.all})`, active: 'bg-[#002057] text-white' },
              { key: 'Pending', label: `Pending (${counts.pending})`, active: 'bg-[#FF7A00] text-white' },
              { key: 'Overdue 10+', label: `10+ Days (${counts.overdue})`, active: 'bg-[#D91E18] text-white' },
              { key: 'Received', label: `Received (${counts.received})`, active: 'bg-[#0B8F08] text-white' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-[12px] sm:text-[12.5px] font-bold transition-colors whitespace-nowrap ${
                tab === item.key ? item.active : 'bg-[#EEF3FA] text-[#334663] hover:bg-[#DCE7F7]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Vehicle No., Ref, Route, or Owner…"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white pl-9 pr-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] focus:border-[#0B65E8] focus:outline-none"
          />
        </div>
      </section>

      {/* POD Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-extrabold text-[#002057]">No trips in this POD filter</p>
            <p className="text-xs text-[#526581] mt-1">
              Trips assigned to Transport Owners appear here for POD verification.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {filtered.map((trip) => {
                const owner = ownerMap.get(trip.ownerUid);
                const pod = podByTripMap.get(trip.id);
                const eff = getEffectivePodStatus(trip);
                const days = getTripPendingDays(trip);
                return (
                  <div key={trip.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[15px] font-extrabold text-[#002057] truncate">
                          {trip.vehicleNumber}
                        </p>
                        <p className="text-[11.5px] font-mono text-[#64748B] truncate">
                          {trip.lrNumber}
                        </p>
                      </div>
                      <PodStatusBadge status={eff} pendingDays={days} />
                    </div>

                    <div className="space-y-0.5 text-[12.5px]">
                      <p className="font-bold text-[#0B1F3A] break-words">
                        {owner?.companyName || owner?.name || owner?.email || '—'}
                      </p>
                      <p className="text-[#526581] break-words">
                        {trip.routeFrom} → {trip.routeTo}
                      </p>
                      <p className="text-[11.5px] text-[#64748B]">
                        Unloaded: {trip.unloadedAt ? formatDateShort(trip.unloadedAt) : 'Not yet'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {pod?.frontUrl || pod?.backUrl ? (
                        <>
                          {pod.frontUrl && (
                            <a
                              href={pod.frontUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] px-2.5 py-1.5 text-xs font-bold text-[#0B65E8]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Front POD
                            </a>
                          )}
                          {pod.backUrl && (
                            <a
                              href={pod.backUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] px-2.5 py-1.5 text-xs font-bold text-[#0B65E8]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Back POD
                            </a>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-[#7A8DA8]">Digital POD not uploaded yet</span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {!trip.adminConfirmedPhysicalPod && (
                        <button
                          type="button"
                          onClick={() => setConfirmModalTrip(trip)}
                          className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B8F08] hover:bg-[#087306] px-3 py-2.5 min-h-[42px] text-xs font-extrabold text-white"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          Confirm Received
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onViewTrip(trip)}
                        className="flex-1 min-w-[100px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EEF4FC] hover:bg-[#DCE7F7] px-3 py-2.5 min-h-[42px] text-xs font-extrabold text-[#002057]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                        Details
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Vehicle No.</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">From – To</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Unloaded</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Front / Back</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">POD Status</th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Action</th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {filtered.map((trip) => {
                  const owner = ownerMap.get(trip.ownerUid);
                  const pod = podByTripMap.get(trip.id);
                  const eff = getEffectivePodStatus(trip);
                  const days = getTripPendingDays(trip);

                  return (
                    <tr key={trip.id} className="hover:bg-[#F5F8FD] transition-colors">
                      <td className="py-3 px-4 border-b border-[#EBF0F7]">
                        <p className="font-mono font-extrabold text-[#002057]">
                          {trip.vehicleNumber}
                        </p>
                        <p className="text-[11px] font-mono text-[#64748B]">{trip.lrNumber}</p>
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-semibold text-[#0B1F3A]">
                        {owner?.companyName || owner?.name || owner?.email || '—'}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#334663]">
                        {trip.routeFrom} → {trip.routeTo}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#526581] text-[12.5px]">
                        {trip.unloadedAt ? formatDateShort(trip.unloadedAt) : 'Not yet'}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        {pod?.frontUrl || pod?.backUrl ? (
                          <div className="flex items-center gap-2">
                            {pod.frontUrl && (
                              <a
                                href={pod.frontUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] px-2 py-1 text-[11.5px] font-bold text-[#0B65E8] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Front
                              </a>
                            )}
                            {pod.backUrl && (
                              <a
                                href={pod.backUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] px-2 py-1 text-[11.5px] font-bold text-[#0B65E8] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Back
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-[#7A8DA8]">Not uploaded</span>
                        )}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        <PodStatusBadge status={eff} pendingDays={days} />
                      </td>
                      <td className="py-3 px-4 border-b border-[#EBF0F7]">
                        <div className="flex items-center justify-end gap-2">
                          {!trip.adminConfirmedPhysicalPod && (
                            <button
                              type="button"
                              onClick={() => setConfirmModalTrip(trip)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B8F08] hover:bg-[#087306] px-2.5 py-1.5 text-xs font-bold text-white whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirm Received
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewTrip(trip)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] hover:bg-[#DCE7F7] px-2.5 py-1.5 text-xs font-bold text-[#002057]"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                            Details
                          </button>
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

      {confirmModalTrip && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 pb-safe">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/POD_Document_Verification_Badge_159750f7.png"
                alt="POD verification"
                className="w-12 h-12 object-contain shrink-0"
              />
              <div className="min-w-0">
                <h3 className="text-[16px] font-extrabold text-[#002057]">
                  Confirm Original Physical POD
                </h3>
                <p className="text-xs font-mono text-[#526581] truncate">
                  {confirmModalTrip.vehicleNumber} · {confirmModalTrip.lrNumber}
                </p>
              </div>
            </div>
            <p className="text-[13px] text-[#334663]">
              Confirm only after physically receiving the original signed POD. This permanently
              sets <strong>podStatus = Received</strong>, stops all daily/urgent reminders, and
              unlocks <strong>Final Balance</strong> payment.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModalTrip(null)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmingTripId === confirmModalTrip.id}
                onClick={() => void handleConfirmPod(confirmModalTrip)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#0B8F08] hover:bg-[#087306] text-xs font-extrabold text-white disabled:opacity-70"
              >
                {confirmingTripId === confirmModalTrip.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Confirm Received
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
