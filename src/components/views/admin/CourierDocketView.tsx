import React, { useMemo, useState } from 'react';
import {
  Package,
  Plus,
  Search,
  X,
  Loader2,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { CourierStatus, FirestoreCourier, FirestoreTrip } from '../../../types';
import {
  createCourierEntry,
  formatDateShort,
  updateCourierStatusByAdmin,
  type UserProfile,
} from '../../../firebase/firestore';
import {
  isValidHttpsDocumentUrl,
  validateDocumentFile,
} from '../../../services/storage/podStorage';
import { PageHeader } from '../../common/PageHeader';
import { CourierStatusBadge } from '../../common/StatusBadge';

interface CourierDocketViewProps {
  couriers: FirestoreCourier[];
  trips: FirestoreTrip[];
  owners: UserProfile[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const CourierDocketView: React.FC<CourierDocketViewProps> = ({
  couriers,
  trips,
  owners,
  onRefresh,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Add Courier form
  const [ownerUid, setOwnerUid] = useState('');
  const [selectedTripIds, setSelectedTripIds] = useState<string[]>([]);
  const [courierName, setCourierName] = useState('');
  const [docketNumber, setDocketNumber] = useState('');
  const [destinationBranch, setDestinationBranch] = useState('');
  const [slipUrl, setSlipUrl] = useState('');
  const [localSlipName, setLocalSlipName] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const ownerMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    owners.forEach((o) => map.set(o.uid, o));
    return map;
  }, [owners]);

  const activeOwners = useMemo(
    () => owners.filter((o) => o.role === 'owner' && o.status === 'active'),
    [owners]
  );

  const ownerPendingTrips = useMemo(() => {
    if (!ownerUid) return [];
    return trips.filter(
      (t) =>
        t.ownerUid === ownerUid &&
        !t.adminConfirmedPhysicalPod &&
        t.podStatus !== 'Received'
    );
  }, [trips, ownerUid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return couriers;
    return couriers.filter((c) => {
      const owner = ownerMap.get(c.ownerUid);
      const ownerName = (owner?.companyName || owner?.name || owner?.email || '').toLowerCase();
      return (
        c.docketNumber.toLowerCase().includes(q) ||
        c.courierName.toLowerCase().includes(q) ||
        c.lrNumbers.some((lr) => lr.toLowerCase().includes(q)) ||
        ownerName.includes(q)
      );
    });
  }, [couriers, search, ownerMap]);

  const toggleTrip = (id: string) => {
    setSelectedTripIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setLocalSlipName(null);
      return;
    }
    const validation = validateDocumentFile(file, 'courier_slip');
    if (validation.ok === false) {
      setFormError(validation.error);
      setLocalSlipName(null);
      return;
    }
    setLocalSlipName(file.name);
  };

  const handleCreateCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!ownerUid) {
      setFormError('Select an approved Transport Owner.');
      return;
    }
    if (selectedTripIds.length === 0) {
      setFormError('Select one or more pending POD trips to include in this docket.');
      return;
    }
    if (!courierName.trim() || !docketNumber.trim()) {
      setFormError('Courier Company and Docket Number are required.');
      return;
    }
    if (slipUrl.trim() && !isValidHttpsDocumentUrl(slipUrl)) {
      setFormError('Courier slip URL must be a valid HTTPS link (e.g. https://...).');
      return;
    }

    const lrNumbers = ownerPendingTrips
      .filter((t) => selectedTripIds.includes(t.id))
      .map((t) => t.lrNumber);

    setSaving(true);
    try {
      await createCourierEntry({
        ownerUid,
        tripIds: selectedTripIds,
        lrNumbers,
        courierName,
        docketNumber,
        destinationBranch: destinationBranch.trim() || undefined,
        slipUrl: slipUrl.trim() || undefined,
        isAdminAction: true,
      });
      await onRefresh();
      setShowAdd(false);
      setOwnerUid('');
      setSelectedTripIds([]);
      setCourierName('');
      setDocketNumber('');
      setDestinationBranch('');
      setSlipUrl('');
      setLocalSlipName(null);
      onToast(
        'Courier docket saved. Reminders continue until physical POD is confirmed Received.',
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save courier entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (courierId: string, status: CourierStatus) => {
    setUpdatingId(courierId);
    try {
      await updateCourierStatusByAdmin(courierId, status);
      await onRefresh();
      onToast(`Courier status updated to ${status}.`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update status.', 'warning');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Courier / Docket"
        subtitle="Track courier dispatches for original PODs. One docket can carry multiple trips."
        icon={Package}
        actions={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] px-4 py-2.5 min-h-[42px] text-[13px] font-extrabold text-white shadow-[0_6px_14px_rgba(255,122,0,0.3)]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Add Courier
          </button>
        }
      />

      <div className="rounded-2xl border border-[#FFD6AD] bg-[#FFF7ED] px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-[#9A3412]">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#FF7A00]" />
        <p>
          <strong>Reminder Rule:</strong> Recording a courier docket or marking it Delivered does{' '}
          <strong>not</strong> stop POD reminders. Reminders stop only when Admin confirms physical
          receipt inside <strong>POD Management</strong> or <strong>Trip Details</strong>.
        </p>
      </div>

      {/* Search */}
      <section className="card-surface rounded-[18px] p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search docket number, courier, owner, or trip ref…"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white pl-9 pr-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] focus:border-[#0B65E8] focus:outline-none"
          />
        </div>
      </section>

      {/* Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-extrabold text-[#002057]">No courier dockets yet</p>
            <p className="text-xs text-[#526581] mt-1">
              Click Add Courier or wait for Transport Owners to submit docket details.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {filtered.map((c) => {
                const owner = ownerMap.get(c.ownerUid);
                return (
                  <div key={c.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-extrabold text-[#002057] break-words">
                          {owner?.companyName || owner?.name || owner?.email || '—'}
                        </p>
                        <p className="text-[12px] font-semibold text-[#526581] mt-0.5">
                          {c.courierName} · {formatDateShort(c.createdAt)}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <CourierStatusBadge status={c.status} />
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#F4F7FB] px-3 py-2 space-y-1 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#64748B]">Docket No.</span>
                        <span className="font-mono font-extrabold text-[#0B1F3A] break-all text-right">
                          {c.docketNumber}
                        </span>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[#64748B] shrink-0">Trips / LRs</span>
                        <span className="font-mono text-[#334663] break-words text-right">
                          {c.lrNumbers.join(', ')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      {c.slipUrl && (
                        <a
                          href={c.slipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EEF4FC] px-3 py-2 min-h-[40px] text-xs font-extrabold text-[#0B65E8]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          View Courier Slip
                        </a>
                      )}
                      <select
                        aria-label={`Update status for ${c.docketNumber}`}
                        disabled={updatingId === c.id}
                        value={c.status}
                        onChange={(e) =>
                          void handleStatusChange(c.id, e.target.value as CourierStatus)
                        }
                        className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 min-h-[42px] text-[16px] sm:text-[13px] font-bold text-[#002057]"
                      >
                        <option value="Dispatched">Dispatched</option>
                        <option value="In Transit">In Transit</option>
                        <option value="Delivered">Delivered</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Owner</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Courier</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Docket No.</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Trips / Refs</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Date</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Slip</th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Status</th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {filtered.map((c) => {
                  const owner = ownerMap.get(c.ownerUid);
                  return (
                    <tr key={c.id} className="hover:bg-[#F5F8FD]">
                      <td className="py-3 px-4 border-b border-[#EBF0F7] font-bold text-[#002057]">
                        {owner?.companyName || owner?.name || owner?.email || '—'}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#334663] font-semibold">
                        {c.courierName}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono font-bold text-[#0B1F3A]">
                        {c.docketNumber}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-xs font-mono text-[#526581]">
                        {c.lrNumbers.join(', ')}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#526581] text-xs">
                        {formatDateShort(c.createdAt)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        {c.slipUrl ? (
                          <a
                            href={c.slipUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0B65E8] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            View
                          </a>
                        ) : (
                          <span className="text-xs text-[#7A8DA8]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 border-b border-[#EBF0F7] text-right">
                        <div className="inline-flex items-center gap-2">
                          <CourierStatusBadge status={c.status} />
                          <select
                            aria-label={`Update status for ${c.docketNumber}`}
                            disabled={updatingId === c.id}
                            value={c.status}
                            onChange={(e) =>
                              void handleStatusChange(c.id, e.target.value as CourierStatus)
                            }
                            className="rounded-lg border border-[#CBD7E6] bg-white px-2 py-1 text-[11.5px] font-bold text-[#002057]"
                          >
                            <option value="Dispatched">Dispatched</option>
                            <option value="In Transit">In Transit</option>
                            <option value="Delivered">Delivered</option>
                          </select>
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

      {/* Add Courier Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] w-full max-w-lg max-h-[90dvh] overflow-y-auto pb-safe">
            <div className="sticky top-0 bg-white z-10 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#EBF0F7]">
              <h2 className="text-[17px] font-extrabold text-[#002057]">Add Courier Docket</h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-2 rounded-xl hover:bg-[#EEF3FA] text-[#526581]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCourier} className="p-5 space-y-3.5">
              {formError && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Transport Owner *
                </label>
                <select
                  required
                  value={ownerUid}
                  onChange={(e) => {
                    setOwnerUid(e.target.value);
                    setSelectedTripIds([]);
                  }}
                  className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                >
                  <option value="">Select approved owner</option>
                  {activeOwners.map((o) => (
                    <option key={o.uid} value={o.uid}>
                      {o.companyName || o.name || o.email}
                    </option>
                  ))}
                </select>
              </div>

              {ownerUid && (
                <div>
                  <label className="block text-xs font-bold text-[#002057] mb-1">
                    Select Pending POD Trips (multi-select) *
                  </label>
                  {ownerPendingTrips.length === 0 ? (
                    <p className="text-xs text-[#526581] bg-[#F8FAFD] border border-dashed border-[#D3DFEE] rounded-xl p-3">
                      This owner has no pending POD trips.
                    </p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto border border-[#CBD7E6] rounded-xl divide-y divide-[#EBF0F7]">
                      {ownerPendingTrips.map((t) => (
                        <label
                          key={t.id}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-[#F5F8FD] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedTripIds.includes(t.id)}
                            onChange={() => toggleTrip(t.id)}
                            className="rounded border-[#CBD7E6]"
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
              )}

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
                    className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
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
                    className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Destination Branch (optional)
                </label>
                <input
                  type="text"
                  value={destinationBranch}
                  onChange={(e) => setDestinationBranch(e.target.value)}
                  placeholder="Head Office / Dimpy Road Carrier"
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Courier Slip HTTPS Link (optional)
                </label>
                <input
                  type="url"
                  value={slipUrl}
                  onChange={(e) => setSlipUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Or Select Courier Slip File (R2 upload pending)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleLocalFileChange}
                  className="block w-full text-xs text-[#526581] file:mr-3 file:rounded-lg file:border-0 file:bg-[#EEF4FC] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#002057]"
                />
                {localSlipName && (
                  <p className="text-[11px] text-[#E66A00] mt-1">
                    Validated locally: {localSlipName}. Binary upload activates once Cloudflare R2
                    is configured.
                  </p>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] text-xs font-extrabold text-white disabled:opacity-70"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Save Courier Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
