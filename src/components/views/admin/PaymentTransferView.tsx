import React, { useMemo, useState } from 'react';
import {
  IndianRupee,
  Lock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  FirestorePayment,
  FirestoreTrip,
  PaymentMode,
  PaymentStatus,
  PaymentType,
} from '../../../types';
import {
  formatDateShort,
  formatINR,
  recordPaymentAndLedger,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { PaymentStatusBadge, PodStatusBadge } from '../../common/StatusBadge';

interface PaymentTransferViewProps {
  trips: FirestoreTrip[];
  payments: FirestorePayment[];
  owners: UserProfile[];
  initialTripId?: string;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const PaymentTransferView: React.FC<PaymentTransferViewProps> = ({
  trips,
  payments,
  owners,
  initialTripId,
  onRefresh,
  onToast,
}) => {
  const [paymentType, setPaymentType] = useState<PaymentType>('Advance');
  const [selectedTripId, setSelectedTripId] = useState(initialTripId ?? '');
  const [amount, setAmount] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [transferDate, setTransferDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [transferTime, setTransferTime] = useState(() =>
    new Date().toTimeString().slice(0, 5)
  );
  const [mode, setMode] = useState<PaymentMode>('NEFT');
  const [status, setStatus] = useState<PaymentStatus>('Verified');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const ownerMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    owners.forEach((o) => map.set(o.uid, o));
    return map;
  }, [owners]);

  const tripMap = useMemo(() => {
    const map = new Map<string, FirestoreTrip>();
    trips.forEach((t) => map.set(t.id, t));
    return map;
  }, [trips]);

  const selectedTrip = selectedTripId ? tripMap.get(selectedTripId) : undefined;
  const selectedOwner = selectedTrip ? ownerMap.get(selectedTrip.ownerUid) : undefined;
  const isFinalBalanceLocked =
    paymentType === 'Final Balance' &&
    Boolean(
      selectedTrip &&
        (!selectedTrip.adminConfirmedPhysicalPod || selectedTrip.podStatus !== 'Received')
    );

  const eligibleTrips = useMemo(() => {
    if (paymentType === 'Final Balance') {
      return trips.filter(
        (t) => t.adminConfirmedPhysicalPod && t.podStatus === 'Received'
      );
    }
    return trips;
  }, [trips, paymentType]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) => {
      const owner = ownerMap.get(p.ownerUid);
      const ownerName = (owner?.companyName || owner?.name || owner?.email || '').toLowerCase();
      return (
        p.utrNumber.toLowerCase().includes(q) ||
        p.lrNumber.toLowerCase().includes(q) ||
        p.type.toLowerCase().includes(q) ||
        ownerName.includes(q)
      );
    });
  }, [payments, search, ownerMap]);

  const totals = useMemo(() => {
    let adv = 0;
    let finalPaid = 0;
    let detention = 0;
    for (const p of payments) {
      if (p.type === 'Advance') adv += p.amount;
      else if (p.type === 'Final Balance') finalPaid += p.amount;
      else detention += p.amount;
    }
    return { adv, finalPaid, detention, all: adv + finalPaid + detention };
  }, [payments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!selectedTrip) {
      setFormError('Select a vehicle / trip first.');
      return;
    }
    if (
      paymentType === 'Final Balance' &&
      (!selectedTrip.adminConfirmedPhysicalPod || selectedTrip.podStatus !== 'Received')
    ) {
      setFormError(
        'Final Balance payment is locked until Admin confirms physical receipt of the original POD.'
      );
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setFormError('Enter a valid transfer amount greater than 0.');
      return;
    }
    if (!utrNumber.trim()) {
      setFormError('Enter the external bank transfer UTR Number.');
      return;
    }

    setSubmitting(true);
    try {
      await recordPaymentAndLedger({
        trip: selectedTrip,
        amount: numAmount,
        type: paymentType,
        mode,
        utrNumber,
        status,
        transferDateLabel: transferDate || undefined,
        transferTimeLabel: transferTime || undefined,
        remarks: remarks.trim() || undefined,
      });
      await onRefresh();
      setAmount('');
      setUtrNumber('');
      setRemarks('');
      onToast(
        `${paymentType} of ${formatINR(numAmount)} recorded with UTR and posted to Owner Ledger.`,
        'success'
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to record payment in Firestore.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Payment Transfer & UTR"
        subtitle="Record external bank transfers separately for Advance, Final Balance, and Detention."
        icon={IndianRupee}
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Recorded', value: formatINR(totals.all), tone: 'text-[#002057]' },
          { label: 'Advance Paid', value: formatINR(totals.adv), tone: 'text-[#0B65E8]' },
          { label: 'Final Balance Paid', value: formatINR(totals.finalPaid), tone: 'text-[#0B8F08]' },
          { label: 'Detention Paid', value: formatINR(totals.detention), tone: 'text-[#E66A00]' },
        ].map((c) => (
          <div key={c.label} className="card-surface rounded-2xl p-3 sm:p-4 min-w-0">
            <p className="text-[11px] sm:text-xs font-bold text-[#526581] truncate">{c.label}</p>
            <p className={`text-[16px] sm:text-2xl font-extrabold font-mono tabular-nums mt-1 truncate ${c.tone}`}>
              {c.value}
            </p>
          </div>
        ))}
      </div>

      {/* Record Transfer Form */}
      <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: 'Advance', label: 'Advance Payment' },
                { key: 'Final Balance', label: 'Final Balance Payment' },
                { key: 'Detention', label: 'Detention' },
              ] as Array<{ key: PaymentType; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setPaymentType(t.key);
                  setFormError(null);
                  if (t.key === 'Final Balance' && selectedTrip && !selectedTrip.adminConfirmedPhysicalPod) {
                    setSelectedTripId('');
                  }
                }}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 min-h-[40px] rounded-xl text-[12px] sm:text-[13px] font-bold transition-colors whitespace-nowrap ${
                  paymentType === t.key
                    ? t.key === 'Final Balance'
                      ? 'bg-[#0B8F08] text-white'
                      : 'bg-[#002057] text-white'
                    : 'bg-[#EEF3FA] text-[#334663] hover:bg-[#DCE7F7]'
                }`}
              >
                {t.key === 'Final Balance' && <ShieldCheck className="w-4 h-4 shrink-0" />}
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-semibold text-[#526581]">
            External bank transfer entry — updates Owner Ledger automatically
          </span>
        </div>

        {paymentType === 'Final Balance' && (
          <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#166534] flex items-start gap-2">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Firestore Rule Gate Active:</strong> Final Balance payments are permitted{' '}
              <strong>only</strong> for trips where Admin has confirmed physical receipt of the
              original POD (<code>podStatus = Received</code>).
              {eligibleTrips.length === 0
                ? ' No trips are currently eligible.'
                : ` ${eligibleTrips.length} eligible trip(s) shown below.`}
            </span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Vehicle / Trip *
              </label>
              <select
                required
                value={selectedTripId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedTripId(id);
                  const found = tripMap.get(id);
                  if (found && paymentType === 'Final Balance' && !amount) {
                    setAmount(String(found.balanceAmount));
                  }
                }}
                className="w-full rounded-xl border border-[#CBD7E6] bg-white px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
              >
                <option value="">
                  {paymentType === 'Final Balance'
                    ? eligibleTrips.length === 0
                      ? 'No POD-confirmed trips eligible yet'
                      : 'Select POD-confirmed trip'
                    : 'Select trip'}
                </option>
                {eligibleTrips.map((t) => {
                  const o = ownerMap.get(t.ownerUid);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.vehicleNumber} ({t.lrNumber}) — {o?.companyName || o?.name || 'Owner'} · Bal{' '}
                      {formatINR(t.balanceAmount)}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                Transport Owner (Auto)
              </label>
              <input
                type="text"
                readOnly
                value={
                  selectedOwner?.companyName ||
                  selectedOwner?.name ||
                  selectedOwner?.email ||
                  'Select a trip first'
                }
                className="w-full rounded-xl border border-[#DCE5F1] bg-[#F4F7FB] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-semibold text-[#334663]"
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
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13.5px] font-mono font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">
                UTR Number *
              </label>
              <input
                type="text"
                required
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                placeholder="e.g. HDFC270012345678"
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Transfer Date
                </label>
                <input
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD7E6] px-2.5 py-2.5 sm:py-2 text-[16px] sm:text-[12.5px]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">Time</label>
                <input
                  type="time"
                  value={transferTime}
                  onChange={(e) => setTransferTime(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD7E6] px-2.5 py-2.5 sm:py-2 text-[16px] sm:text-[12.5px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as PaymentMode)}
                  className="w-full rounded-xl border border-[#CBD7E6] bg-white px-2.5 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                >
                  <option value="NEFT">NEFT</option>
                  <option value="RTGS">RTGS</option>
                  <option value="IMPS">IMPS</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PaymentStatus)}
                  className="w-full rounded-xl border border-[#CBD7E6] bg-white px-2.5 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                >
                  <option value="Verified">Verified</option>
                  <option value="Processing">Processing</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#002057] mb-1">
              Optional Remarks (saved inside Owner Ledger entry particulars)
            </label>
            <input
              type="text"
              maxLength={140}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Paid via HDFC Corporate Account"
              className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            {selectedTrip && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#526581]">
                <span>Selected trip POD:</span>
                <PodStatusBadge status={selectedTrip.podStatus} />
                <span className="font-mono font-bold text-[#002057]">
                  Balance: {formatINR(selectedTrip.balanceAmount)}
                </span>
              </div>
            )}
            <button
              type="submit"
              disabled={submitting || isFinalBalanceLocked}
              className="w-full sm:w-auto sm:ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] disabled:opacity-60 px-6 py-3 sm:py-2.5 min-h-[44px] text-[13.5px] font-extrabold text-white shadow-[0_6px_14px_rgba(255,122,0,0.3)]"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Record {paymentType}
            </button>
          </div>
        </form>
      </section>

      {/* Payment History Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        <div className="p-4 border-b border-[#EBF0F7] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-[16px] font-extrabold text-[#002057]">Payment History</h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search UTR, ref, or owner…"
              className="w-full rounded-xl border border-[#CBD7E6] bg-white pl-9 pr-3 py-2 sm:py-1.5 text-[16px] sm:text-[12.5px]"
            />
          </div>
        </div>

        {filteredPayments.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-[#526581]">
            No payment records found in Firestore yet.
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {filteredPayments.map((p) => {
                const owner = ownerMap.get(p.ownerUid);
                return (
                  <div key={p.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[14px] font-extrabold text-[#002057] break-words">
                          {owner?.companyName || owner?.name || owner?.email || '—'}
                        </p>
                        <p className="text-[11.5px] text-[#526581] mt-0.5">
                          <span className="font-bold text-[#0B1F3A]">{p.type}</span>
                          {p.mode ? ` (${p.mode})` : ''} · {formatDateShort(p.createdAt)}
                        </p>
                      </div>
                      <p className="text-[14.5px] font-mono font-extrabold text-[#0B8F08] tabular-nums shrink-0">
                        {formatINR(p.amount)}
                      </p>
                    </div>

                    <div className="rounded-xl bg-[#F4F7FB] px-3 py-2 space-y-1 text-[12px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[#64748B] shrink-0">UTR</span>
                        <span className="font-mono font-bold text-[#0B1F3A] break-all text-right">
                          {p.utrNumber}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#64748B]">Trip Ref</span>
                        <span className="font-mono text-[#334663]">{p.lrNumber}</span>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <PaymentStatusBadge status={p.status} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                  <th className="py-3 px-4 border-b border-[#D5DFEE]">Date</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Trip Ref</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">Type / Mode</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE]">UTR Number</th>
                  <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Amount</th>
                  <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Status</th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {filteredPayments.map((p) => {
                  const owner = ownerMap.get(p.ownerUid);
                  return (
                    <tr key={p.id} className="hover:bg-[#F5F8FD]">
                      <td className="py-3 px-4 border-b border-[#EBF0F7] text-xs text-[#526581]">
                        {formatDateShort(p.createdAt)}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-semibold text-[#002057]">
                        {owner?.companyName || owner?.name || owner?.email || '—'}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono text-xs text-[#334663]">
                        {p.lrNumber}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7]">
                        <span className="font-bold text-[#002057]">{p.type}</span>
                        {p.mode && (
                          <span className="ml-1.5 text-[11px] text-[#64748B]">({p.mode})</span>
                        )}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] font-mono text-xs font-semibold text-[#0B1F3A]">
                        {p.utrNumber}
                      </td>
                      <td className="py-3 px-3 border-b border-[#EBF0F7] text-right font-mono font-extrabold text-[#0B8F08] tabular-nums">
                        {formatINR(p.amount)}
                      </td>
                      <td className="py-3 px-4 border-b border-[#EBF0F7] text-right">
                        <PaymentStatusBadge status={p.status} />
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
