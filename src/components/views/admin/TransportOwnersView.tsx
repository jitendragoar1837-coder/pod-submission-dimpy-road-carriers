import React, { useMemo, useState } from 'react';
import {
  Users,
  Search,
  CheckCircle2,
  Ban,
  Eye,
  X,
  Loader2,
  ShieldCheck,
  Mail,
  Phone,
  Truck,
  AlertCircle,
} from 'lucide-react';
import type { FirestoreTrip, OwnerAggregatedStats } from '../../../types';
import {
  formatDateShort,
  formatINR,
  getEffectivePodStatus,
  updateOwnerAccountStatus,
  type FirestoreUserStatus,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { AccountStatusBadge, PodStatusBadge } from '../../common/StatusBadge';

interface TransportOwnersViewProps {
  profiles: UserProfile[];
  ownerStats: OwnerAggregatedStats[];
  trips: FirestoreTrip[];
  initialTab?: string;
  onRefresh: () => Promise<void>;
  onViewTrip: (trip: FirestoreTrip) => void;
  onOpenLedger: (ownerUid: string) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

type OwnerTab = 'pending' | 'active' | 'suspended' | 'all';

export const TransportOwnersView: React.FC<TransportOwnersViewProps> = ({
  profiles,
  ownerStats,
  trips,
  initialTab,
  onRefresh,
  onViewTrip,
  onOpenLedger,
  onToast,
}) => {
  const [tab, setTab] = useState<OwnerTab>(
    initialTab === 'pending' || initialTab === 'active' || initialTab === 'suspended'
      ? initialTab
      : 'all'
  );
  const [search, setSearch] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Approve dialog with optional Owner ID code
  const [approveTarget, setApproveTarget] = useState<UserProfile | null>(null);
  const [ownerCodeInput, setOwnerCodeInput] = useState('');

  // Selected owner detail modal
  const [selectedOwner, setSelectedOwner] = useState<UserProfile | null>(null);

  const ownerProfiles = useMemo(
    () => profiles.filter((p) => p.role === 'owner'),
    [profiles]
  );

  const statsMap = useMemo(() => {
    const map = new Map<string, OwnerAggregatedStats>();
    ownerStats.forEach((s) => map.set(s.ownerUid, s));
    return map;
  }, [ownerStats]);

  const counts = useMemo(
    () => ({
      all: ownerProfiles.length,
      pending: ownerProfiles.filter((o) => o.status === 'pending').length,
      active: ownerProfiles.filter((o) => o.status === 'active').length,
      suspended: ownerProfiles.filter((o) => o.status === 'suspended').length,
    }),
    [ownerProfiles]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ownerProfiles
      .filter((o) => (tab === 'all' ? true : o.status === tab))
      .filter((o) => {
        if (!q) return true;
        return (
          o.name.toLowerCase().includes(q) ||
          (o.companyName ?? '').toLowerCase().includes(q) ||
          o.email.toLowerCase().includes(q) ||
          (o.phone ?? '').toLowerCase().includes(q) ||
          (o.ownerCode ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (b.status === 'pending' && a.status !== 'pending') return 1;
        return (a.companyName || a.name || a.email).localeCompare(
          b.companyName || b.name || b.email
        );
      });
  }, [ownerProfiles, tab, search]);

  const selectedOwnerTrips = useMemo(() => {
    if (!selectedOwner) return [];
    return trips.filter((t) => t.ownerUid === selectedOwner.uid);
  }, [selectedOwner, trips]);

  const handleStatusChange = async (
    owner: UserProfile,
    nextStatus: FirestoreUserStatus,
    code?: string
  ) => {
    setErrorMsg(null);
    setBusyUid(owner.uid);
    try {
      await updateOwnerAccountStatus(owner.uid, nextStatus, code);
      await onRefresh();
      setApproveTarget(null);
      setOwnerCodeInput('');
      if (selectedOwner?.uid === owner.uid) {
        setSelectedOwner({ ...owner, status: nextStatus, ownerCode: code || owner.ownerCode });
      }
      onToast(
        nextStatus === 'active'
          ? `${owner.companyName || owner.name} approved and activated.`
          : `${owner.companyName || owner.name} marked as ${nextStatus}.`,
        nextStatus === 'active' ? 'success' : 'warning'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update owner status.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Transport Owners"
        subtitle="Review registration requests, approve active owners, and inspect owner-wise trip history."
        icon={Users}
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-[13px] font-semibold text-[#B91C1C] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tabs + Search */}
      <section className="card-surface rounded-[18px] p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {(
            [
              { key: 'pending', label: `Requests (${counts.pending})`, full: `Registration Requests (${counts.pending})` },
              { key: 'active', label: `Approved (${counts.active})`, full: `Approved Owners (${counts.active})` },
              { key: 'suspended', label: `Suspended (${counts.suspended})`, full: `Suspended (${counts.suspended})` },
              { key: 'all', label: `All (${counts.all})`, full: `All (${counts.all})` },
            ] as Array<{ key: OwnerTab; label: string; full: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-[12px] sm:text-[12.5px] font-bold transition-colors whitespace-nowrap ${
                tab === item.key
                  ? item.key === 'pending'
                    ? 'bg-[#FF7A00] text-white shadow-sm'
                    : 'bg-[#002057] text-white shadow-sm'
                  : 'bg-[#EEF3FA] text-[#334663] hover:bg-[#DCE7F7]'
              }`}
            >
              <span className="sm:hidden">{item.label}</span>
              <span className="hidden sm:inline">{item.full}</span>
            </button>
          ))}
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search owner name, company, email, phone, or ID…"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white pl-9 pr-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] text-[#0B1F3A] placeholder:text-[#7A8DA8] focus:border-[#0B65E8] focus:outline-none"
          />
        </div>
      </section>

      {/* Owners Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#EEF4FC] text-[#0B65E8] flex items-center justify-center mx-auto mb-3">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-[15px] font-extrabold text-[#002057]">No owners in this list</p>
            <p className="text-xs text-[#526581] mt-1 max-w-sm mx-auto">
              New Transport Owners who register on the login screen appear under Registration
              Requests for your approval.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {filtered.map((owner) => {
                const st = statsMap.get(owner.uid);
                const busy = busyUid === owner.uid;
                return (
                  <div key={owner.uid} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-extrabold text-[#002057] break-words">
                          {owner.companyName || owner.name || 'Unnamed Owner'}
                        </p>
                        <p className="text-[12px] text-[#526581] break-words">
                          {owner.name}
                          {owner.ownerCode ? (
                            <span className="ml-1.5 font-mono text-[#0B65E8]">
                              {owner.ownerCode}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <AccountStatusBadge status={owner.status} />
                      </div>
                    </div>

                    <div className="space-y-1 text-[12px] text-[#334663]">
                      <p className="flex items-start gap-1.5 break-all">
                        <Mail className="w-3.5 h-3.5 text-[#7A8DA8] shrink-0 mt-0.5" />
                        <span>{owner.email}</span>
                      </p>
                      {owner.phone && (
                        <p className="flex items-center gap-1.5 text-[#526581]">
                          <Phone className="w-3.5 h-3.5 text-[#7A8DA8] shrink-0" />
                          <span>{owner.phone}</span>
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F4F7FB] px-3 py-2 text-center">
                      <div>
                        <p className="text-[10.5px] font-bold text-[#64748B]">Total Trips</p>
                        <p className="text-[14px] font-extrabold text-[#002057] tabular-nums">
                          {st?.totalTrips ?? 0}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10.5px] font-bold text-[#64748B]">Pending POD</p>
                        <p
                          className={`text-[14px] font-extrabold tabular-nums ${
                            st && st.overdue10 > 0 ? 'text-[#D91E18]' : 'text-[#0B1F3A]'
                          }`}
                        >
                          {st?.podPending ?? 0}
                          {st && st.overdue10 > 0 && (
                            <span className="ml-1 text-[11px]">({st.overdue10} 10+d)</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {owner.status !== 'active' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setApproveTarget(owner);
                            setOwnerCodeInput(
                              owner.ownerCode ||
                                `DRC-TR-${String(Math.floor(1000 + Math.random() * 9000))}`
                            );
                          }}
                          className="flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B8F08] hover:bg-[#087306] px-3 py-2.5 min-h-[42px] text-xs font-extrabold text-white disabled:opacity-60"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Approve
                        </button>
                      )}
                      {owner.status !== 'suspended' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(owner, 'suspended')}
                          className="flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FDEAEA] hover:bg-[#FAD4D4] px-3 py-2.5 min-h-[42px] text-xs font-extrabold text-[#D91E18] disabled:opacity-60"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {owner.status === 'pending' ? 'Reject' : 'Suspend'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedOwner(owner)}
                        className="flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EEF4FC] hover:bg-[#DCE7F7] px-3 py-2.5 min-h-[42px] text-xs font-extrabold text-[#002057]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                        Profile
                      </button>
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
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Owner / Company</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Email / Phone</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Status</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Trips</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Pending POD</th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {filtered.map((owner) => {
                  const st = statsMap.get(owner.uid);
                  const busy = busyUid === owner.uid;
                  return (
                    <tr key={owner.uid} className="hover:bg-[#F5F8FD] transition-colors">
                      <td className="py-3 px-4 border-b border-[#EBF0F7]">
                        <p className="font-extrabold text-[#002057]">
                          {owner.companyName || owner.name || 'Unnamed Owner'}
                        </p>
                        <p className="text-[11.5px] text-[#526581]">
                          {owner.name}
                          {owner.ownerCode ? (
                            <span className="ml-2 font-mono text-[#0B65E8]">
                              {owner.ownerCode}
                            </span>
                          ) : null}
                        </p>
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#334663]">
                        <p className="flex items-center gap-1.5 text-[12.5px]">
                          <Mail className="w-3.5 h-3.5 text-[#7A8DA8]" />
                          {owner.email}
                        </p>
                        {owner.phone && (
                          <p className="flex items-center gap-1.5 text-[12px] text-[#526581] mt-0.5">
                            <Phone className="w-3.5 h-3.5 text-[#7A8DA8]" />
                            {owner.phone}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        <AccountStatusBadge status={owner.status} />
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-center font-bold text-[#002057] tabular-nums">
                        {st?.totalTrips ?? 0}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-center font-extrabold tabular-nums">
                        <span className={st && st.overdue10 > 0 ? 'text-[#D91E18]' : 'text-[#0B1F3A]'}>
                          {st?.podPending ?? 0}
                        </span>
                        {st && st.overdue10 > 0 && (
                          <span className="ml-1.5 text-[11px] text-[#D91E18]">
                            ({st.overdue10} 10+d)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 border-b border-[#EBF0F7]">
                        <div className="flex items-center justify-end gap-2">
                          {owner.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setApproveTarget(owner);
                                setOwnerCodeInput(
                                  owner.ownerCode ||
                                    `DRC-TR-${String(Math.floor(1000 + Math.random() * 9000))}`
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B8F08] hover:bg-[#087306] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Approve
                            </button>
                          )}
                          {owner.status !== 'suspended' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleStatusChange(owner, 'suspended')}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#FDEAEA] hover:bg-[#FAD4D4] px-2.5 py-1.5 text-xs font-bold text-[#D91E18] disabled:opacity-60"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              {owner.status === 'pending' ? 'Reject' : 'Suspend'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedOwner(owner)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] hover:bg-[#DCE7F7] px-2.5 py-1.5 text-xs font-bold text-[#002057]"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                            Profile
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

      {/* Approve Modal */}
      {approveTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 pb-safe">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#E8F7E8] text-[#0B8F08] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[16px] font-extrabold text-[#002057]">
                  Approve Transport Owner
                </h3>
                <p className="text-xs text-[#526581] truncate">
                  {approveTarget.companyName || approveTarget.name}
                </p>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Assign Owner ID Code (optional)
              </label>
              <input
                type="text"
                value={ownerCodeInput}
                onChange={(e) => setOwnerCodeInput(e.target.value.toUpperCase())}
                placeholder="DRC-TR-1001"
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono"
              />
            </div>
            <p className="text-xs text-[#526581]">
              Once approved, this owner can sign in to their isolated Transport Owner Portal
              and receive trip assignments.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUid === approveTarget.uid}
                onClick={() =>
                  void handleStatusChange(approveTarget, 'active', ownerCodeInput)
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#0B8F08] hover:bg-[#087306] text-xs font-extrabold text-white disabled:opacity-60"
              >
                {busyUid === approveTarget.uid ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Approve & Activate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Profile & History Drawer Modal */}
      {selectedOwner && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex justify-end"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl flex flex-col pb-safe">
            <div className="sticky top-0 bg-white border-b border-[#DCE5F1] px-4 sm:px-5 py-3.5 sm:py-4 pt-safe flex items-center justify-between gap-2 z-10">
              <div className="min-w-0">
                <h2 className="text-[16px] sm:text-[17px] font-extrabold text-[#002057] truncate">
                  {selectedOwner.companyName || selectedOwner.name}
                </h2>
                <p className="text-xs text-[#526581] break-all">
                  {selectedOwner.ownerCode || 'No Owner ID'} · {selectedOwner.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOwner(null)}
                className="p-2 rounded-xl hover:bg-[#EEF3FA] text-[#526581] shrink-0"
                aria-label="Close owner profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <AccountStatusBadge status={selectedOwner.status} />
                <button
                  type="button"
                  onClick={() => {
                    onOpenLedger(selectedOwner.uid);
                    setSelectedOwner(null);
                  }}
                  className="rounded-xl bg-[#002057] hover:bg-[#0B3278] px-3.5 py-2 text-xs font-extrabold text-white"
                >
                  Open Owner Ledger →
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Total Trips', value: statsMap.get(selectedOwner.uid)?.totalTrips ?? 0, color: 'text-[#002057]' },
                  { label: 'Pending POD', value: statsMap.get(selectedOwner.uid)?.podPending ?? 0, color: 'text-[#E66A00]' },
                  { label: '10+ Days', value: statsMap.get(selectedOwner.uid)?.overdue10 ?? 0, color: 'text-[#D91E18]' },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border border-[#DCE5F1] bg-[#F8FAFD] p-3 text-center">
                    <p className="text-[11px] font-bold text-[#526581]">{m.label}</p>
                    <p className={`text-xl font-extrabold tabular-nums mt-0.5 ${m.color}`}>
                      {m.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-[#002057] flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#FF7A00]" />
                  Owner-wise Trip History ({selectedOwnerTrips.length})
                </h3>
                {selectedOwnerTrips.length === 0 ? (
                  <p className="text-xs text-[#526581] rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE] p-4">
                    No trips assigned to this owner yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedOwnerTrips.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          onViewTrip(t);
                          setSelectedOwner(null);
                        }}
                        className="w-full text-left rounded-xl border border-[#E2E8F2] hover:bg-[#F5F8FD] p-3 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-extrabold text-[#002057]">
                            {t.vehicleNumber} · {t.routeFrom} → {t.routeTo}
                          </p>
                          <p className="text-[11px] text-[#526581] mt-0.5">
                            {formatDateShort(t.createdAt)} · Freight {formatINR(t.freightAmount)} ·
                            Balance {formatINR(t.balanceAmount)}
                          </p>
                        </div>
                        <PodStatusBadge status={getEffectivePodStatus(t)} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
