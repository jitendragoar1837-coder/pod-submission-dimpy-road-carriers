import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Plus,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { FirestoreLedgerEntry, FirestoreTrip } from '../../../types';
import {
  createLedgerEntry,
  formatDateShort,
  formatINR,
  getEffectivePodStatus,
  timestampToMillis,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { PodStatusBadge } from '../../common/StatusBadge';
import { TripAmountSummaryCard } from '../../common/TripAmountSummaryCard';

interface OwnerLedgerViewProps {
  owners: UserProfile[];
  ledger: FirestoreLedgerEntry[];
  trips: FirestoreTrip[];
  initialOwnerUid?: string;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const OwnerLedgerView: React.FC<OwnerLedgerViewProps> = ({
  owners,
  ledger,
  trips,
  initialOwnerUid,
  onRefresh,
  onToast,
}) => {
  const activeOwners = useMemo(
    () =>
      owners
        .filter((o) => o.role === 'owner')
        .sort((a, b) =>
          (a.companyName || a.name || a.email).localeCompare(
            b.companyName || b.name || b.email
          )
        ),
    [owners]
  );

  const [selectedOwnerUid, setSelectedOwnerUid] = useState(
    initialOwnerUid || activeOwners[0]?.uid || ''
  );
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjKind, setAdjKind] = useState<'credit' | 'debit'>('credit');
  const [adjRef, setAdjRef] = useState('');
  const [adjParticulars, setAdjParticulars] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [savingAdj, setSavingAdj] = useState(false);

  const effectiveOwnerUid =
    selectedOwnerUid || activeOwners[0]?.uid || '';

  const tripMap = useMemo(() => {
    const map = new Map<string, FirestoreTrip>();
    trips.forEach((t) => map.set(t.id, t));
    return map;
  }, [trips]);

  const ownerEntries = useMemo(() => {
    if (!effectiveOwnerUid) return [];
    const sorted = ledger
      .filter((e) => e.ownerUid === effectiveOwnerUid)
      .sort((a, b) => timestampToMillis(a.createdAt) - timestampToMillis(b.createdAt));

    let running = 0;
    return sorted
      .map((entry) => {
        running += entry.debit - entry.credit;
        return { entry, runningBalance: running };
      })
      .reverse();
  }, [ledger, effectiveOwnerUid]);

  const ownerTrips = useMemo(() => {
    if (!effectiveOwnerUid) return [];
    return trips
      .filter((t) => t.ownerUid === effectiveOwnerUid)
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  }, [trips, effectiveOwnerUid]);

  const tripFinancials = useMemo(() => {
    let freight = 0;
    let commission = 0;
    let loading = 0;
    let tds = 0;
    let advance = 0;
    let balance = 0;
    for (const t of ownerTrips) {
      freight += t.freightAmount;
      commission += t.commissionAmount;
      loading += t.loadingExpenses;
      tds += t.tdsAmount;
      advance += t.advancePaid;
      balance += t.balanceAmount;
    }
    return { freight, commission, loading, tds, advance, balance };
  }, [ownerTrips]);

  const summary = useMemo(() => {
    let totalFreight = 0;
    let totalPaid = 0;
    let totalDeductions = 0;
    for (const row of ownerEntries) {
      const e = row.entry;
      totalFreight += e.debit;
      const lower = (e.particulars || '').toLowerCase();
      if (
        lower.includes('deduction') ||
        lower.includes('shortage') ||
        lower.includes('penalty') ||
        lower.includes('commission') ||
        lower.includes('loading') ||
        lower.includes('tds')
      ) {
        totalDeductions += e.credit;
      } else {
        totalPaid += e.credit;
      }
    }
    return {
      totalFreight,
      totalPaid,
      totalDeductions,
      balance: totalFreight - totalPaid - totalDeductions,
    };
  }, [ownerEntries]);

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError(null);
    if (!effectiveOwnerUid) {
      setAdjError('Select a Transport Owner first.');
      return;
    }
    const amt = Number(adjAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setAdjError('Enter a valid amount greater than 0.');
      return;
    }
    if (!adjRef.trim() || !adjParticulars.trim()) {
      setAdjError('Reference and Particulars are required.');
      return;
    }
    setSavingAdj(true);
    try {
      await createLedgerEntry({
        ownerUid: effectiveOwnerUid,
        reference: adjRef.trim(),
        particulars: adjParticulars.trim(),
        debit: adjKind === 'debit' ? amt : 0,
        credit: adjKind === 'credit' ? amt : 0,
      });
      await onRefresh();
      setShowAdjModal(false);
      setAdjRef('');
      setAdjParticulars('');
      setAdjAmount('');
      onToast('Ledger adjustment entry saved.', 'success');
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : 'Failed to save adjustment.');
    } finally {
      setSavingAdj(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Owner Ledger"
        subtitle="Complete freight, advance, deduction, final payment, UTR, and running balance statement."
        icon={BookOpen}
        actions={
          <button
            type="button"
            disabled={!effectiveOwnerUid}
            onClick={() => setShowAdjModal(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] disabled:opacity-60 px-4 py-2.5 min-h-[42px] text-[13px] font-extrabold text-white shadow-[0_6px_14px_rgba(255,122,0,0.3)]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Add Deduction / Adjustment
          </button>
        }
      />

      {/* Informational Notice — MUST NOT block historical trips */}
      <div className="rounded-2xl border border-[#C7DCF9] bg-[#EEF5FF] px-4 py-3 flex items-start gap-3">
        <Calendar className="w-5 h-5 text-[#0B65E8] shrink-0 mt-0.5" />
        <div className="text-[13px] text-[#002057]">
          <p className="font-extrabold">System Starting 1 January 2027</p>
          <p className="text-xs text-[#334663] mt-0.5">
            This notice marks the official ledger rollout date. Previous or historical trips,
            old PODs, and earlier adjustment entries are <strong>not blocked</strong> and can be
            recorded freely.
          </p>
        </div>
      </div>

      {/* Owner Selector + Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-3.5 items-stretch">
        <div className="col-span-2 lg:col-span-4 card-surface rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-center">
          <label
            htmlFor="ledger-owner-select"
            className="text-xs font-bold text-[#526581] mb-1.5"
          >
            Transport Owner
          </label>
          <select
            id="ledger-owner-select"
            value={effectiveOwnerUid}
            onChange={(e) => setSelectedOwnerUid(e.target.value)}
            className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 text-[16px] sm:text-[13.5px] font-bold text-[#002057]"
          >
            {activeOwners.length === 0 && <option value="">No owners available</option>}
            {activeOwners.map((o) => (
              <option key={o.uid} value={o.uid}>
                {o.companyName || o.name || o.email}
                {o.ownerCode ? ` (${o.ownerCode})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2 card-surface rounded-[18px] p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-bold text-[#526581] truncate">Total Freight</p>
          <p className="text-[15.5px] sm:text-lg font-extrabold font-mono text-[#002057] tabular-nums mt-1 truncate">
            {formatINR(summary.totalFreight)}
          </p>
        </div>
        <div className="lg:col-span-2 card-surface rounded-[18px] p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-bold text-[#526581] truncate">Total Paid</p>
          <p className="text-[15.5px] sm:text-lg font-extrabold font-mono text-[#0B8F08] tabular-nums mt-1 truncate">
            {formatINR(summary.totalPaid)}
          </p>
        </div>
        <div className="lg:col-span-2 card-surface rounded-[18px] p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-bold text-[#526581] truncate">Deductions</p>
          <p className="text-[15.5px] sm:text-lg font-extrabold font-mono text-[#E66A00] tabular-nums mt-1 truncate">
            {formatINR(summary.totalDeductions)}
          </p>
        </div>
        <div className="lg:col-span-2 card-surface rounded-[18px] p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-bold text-[#526581] truncate">Remaining Balance</p>
          <p className="text-[15.5px] sm:text-lg font-extrabold font-mono text-[#D91E18] tabular-nums mt-1 truncate">
            {formatINR(summary.balance)}
          </p>
        </div>
      </div>

      {/* Trip Financial Breakdown Summary */}
      <TripAmountSummaryCard
        title={`Owner Trip Financial Summary (${ownerTrips.length} ${ownerTrips.length === 1 ? 'Trip' : 'Trips'})`}
        freightAmount={tripFinancials.freight}
        commissionAmount={tripFinancials.commission}
        loadingExpenses={tripFinancials.loading}
        tdsAmount={tripFinancials.tds}
        advancePaid={tripFinancials.advance}
        balanceAmount={tripFinancials.balance}
      />

      {/* Per-Trip Complete 8-Field Breakdown */}
      {ownerTrips.length > 0 && (
        <section className="card-surface rounded-[18px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EBF0F7]">
            <h2 className="text-[15px] font-extrabold text-[#002057]">
              Trip-wise Financial Breakdown
            </h2>
            <p className="text-[11.5px] text-[#526581]">
              Balance = Freight − (Commission + Loading Expenses + TDS + Advance)
            </p>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-[#EBF0F7]">
            {ownerTrips.map((t) => (
              <div key={t.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[14px] font-extrabold text-[#002057]">
                      {t.vehicleNumber} · <span className="text-[#526581] text-[12px]">{t.lrNumber}</span>
                    </p>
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

          {/* Desktop Table */}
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
                {ownerTrips.map((t) => (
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

      {/* Ledger Statement Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        {ownerEntries.length === 0 ? (
          <div className="px-6 py-14 text-center text-xs text-[#526581]">
            No ledger entries recorded for this Transport Owner yet.
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {ownerEntries.map(({ entry, runningBalance }) => {
                const linkedTrip = entry.tripId ? tripMap.get(entry.tripId) : undefined;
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
                      {linkedTrip && (
                        <div className="shrink-0">
                          <PodStatusBadge status={getEffectivePodStatus(linkedTrip)} />
                        </div>
                      )}
                    </div>

                    <p className="text-[12.5px] text-[#334663] break-words">
                      {entry.particulars || '—'}
                    </p>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F4F7FB] px-2.5 py-2 text-center">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#64748B]">Dr (Freight)</p>
                        <p className="text-[12px] font-mono font-bold text-[#002057] tabular-nums truncate">
                          {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#64748B]">Cr (Paid/Ded.)</p>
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
              <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Date</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Ref / UTR</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Particulars</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">POD Status</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">
                    Freight (Dr)
                  </th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">
                    Paid / Ded. (Cr)
                  </th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">
                    Running Balance
                  </th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {ownerEntries.map(({ entry, runningBalance }) => {
                  const linkedTrip = entry.tripId ? tripMap.get(entry.tripId) : undefined;
                  return (
                    <tr key={entry.id} className="hover:bg-[#F5F8FD]">
                      <td className="py-3 px-4 border-b border-[#EBF0F7] text-xs text-[#526581] whitespace-nowrap">
                        {formatDateShort(entry.createdAt)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono text-xs font-bold text-[#002057]">
                        {entry.reference}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-[#334663] text-[12.5px]">
                        {entry.particulars || '—'}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        {linkedTrip ? (
                          <PodStatusBadge status={getEffectivePodStatus(linkedTrip)} />
                        ) : (
                          <span className="text-xs text-[#7A8DA8]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#002057] tabular-nums">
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

      {/* Add Deduction / Adjustment Modal */}
      {showAdjModal && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 pb-safe">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-extrabold text-[#002057]">
                Add Deduction / Adjustment
              </h3>
              <button
                type="button"
                onClick={() => setShowAdjModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#EEF3FA] text-[#526581]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddAdjustment} className="space-y-3">
              {adjError && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{adjError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjKind('credit')}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    adjKind === 'credit'
                      ? 'border-[#FF7A00] bg-[#FFF7ED] text-[#002057]'
                      : 'border-[#CBD7E6] text-[#526581]'
                  }`}
                >
                  Deduction / Credit
                </button>
                <button
                  type="button"
                  onClick={() => setAdjKind('debit')}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    adjKind === 'debit'
                      ? 'border-[#0B65E8] bg-[#EEF5FF] text-[#002057]'
                      : 'border-[#CBD7E6] text-[#526581]'
                  }`}
                >
                  Additional Charge / Debit
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Reference *
                </label>
                <input
                  type="text"
                  required
                  value={adjRef}
                  onChange={(e) => setAdjRef(e.target.value)}
                  placeholder="e.g. DED-2027-01"
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Particulars *
                </label>
                <input
                  type="text"
                  required
                  value={adjParticulars}
                  onChange={(e) => setAdjParticulars(e.target.value)}
                  placeholder="e.g. Shortage deduction or detention adjustment"
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  inputMode="decimal"
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdjModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdj}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] text-xs font-extrabold text-white disabled:opacity-70"
                >
                  {savingAdj ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
