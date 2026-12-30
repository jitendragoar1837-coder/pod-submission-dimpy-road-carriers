import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Search,
  Plus,
  Eye,
  History,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import type { FirestoreTrip, PodStatus, TripStatus } from '../../../types';
import {
  calculateTripBalance,
  createHistoricalTrip,
  formatDateShort,
  formatINR,
  getEffectivePodStatus,
  getTripPendingDays,
  validateTripFinancials,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { PodStatusBadge, TripStatusBadge } from '../../common/StatusBadge';
import { TripAmountSummaryCard } from '../../common/TripAmountSummaryCard';
import { ShareDriverLinkModal } from './ShareDriverLinkModal';

interface AllTripsViewProps {
  trips: FirestoreTrip[];
  owners: UserProfile[];
  initialFilter?: string;
  openHistoricalOnMount?: boolean;
  onHistoricalOpened?: () => void;
  onNewTrip: () => void;
  onViewTrip: (trip: FirestoreTrip) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

function renderWhatsAppStatusBadge(status?: FirestoreTrip['whatsappDeliveryStatus']) {
  if (!status) return null;
  const styles: Record<NonNullable<FirestoreTrip['whatsappDeliveryStatus']>, { label: string; cls: string }> = {
    sent: { label: 'WA: Sent', cls: 'text-[#0B65E8] bg-[#E8F1FE]' },
    delivered: { label: 'WA: Delivered', cls: 'text-[#0B8F08] bg-[#E8F7E8]' },
    read: { label: 'WA: Read', cls: 'text-[#0B8F08] bg-[#E8F7E8]' },
    failed: { label: 'WA: Failed', cls: 'text-[#D91E18] bg-[#FDEAEA]' },
    retry_pending: { label: 'WA: Retry Pending', cls: 'text-[#C2410C] bg-[#FFF7ED]' },
  };
  const cfg = styles[status];
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export const AllTripsView: React.FC<AllTripsViewProps> = ({
  trips,
  owners,
  initialFilter,
  openHistoricalOnMount,
  onHistoricalOpened,
  onNewTrip,
  onViewTrip,
  onRefresh,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [podFilter, setPodFilter] = useState<'All' | PodStatus>(
    initialFilter === 'Received' ||
      initialFilter === 'Pending' ||
      initialFilter === 'Overdue 10+' ||
      initialFilter === 'In Courier'
      ? initialFilter
      : 'All'
  );
  const [statusFilter, setStatusFilter] = useState<'All' | TripStatus>('All');
  const [ownerFilter, setOwnerFilter] = useState('All');

  // Historical / Old POD Modal
  const [showHistoricalModal, setShowHistoricalModal] = useState(false);
  const [hOwnerUid, setHOwnerUid] = useState('');
  const [hVehicle, setHVehicle] = useState('');
  const [hFrom, setHFrom] = useState('');
  const [hTo, setHTo] = useState('');
  const [hFreight, setHFreight] = useState('');
  const [hCommission, setHCommission] = useState('0');
  const [hLoadingExp, setHLoadingExp] = useState('0');
  const [hTds, setHTds] = useState('0');
  const [hAdvance, setHAdvance] = useState('0');
  const [hState, setHState] = useState<'transit' | 'unloaded' | 'received'>('received');
  const [savingHist, setSavingHist] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);
  const [shareTrip, setShareTrip] = useState<FirestoreTrip | null>(null);

  useEffect(() => {
    if (openHistoricalOnMount) {
      setShowHistoricalModal(true);
      onHistoricalOpened?.();
    }
  }, [openHistoricalOnMount, onHistoricalOpened]);

  const ownerMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    owners.forEach((o) => map.set(o.uid, o));
    return map;
  }, [owners]);

  const activeOwners = useMemo(
    () => owners.filter((o) => o.role === 'owner' && o.status === 'active'),
    [owners]
  );

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      const owner = ownerMap.get(t.ownerUid);
      const ownerName = (owner?.companyName || owner?.name || owner?.email || '').toLowerCase();
      const effPod = getEffectivePodStatus(t);
      if (podFilter !== 'All' && effPod !== podFilter) return false;
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (ownerFilter !== 'All' && t.ownerUid !== ownerFilter) return false;
      if (q) {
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
  }, [trips, ownerMap, search, podFilter, statusFilter, ownerFilter]);

  const financialTotals = useMemo(() => {
    let freight = 0;
    let commission = 0;
    let loading = 0;
    let tds = 0;
    let advance = 0;
    let balance = 0;
    for (const t of filteredTrips) {
      freight += t.freightAmount;
      commission += t.commissionAmount;
      loading += t.loadingExpenses;
      tds += t.tdsAmount;
      advance += t.advancePaid;
      balance += t.balanceAmount;
    }
    return { freight, commission, loading, tds, advance, balance };
  }, [filteredTrips]);

  const hBreakdown = calculateTripBalance({
    freightAmount: hFreight === '' ? 0 : Number(hFreight),
    commissionAmount: hCommission === '' ? 0 : Number(hCommission),
    loadingExpenses: hLoadingExp === '' ? 0 : Number(hLoadingExp),
    tdsAmount: hTds === '' ? 0 : Number(hTds),
    advancePaid: hAdvance === '' ? 0 : Number(hAdvance),
  });

  const handleSaveHistorical = async (e: React.FormEvent) => {
    e.preventDefault();
    setHistError(null);
    const freight = Number(hFreight);
    const commission = Number(hCommission || 0);
    const loadingExp = Number(hLoadingExp || 0);
    const tds = Number(hTds || 0);
    const advance = Number(hAdvance || 0);
    if (!hOwnerUid) {
      setHistError('Select an approved Transport Owner.');
      return;
    }
    if (!hVehicle.trim() || !hFrom.trim() || !hTo.trim()) {
      setHistError('Vehicle Number, From, and To are required.');
      return;
    }
    const finErr = validateTripFinancials({
      freightAmount: freight,
      commissionAmount: commission,
      loadingExpenses: loadingExp,
      tdsAmount: tds,
      advancePaid: advance,
    });
    if (finErr) {
      setHistError(finErr);
      return;
    }

    setSavingHist(true);
    try {
      await createHistoricalTrip({
        ownerUid: hOwnerUid,
        vehicleNumber: hVehicle.trim().toUpperCase(),
        routeFrom: hFrom.trim(),
        routeTo: hTo.trim(),
        freightAmount: freight,
        commissionAmount: commission,
        loadingExpenses: loadingExp,
        tdsAmount: tds,
        advancePaid: advance,
        wasUnloaded: hState === 'unloaded',
        podAlreadyReceived: hState === 'received',
      });
      await onRefresh();
      setShowHistoricalModal(false);
      setHVehicle('');
      setHFrom('');
      setHTo('');
      setHFreight('');
      setHCommission('0');
      setHLoadingExp('0');
      setHTds('0');
      setHAdvance('0');
      setHState('received');
      onToast('Historical trip saved to Firestore.', 'success');
    } catch (err) {
      setHistError(err instanceof Error ? err.message : 'Failed to save historical trip.');
    } finally {
      setSavingHist(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="All Trips"
        subtitle="View and manage all vehicle trips, unloading status, and POD tracking."
        icon={Truck}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowHistoricalModal(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] px-3.5 py-2.5 min-h-[42px] text-[13px] font-bold text-[#002057] transition-colors"
            >
              <History className="w-4 h-4 text-[#0B65E8] shrink-0" />
              <span>Add Historical Trip / Old POD</span>
            </button>
            <button
              type="button"
              onClick={onNewTrip}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] px-4 py-2.5 min-h-[42px] text-[13px] font-extrabold text-white shadow-[0_6px_14px_rgba(255,122,0,0.3)] transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              New Trip
            </button>
          </>
        }
      />

      {/* Search & Filters */}
      <section className="card-surface rounded-[18px] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vehicle, ref, route, owner…"
              className="w-full rounded-xl border border-[#CBD7E6] bg-white pl-9 pr-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] text-[#0B1F3A] placeholder:text-[#7A8DA8] focus:border-[#0B65E8] focus:outline-none"
            />
          </div>

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            aria-label="Filter by Transport Owner"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-medium text-[#0B1F3A] focus:border-[#0B65E8] focus:outline-none"
          >
            <option value="All">All Transport Owners</option>
            {activeOwners.map((o) => (
              <option key={o.uid} value={o.uid}>
                {o.companyName || o.name || o.email}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | TripStatus)}
            aria-label="Filter by Unloading Status"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-medium text-[#0B1F3A] focus:border-[#0B65E8] focus:outline-none"
          >
            <option value="All">All Trip Statuses</option>
            <option value="In Transit">In Transit</option>
            <option value="Unloaded">Unloaded</option>
            <option value="Completed">Completed</option>
          </select>

          <select
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value as 'All' | PodStatus)}
            aria-label="Filter by POD Status"
            className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-medium text-[#0B1F3A] focus:border-[#0B65E8] focus:outline-none"
          >
            <option value="All">All POD Statuses</option>
            <option value="Pending">Pending</option>
            <option value="In Courier">In Courier</option>
            <option value="Overdue 10+">10+ Days Pending</option>
            <option value="Received">Received</option>
          </select>
        </div>
      </section>

      {/* Filtered Trips Financial Summary */}
      <TripAmountSummaryCard
        title={`Financial Summary (${filteredTrips.length} ${filteredTrips.length === 1 ? 'Trip' : 'Trips'})`}
        freightAmount={financialTotals.freight}
        commissionAmount={financialTotals.commission}
        loadingExpenses={financialTotals.loading}
        tdsAmount={financialTotals.tds}
        advancePaid={financialTotals.advance}
        balanceAmount={financialTotals.balance}
      />

      {/* Trips Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        {filteredTrips.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#EEF4FC] text-[#0B65E8] flex items-center justify-center mx-auto mb-3">
              <Truck className="w-6 h-6" />
            </div>
            <p className="text-[15px] font-extrabold text-[#002057]">No trips found</p>
            <p className="text-xs text-[#526581] mt-1 max-w-sm mx-auto">
              {trips.length === 0
                ? 'Create your first trip or record a historical trip with old POD details.'
                : 'Try adjusting your search or filter selections.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {filteredTrips.map((trip) => {
                const owner = ownerMap.get(trip.ownerUid);
                const ownerLabel =
                  owner?.companyName || owner?.name || owner?.email || trip.ownerUid.slice(0, 8);
                const effPod = getEffectivePodStatus(trip);
                const pendingDays = getTripPendingDays(trip);

                return (
                  <div
                    key={trip.id}
                    onClick={() => onViewTrip(trip)}
                    className="p-3.5 space-y-2.5 active:bg-[#F5F8FD] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[15px] font-extrabold text-[#002057] truncate">
                          {trip.vehicleNumber}
                        </p>
                        <p className="text-[11.5px] font-mono text-[#64748B] truncate">
                          {trip.lrNumber} · {formatDateShort(trip.createdAt)}
                        </p>
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        {trip.podSubmissionStatus === 'Submitted' && effPod !== 'Received' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7E8] px-2.5 py-1 text-[11.5px] font-bold text-[#0B8F08] whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Submitted
                          </span>
                        ) : (
                          <PodStatusBadge status={effPod} />
                        )}
                        {trip.podSubmittedBy && (
                          <span className="text-[10.5px] font-bold text-[#0B8F08]">
                            by {trip.podSubmittedBy}
                            {trip.hasDocketPhoto ? ' · Docket' : ''}
                          </span>
                        )}
                        {renderWhatsAppStatusBadge(trip.whatsappDeliveryStatus)}
                        {pendingDays > 0 && (
                          <span
                            className={`text-[11px] font-extrabold tabular-nums ${
                              pendingDays >= 10 ? 'text-[#D91E18]' : 'text-[#E66A00]'
                            }`}
                          >
                            {pendingDays}d pending
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-0.5 text-[12.5px]">
                      <p className="font-bold text-[#0B1F3A] break-words">{ownerLabel}</p>
                      <p className="text-[#526581] break-words">
                        {trip.routeFrom} → {trip.routeTo}
                      </p>
                    </div>

                    <div className="space-y-1.5 rounded-xl bg-[#F4F7FB] p-2.5">
                      <div className="grid grid-cols-4 gap-1 text-center">
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Freight</p>
                          <p className="text-[11px] font-mono font-bold text-[#002057] tabular-nums break-all">
                            {formatINR(trip.freightAmount)}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Comm.</p>
                          <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">
                            {formatINR(trip.commissionAmount)}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Loading</p>
                          <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">
                            {formatINR(trip.loadingExpenses)}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-[#DDE6F2] pl-1">
                          <p className="text-[9.5px] font-bold text-[#64748B]">TDS</p>
                          <p className="text-[11px] font-mono font-bold text-[#0B1F3A] tabular-nums break-all">
                            {formatINR(trip.tdsAmount)}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[#DDE6F2] text-center">
                        <div className="min-w-0 rounded-lg bg-white py-1 px-1.5">
                          <p className="text-[9.5px] font-bold text-[#64748B]">Advance</p>
                          <p className="text-[12px] font-mono font-extrabold text-[#0B8F08] tabular-nums">
                            {formatINR(trip.advancePaid)}
                          </p>
                        </div>
                        <div className={`min-w-0 rounded-lg py-1 px-1.5 ${trip.balanceAmount < 0 ? 'bg-[#FEF2F2]' : 'bg-[#E8FBE8]'}`}>
                          <p className={`text-[9.5px] font-bold ${trip.balanceAmount < 0 ? 'text-[#B91C1C]' : 'text-[#0B8F08]'}`}>Balance</p>
                          <p className={`text-[12px] font-mono font-extrabold tabular-nums ${trip.balanceAmount < 0 ? 'text-[#D91E18]' : 'text-[#0B8F08]'}`}>
                            {formatINR(trip.balanceAmount)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px] text-[#526581]">
                        <span>Trip: {formatDateShort(trip.createdAt)}</span>
                        <span>Unload: {trip.unloadedAt ? formatDateShort(trip.unloadedAt) : 'Pending'}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <TripStatusBadge status={trip.status} />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShareTrip(trip);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDBA74] bg-[#FFF7ED] hover:bg-[#FFEDD5] px-3 py-2 min-h-[38px] text-xs font-extrabold text-[#C2410C] transition-colors"
                        >
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          Share Link
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewTrip(trip);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF4FC] hover:bg-[#DCE7F7] px-3.5 py-2 min-h-[38px] text-xs font-extrabold text-[#002057] transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                          View Trip
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[1280px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Vehicle / Ref</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">From – To</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Freight</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Comm.</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Loading</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">TDS</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Advance</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Balance</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Trip Date</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Unloading</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Trip Status</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">POD Status</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Submitted By</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Days</th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Action</th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {filteredTrips.map((trip) => {
                  const owner = ownerMap.get(trip.ownerUid);
                  const ownerLabel =
                    owner?.companyName || owner?.name || owner?.email || trip.ownerUid.slice(0, 8);
                  const effPod = getEffectivePodStatus(trip);
                  const pendingDays = getTripPendingDays(trip);

                  return (
                    <tr
                      key={trip.id}
                      onClick={() => onViewTrip(trip)}
                      className="cursor-pointer hover:bg-[#F5F8FD] transition-colors"
                    >
                      <td className="py-3 px-4 border-b border-[#EBF0F7]">
                        <p className="font-mono font-extrabold text-[#002057]">
                          {trip.vehicleNumber}
                        </p>
                        <p className="text-[11px] font-mono text-[#64748B]">
                          {trip.lrNumber}
                        </p>
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-semibold text-[#0B1F3A]">
                        {ownerLabel}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#334663]">
                        {trip.routeFrom} → {trip.routeTo}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-semibold text-[#0B1F3A] tabular-nums">
                        {formatINR(trip.freightAmount)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono text-[#334663] tabular-nums">
                        {formatINR(trip.commissionAmount)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono text-[#334663] tabular-nums">
                        {formatINR(trip.loadingExpenses)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono text-[#334663] tabular-nums">
                        {formatINR(trip.tdsAmount)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-semibold text-[#0B8F08] tabular-nums">
                        {formatINR(trip.advancePaid)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-extrabold text-[#0B8F08] bg-[#F2FCF2] tabular-nums">
                        {formatINR(trip.balanceAmount)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[12px] text-[#526581] whitespace-nowrap">
                        {formatDateShort(trip.createdAt)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[12px] text-[#526581] whitespace-nowrap">
                        {trip.unloadedAt ? formatDateShort(trip.unloadedAt) : '—'}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        <TripStatusBadge status={trip.status} />
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        {trip.podSubmissionStatus === 'Submitted' && effPod !== 'Received' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7E8] px-2.5 py-1 text-[11.5px] font-bold text-[#0B8F08] whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Submitted
                          </span>
                        ) : (
                          <PodStatusBadge status={effPod} />
                        )}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[12px] font-bold whitespace-nowrap">
                        {trip.podSubmittedBy || trip.whatsappDeliveryStatus ? (
                          <div className="flex flex-col items-start gap-1">
                            {trip.podSubmittedBy && (
                              <span className="text-[#002057]">
                                {trip.podSubmittedBy}
                                {trip.hasDocketPhoto ? (
                                  <span className="ml-1 text-[10.5px] font-semibold text-[#0B65E8]">
                                    (+Docket)
                                  </span>
                                ) : null}
                              </span>
                            )}
                            {renderWhatsAppStatusBadge(trip.whatsappDeliveryStatus)}
                          </div>
                        ) : (
                          <span className="text-[#7A8DA8]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-center font-extrabold tabular-nums">
                        {pendingDays >= 10 ? (
                          <span className="text-[#D91E18]">{pendingDays}d</span>
                        ) : pendingDays > 0 ? (
                          <span className="text-[#E66A00]">{pendingDays}d</span>
                        ) : (
                          <span className="text-[#7A8DA8]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 border-b border-[#EBF0F7] text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShareTrip(trip);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#FDBA74] bg-[#FFF7ED] hover:bg-[#FFEDD5] px-2.5 py-1.5 text-xs font-bold text-[#C2410C] transition-colors whitespace-nowrap"
                          >
                            <Link2 className="w-3.5 h-3.5 shrink-0" />
                            Share Link
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onViewTrip(trip);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EEF4FC] hover:bg-[#DCE7F7] px-2.5 py-1.5 text-xs font-bold text-[#002057] transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#0B65E8]" />
                            View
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

      {/* Historical Trip / Old POD Modal */}
      {showHistoricalModal && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hist-trip-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] w-full max-w-lg max-h-[90dvh] overflow-y-auto pb-safe">
            <div className="sticky top-0 bg-white z-10 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#EBF0F7]">
              <div>
                <h2 id="hist-trip-title" className="text-[17px] font-extrabold text-[#002057]">
                  Add Historical Trip / Old POD
                </h2>
                <p className="text-xs text-[#526581] mt-0.5">
                  Record previous trips without blocking them behind the 2027 notice.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoricalModal(false)}
                className="p-2 rounded-xl hover:bg-[#EEF3FA] text-[#526581]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveHistorical} className="p-5 space-y-3.5">
              {histError && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{histError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Transport Owner *
                </label>
                <select
                  required
                  value={hOwnerUid}
                  onChange={(e) => setHOwnerUid(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] focus:border-[#0B65E8] focus:outline-none"
                >
                  <option value="">Select approved owner</option>
                  {activeOwners.map((o) => (
                    <option key={o.uid} value={o.uid}>
                      {o.companyName || o.name || o.email}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Vehicle Number *
                </label>
                <input
                  type="text"
                  required
                  value={hVehicle}
                  onChange={(e) => setHVehicle(e.target.value.toUpperCase())}
                  placeholder="MH12AB1234"
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono focus:border-[#0B65E8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#002057] mb-1">
                    Trip From *
                  </label>
                  <input
                    type="text"
                    required
                    value={hFrom}
                    onChange={(e) => setHFrom(e.target.value)}
                    placeholder="Loading Location"
                    className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] focus:border-[#0B65E8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#002057] mb-1">
                    Trip To *
                  </label>
                  <input
                    type="text"
                    required
                    value={hTo}
                    onChange={(e) => setHTo(e.target.value)}
                    placeholder="Unloading Location"
                    className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] focus:border-[#0B65E8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#002057] mb-1">
                    1. Freight Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    inputMode="decimal"
                    required
                    value={hFreight}
                    onChange={(e) => setHFreight(e.target.value)}
                    className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono tabular-nums focus:border-[#0B65E8] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#002057] mb-1">
                      2. Commission (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={hCommission}
                      onChange={(e) => setHCommission(e.target.value)}
                      className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono tabular-nums focus:border-[#0B65E8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#002057] mb-1">
                      3. Loading Exp. (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={hLoadingExp}
                      onChange={(e) => setHLoadingExp(e.target.value)}
                      className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono tabular-nums focus:border-[#0B65E8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#002057] mb-1">
                      4. TDS (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={hTds}
                      onChange={(e) => setHTds(e.target.value)}
                      className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono tabular-nums focus:border-[#0B65E8] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#002057] mb-1">
                      5. Advance Amount (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={hAdvance}
                      onChange={(e) => setHAdvance(e.target.value)}
                      className="w-full rounded-xl border border-[#A7F3D0] bg-[#ECFDF3] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono font-bold text-[#0B8F08] tabular-nums focus:border-[#0B8F08] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#002057] mb-1">
                      6. Balance (Auto)
                    </label>
                    <div
                      className={`w-full rounded-xl border px-3 py-2.5 sm:py-2 text-[15px] sm:text-[13.5px] font-mono font-extrabold tabular-nums ${
                        hBreakdown.balanceAmount < 0
                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#D91E18]'
                          : 'border-[#BBF7D0] bg-[#E8FBE8] text-[#0B8F08]'
                      }`}
                    >
                      {formatINR(hBreakdown.balanceAmount)}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Historical POD Status
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'received', label: 'Original POD Received' },
                    { id: 'unloaded', label: 'Unloaded (Pending)' },
                    { id: 'transit', label: 'In Transit' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setHState(opt.id as 'transit' | 'unloaded' | 'received')}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                        hState === opt.id
                          ? 'border-[#0B65E8] bg-[#EEF5FF] text-[#002057]'
                          : 'border-[#CBD7E6] bg-white text-[#526581] hover:bg-[#F5F8FD]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11.5px] text-[#526581] bg-[#F4F7FB] rounded-xl px-3 py-2">
                Firestore timestamps record entry time automatically for audit integrity.
              </p>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowHistoricalModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057] hover:bg-[#F3F7FD]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingHist}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] text-xs font-extrabold text-white disabled:opacity-70"
                >
                  {savingHist ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Save Historical Trip
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {shareTrip && (
        <ShareDriverLinkModal
          trip={shareTrip}
          ownerName={
            ownerMap.get(shareTrip.ownerUid)?.companyName ||
            ownerMap.get(shareTrip.ownerUid)?.name ||
            ownerMap.get(shareTrip.ownerUid)?.email ||
            'Transport Owner'
          }
          onClose={() => setShareTrip(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
