import React, { useMemo, useState } from 'react';
import { AlertTriangle, Eye, ChevronDown, ChevronUp } from 'lucide-react';
import type {
  FirestoreCourier,
  FirestorePod,
  FirestoreTrip,
} from '../../../types';
import {
  formatDateShort,
  getTripPendingDays,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { CourierStatusBadge } from '../../common/StatusBadge';

interface PodPendingReportViewProps {
  trips: FirestoreTrip[];
  pods: FirestorePod[];
  couriers: FirestoreCourier[];
  owners: UserProfile[];
  initialFilter?: string;
  initialOwnerUid?: string;
  onViewTrip: (trip: FirestoreTrip) => void;
}

type AgingBucket = 'All Pending' | '10+ Days' | '5–9 Days' | '1–4 Days';

export const PodPendingReportView: React.FC<PodPendingReportViewProps> = ({
  trips,
  pods,
  couriers,
  owners,
  initialFilter,
  initialOwnerUid,
  onViewTrip,
}) => {
  const [bucket, setBucket] = useState<AgingBucket>(
    initialFilter === '10+ Days' ||
      initialFilter === '5–9 Days' ||
      initialFilter === '1–4 Days'
      ? initialFilter
      : 'All Pending'
  );
  const [expandedOwnerUid, setExpandedOwnerUid] = useState<string | null>(
    initialOwnerUid ?? null
  );

  const ownerMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    owners.forEach((o) => map.set(o.uid, o));
    return map;
  }, [owners]);

  const podByTrip = useMemo(() => {
    const map = new Map<string, FirestorePod>();
    pods.forEach((p) => map.set(p.tripId, p));
    return map;
  }, [pods]);

  const courierByTripOrLr = useMemo(() => {
    const map = new Map<string, FirestoreCourier>();
    couriers.forEach((c) => {
      if (c.tripId) map.set(c.tripId, c);
      c.lrNumbers.forEach((lr) => map.set(lr, c));
    });
    return map;
  }, [couriers]);

  const pendingTrips = useMemo(
    () => trips.filter((t) => !t.adminConfirmedPhysicalPod && t.podStatus !== 'Received'),
    [trips]
  );

  const counts = useMemo(() => {
    let overdue = 0;
    let mid = 0;
    let fresh = 0;
    pendingTrips.forEach((t) => {
      const d = getTripPendingDays(t);
      if (d >= 10) overdue += 1;
      else if (d >= 5) mid += 1;
      else if (d >= 1) fresh += 1;
    });
    return { all: pendingTrips.length, overdue, mid, fresh };
  }, [pendingTrips]);

  const filteredTrips = useMemo(() => {
    return pendingTrips
      .filter((t) => {
        const d = getTripPendingDays(t);
        if (bucket === '10+ Days') return d >= 10;
        if (bucket === '5–9 Days') return d >= 5 && d <= 9;
        if (bucket === '1–4 Days') return d >= 1 && d <= 4;
        return true;
      })
      .sort((a, b) => getTripPendingDays(b) - getTripPendingDays(a));
  }, [pendingTrips, bucket]);

  const groupedByOwner = useMemo(() => {
    const map = new Map<string, FirestoreTrip[]>();
    filteredTrips.forEach((t) => {
      const arr = map.get(t.ownerUid) ?? [];
      arr.push(t);
      map.set(t.ownerUid, arr);
    });
    return Array.from(map.entries())
      .map(([ownerUid, ownerTrips]) => {
        const owner = ownerMap.get(ownerUid);
        const overdue10 = ownerTrips.filter((t) => getTripPendingDays(t) >= 10).length;
        return {
          ownerUid,
          ownerName: owner?.companyName || owner?.name || owner?.email || ownerUid,
          ownerCode: owner?.ownerCode || '',
          trips: ownerTrips,
          overdue10,
        };
      })
      .sort((a, b) => b.overdue10 - a.overdue10 || b.trips.length - a.trips.length);
  }, [filteredTrips, ownerMap]);

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="POD Pending Report"
        subtitle="Owner-wise pending POD aging, unloading dates, digital upload status, and courier status."
        icon={AlertTriangle}
      />

      {/* Aging Filter Pills */}
      <section className="card-surface rounded-[18px] p-4 flex flex-wrap gap-2">
        {(
          [
            { key: 'All Pending', label: `All Pending (${counts.all})`, active: 'bg-[#002057] text-white' },
            { key: '10+ Days', label: `10+ Days (${counts.overdue})`, active: 'bg-[#D91E18] text-white' },
            { key: '5–9 Days', label: `5–9 Days (${counts.mid})`, active: 'bg-[#FF7A00] text-white' },
            { key: '1–4 Days', label: `1–4 Days (${counts.fresh})`, active: 'bg-[#0B65E8] text-white' },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setBucket(item.key)}
            className={`px-3.5 py-2 rounded-xl text-[12.5px] font-bold transition-colors whitespace-nowrap tabular-nums ${
              bucket === item.key
                ? item.active
                : 'bg-[#EEF3FA] text-[#334663] hover:bg-[#DCE7F7]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </section>

      {/* Owner-wise Accordion Summary */}
      {groupedByOwner.length === 0 ? (
        <section className="card-surface rounded-[18px] px-6 py-14 text-center">
          <p className="text-[15px] font-extrabold text-[#002057]">
            No pending POD trips in this aging range
          </p>
          <p className="text-xs text-[#526581] mt-1">
            All unloaded trips in this bucket have confirmed original PODs.
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {groupedByOwner.map((group) => {
            const expanded = expandedOwnerUid === group.ownerUid || groupedByOwner.length === 1;
            return (
              <section
                key={group.ownerUid}
                className="card-surface rounded-[18px] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedOwnerUid((prev) =>
                      prev === group.ownerUid ? null : group.ownerUid
                    )
                  }
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 bg-[#F8FAFD] hover:bg-[#EEF4FC] transition-colors text-left"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-extrabold text-[#002057] truncate">
                      {group.ownerName}
                    </p>
                    <p className="text-xs text-[#526581] truncate">
                      {group.ownerCode ? `${group.ownerCode} · ` : ''}
                      Vehicles: {group.trips.map((t) => t.vehicleNumber).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right tabular-nums">
                      <p className="text-xs font-bold text-[#002057]">
                        {group.trips.length} Pending
                      </p>
                      {group.overdue10 > 0 && (
                        <p className="text-[11px] font-extrabold text-[#D91E18]">
                          {group.overdue10} Overdue 10+
                        </p>
                      )}
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-[#526581]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#526581]" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-[#E2E8F2]">
                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-[#EBF0F7]">
                      {group.trips.map((t) => {
                        const days = getTripPendingDays(t);
                        const pod = podByTrip.get(t.id);
                        const courier =
                          courierByTripOrLr.get(t.id) ?? courierByTripOrLr.get(t.lrNumber);
                        return (
                          <div key={t.id} className="p-3.5 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-mono text-[14.5px] font-extrabold text-[#002057] truncate">
                                  {t.vehicleNumber}
                                </p>
                                <p className="text-[12px] text-[#334663] break-words">
                                  {t.routeFrom} → {t.routeTo}
                                </p>
                              </div>
                              <div className="shrink-0">
                                {days >= 10 ? (
                                  <span className="inline-flex items-center justify-center rounded-full bg-[#FDEAEA] px-2.5 py-0.5 text-xs font-extrabold text-[#D91E18] tabular-nums">
                                    {days}+ days
                                  </span>
                                ) : days > 0 ? (
                                  <span className="inline-flex items-center justify-center rounded-full bg-[#FFF2E2] px-2.5 py-0.5 text-xs font-extrabold text-[#E66A00] tabular-nums">
                                    {days} days
                                  </span>
                                ) : (
                                  <span className="text-xs text-[#7A8DA8]">—</span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[#526581]">
                              <span>
                                Unloaded:{' '}
                                <strong className="text-[#0B1F3A]">
                                  {t.unloadedAt ? formatDateShort(t.unloadedAt) : 'Not unloaded'}
                                </strong>
                              </span>
                              <span>
                                {pod?.frontUrl && pod?.backUrl ? (
                                  <span className="font-bold text-[#0B8F08]">
                                    Front & Back Submitted
                                  </span>
                                ) : (
                                  <span>Awaiting upload</span>
                                )}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <div>
                                {courier ? (
                                  <CourierStatusBadge status={courier.status} />
                                ) : (
                                  <span className="text-[11.5px] text-[#7A8DA8]">
                                    Courier not dispatched
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => onViewTrip(t)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF4FC] hover:bg-[#DCE7F7] px-3.5 py-2 min-h-[38px] text-xs font-extrabold text-[#002057]"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                                Open
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left">
                        <thead>
                          <tr className="bg-white text-[11.5px] font-extrabold text-[#526581]">
                            <th className="py-2.5 px-4 border-b border-[#EBF0F7]">Vehicle No.</th>
                            <th className="py-2.5 px-3 border-b border-[#EBF0F7]">From – To</th>
                            <th className="py-2.5 px-3 border-b border-[#EBF0F7]">Unloading Date</th>
                            <th className="py-2.5 px-3 border-b border-[#EBF0F7] text-center">
                              Pending Days
                            </th>
                            <th className="py-2.5 px-3 border-b border-[#EBF0F7]">POD Upload</th>
                            <th className="py-2.5 px-3 border-b border-[#EBF0F7]">Courier Status</th>
                            <th className="py-2.5 px-4 border-b border-[#EBF0F7] text-right">
                              Action
                            </th>
                          </tr>
                        </thead>
                        <tbody className="text-[13px]">
                          {group.trips.map((t) => {
                            const days = getTripPendingDays(t);
                            const pod = podByTrip.get(t.id);
                            const courier =
                              courierByTripOrLr.get(t.id) ?? courierByTripOrLr.get(t.lrNumber);
                            return (
                              <tr key={t.id} className="hover:bg-[#F5F8FD]">
                                <td className="py-2.5 px-4 border-b border-[#EBF0F7] font-mono font-extrabold text-[#002057]">
                                  {t.vehicleNumber}
                                </td>
                                <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-[#334663]">
                                  {t.routeFrom} → {t.routeTo}
                                </td>
                                <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-[#526581]">
                                  {t.unloadedAt ? formatDateShort(t.unloadedAt) : 'Not unloaded'}
                                </td>
                                <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-center tabular-nums">
                                  {days >= 10 ? (
                                    <span className="inline-flex items-center justify-center rounded-full bg-[#FDEAEA] px-2.5 py-0.5 text-xs font-extrabold text-[#D91E18]">
                                      {days}+
                                    </span>
                                  ) : days > 0 ? (
                                    <span className="inline-flex items-center justify-center rounded-full bg-[#FFF2E2] px-2.5 py-0.5 text-xs font-extrabold text-[#E66A00]">
                                      {days}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-[#7A8DA8]">—</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 border-b border-[#EBF0F7]">
                                  {pod?.frontUrl && pod?.backUrl ? (
                                    <span className="text-xs font-bold text-[#0B8F08]">
                                      Front & Back Submitted
                                    </span>
                                  ) : (
                                    <span className="text-xs font-medium text-[#7A8DA8]">
                                      Awaiting upload
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 border-b border-[#EBF0F7]">
                                  {courier ? (
                                    <CourierStatusBadge status={courier.status} />
                                  ) : (
                                    <span className="text-xs text-[#7A8DA8]">Not dispatched</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-right">
                                  <button
                                    type="button"
                                    onClick={() => onViewTrip(t)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] hover:bg-[#DCE7F7] px-2.5 py-1.5 text-xs font-bold text-[#002057]"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                                    Open
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
