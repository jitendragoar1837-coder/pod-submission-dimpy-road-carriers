import React, { useMemo, useState } from 'react';
import {
  Truck,
  MapPin,
  User,
  IndianRupee,
  CheckCircle2,
  BellRing,
  BellOff,
  FileText,
  ExternalLink,
  Package,
  Edit3,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Save,
  X,
  Calendar,
  Info,
  RotateCcw,
} from 'lucide-react';
import type {
  FirestoreCourier,
  FirestorePayment,
  FirestorePod,
  FirestoreTrip,
} from '../../../types';
import {
  calculateTripBalance,
  confirmPodRecordByAdmin,
  confirmTripOriginalPod,
  formatDateShort,
  formatDateTime,
  formatINR,
  getEffectivePodStatus,
  getTripPendingDays,
  isTripReminderActive,
  updateTripByAdmin,
  validateTripFinancials,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';
import { TripAmountSummaryCard } from '../../common/TripAmountSummaryCard';
import {
  CourierStatusBadge,
  PaymentStatusBadge,
  PodStatusBadge,
  TripStatusBadge,
} from '../../common/StatusBadge';

interface TripDetailsViewProps {
  trip: FirestoreTrip;
  owner?: UserProfile;
  pod?: FirestorePod;
  couriers: FirestoreCourier[];
  payments: FirestorePayment[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onGoToPayments: (tripId: string) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const TripDetailsView: React.FC<TripDetailsViewProps> = ({
  trip,
  owner,
  pod,
  couriers,
  payments,
  onBack,
  onRefresh,
  onGoToPayments,
  onToast,
}) => {
  const [confirming, setConfirming] = useState(false);
  const [confirmPromptOpen, setConfirmPromptOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editVehicle, setEditVehicle] = useState(trip.vehicleNumber);
  const [editFrom, setEditFrom] = useState(trip.routeFrom);
  const [editTo, setEditTo] = useState(trip.routeTo);
  const [editFreight, setEditFreight] = useState(String(trip.freightAmount));
  const [editCommission, setEditCommission] = useState(String(trip.commissionAmount));
  const [editLoadingExp, setEditLoadingExp] = useState(String(trip.loadingExpenses));
  const [editTds, setEditTds] = useState(String(trip.tdsAmount));
  const [editAdvance, setEditAdvance] = useState(String(trip.advancePaid));
  const [savingFinancials, setSavingFinancials] = useState(false);

  React.useEffect(() => {
    setEditVehicle(trip.vehicleNumber);
    setEditFrom(trip.routeFrom);
    setEditTo(trip.routeTo);
    setEditFreight(String(trip.freightAmount));
    setEditCommission(String(trip.commissionAmount));
    setEditLoadingExp(String(trip.loadingExpenses));
    setEditTds(String(trip.tdsAmount));
    setEditAdvance(String(trip.advancePaid));
  }, [
    trip.id,
    trip.vehicleNumber,
    trip.routeFrom,
    trip.routeTo,
    trip.freightAmount,
    trip.commissionAmount,
    trip.loadingExpenses,
    trip.tdsAmount,
    trip.advancePaid,
  ]);

  const toNum = (raw: string) => (raw.trim() === '' ? 0 : Number(raw));
  const liveFreight = toNum(editFreight);
  const liveCommission = toNum(editCommission);
  const liveLoadingExp = toNum(editLoadingExp);
  const liveTds = toNum(editTds);
  const liveAdvance = toNum(editAdvance);
  const liveBreakdown = calculateTripBalance({
    freightAmount: Number.isFinite(liveFreight) ? liveFreight : 0,
    commissionAmount: Number.isFinite(liveCommission) ? liveCommission : 0,
    loadingExpenses: Number.isFinite(liveLoadingExp) ? liveLoadingExp : 0,
    tdsAmount: Number.isFinite(liveTds) ? liveTds : 0,
    advancePaid: Number.isFinite(liveAdvance) ? liveAdvance : 0,
  });
  const liveValidationError = validateTripFinancials({
    freightAmount: liveFreight,
    commissionAmount: liveCommission,
    loadingExpenses: liveLoadingExp,
    tdsAmount: liveTds,
    advancePaid: liveAdvance,
  });
  const isFinancialDirty =
    liveFreight !== trip.freightAmount ||
    liveCommission !== trip.commissionAmount ||
    liveLoadingExp !== trip.loadingExpenses ||
    liveTds !== trip.tdsAmount ||
    liveAdvance !== trip.advancePaid;

  const effPod = getEffectivePodStatus(trip);
  const pendingDays = getTripPendingDays(trip);
  const reminderActive = isTripReminderActive(trip);
  const ownerLabel = owner?.companyName || owner?.name || owner?.email || trip.ownerUid;

  const linkedCouriers = useMemo(
    () =>
      couriers.filter(
        (c) => c.tripId === trip.id || c.lrNumbers.includes(trip.lrNumber)
      ),
    [couriers, trip.id, trip.lrNumber]
  );

  const linkedPayments = useMemo(
    () => payments.filter((p) => p.tripId === trip.id),
    [payments, trip.id]
  );

  const handleConfirmOriginalPod = async () => {
    setErrorMsg(null);
    setConfirming(true);
    try {
      await confirmTripOriginalPod(trip.id);
      await confirmPodRecordByAdmin({
        existingPodId: pod?.id,
        ownerUid: trip.ownerUid,
        tripId: trip.id,
      });
      await onRefresh();
      setConfirmPromptOpen(false);
      onToast(
        'Physical original POD confirmed Received. Reminders stopped and Final Balance unlocked.',
        'success'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not confirm physical POD receipt.'
      );
    } finally {
      setConfirming(false);
    }
  };

  const handleResetFinancials = () => {
    setErrorMsg(null);
    setEditFreight(String(trip.freightAmount));
    setEditCommission(String(trip.commissionAmount));
    setEditLoadingExp(String(trip.loadingExpenses));
    setEditTds(String(trip.tdsAmount));
    setEditAdvance(String(trip.advancePaid));
  };

  const handleSaveFinancials = async () => {
    setErrorMsg(null);
    if (liveValidationError) {
      setErrorMsg(liveValidationError);
      return;
    }
    setSavingFinancials(true);
    try {
      await updateTripByAdmin(trip.id, {
        freightAmount: liveFreight,
        commissionAmount: liveCommission,
        loadingExpenses: liveLoadingExp,
        tdsAmount: liveTds,
        advancePaid: liveAdvance,
      });
      await onRefresh();
      onToast('Trip financial breakdown updated and Balance recalculated.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update financial amounts.');
    } finally {
      setSavingFinancials(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (liveValidationError) {
      setErrorMsg(liveValidationError);
      return;
    }
    setSavingEdit(true);
    try {
      await updateTripByAdmin(trip.id, {
        vehicleNumber: editVehicle,
        routeFrom: editFrom,
        routeTo: editTo,
        freightAmount: liveFreight,
        commissionAmount: liveCommission,
        loadingExpenses: liveLoadingExp,
        tdsAmount: liveTds,
        advancePaid: liveAdvance,
      });
      await onRefresh();
      setEditing(false);
      onToast('Trip details updated.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update trip.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Trip Details"
        subtitle={`Complete details, POD verification, courier links, and payment status (${trip.lrNumber}).`}
        icon={Truck}
        onBack={onBack}
        backLabel="Back to All Trips"
        actions={
          !editing && (
            <button
              type="button"
              onClick={() => {
                setEditVehicle(trip.vehicleNumber);
                setEditFrom(trip.routeFrom);
                setEditTo(trip.routeTo);
                setEditFreight(String(trip.freightAmount));
                setEditCommission(String(trip.commissionAmount));
                setEditLoadingExp(String(trip.loadingExpenses));
                setEditTds(String(trip.tdsAmount));
                setEditAdvance(String(trip.advancePaid));
                setEditing(true);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-[13px] font-bold text-[#002057]"
            >
              <Edit3 className="w-4 h-4 text-[#0B65E8]" />
              Edit Route / Vehicle
            </button>
          )
        }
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

      {/* Top Summary Strip */}
      <section className="card-surface rounded-[18px] p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#FFF2E2] text-[#FF7A00] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#64748B] uppercase">Vehicle No.</p>
              <p className="text-[15px] font-mono font-extrabold text-[#002057] truncate">
                {trip.vehicleNumber}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#EEF4FC] text-[#0B65E8] flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#64748B] uppercase">Owner</p>
              <p className="text-[14px] font-bold text-[#002057] truncate">{ownerLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#EEF4FC] text-[#002057] flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#64748B] uppercase">From – To</p>
              <p className="text-[14px] font-bold text-[#002057] truncate">
                {trip.routeFrom} – {trip.routeTo}
              </p>
            </div>
          </div>

          <div className="flex sm:justify-end items-center gap-2 flex-wrap">
            <TripStatusBadge status={trip.status} />
            <PodStatusBadge status={effPod} pendingDays={pendingDays} />
          </div>
        </div>
      </section>

      {/* Optional Inline Edit Trip Form */}
      {editing && (
        <form
          onSubmit={handleSaveEdit}
          className="card-surface rounded-[18px] p-5 border-2 border-[#0B65E8]/30 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-extrabold text-[#002057]">Edit Trip Details</h2>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="p-1.5 rounded-lg hover:bg-[#EEF3FA] text-[#526581]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">Vehicle</label>
              <input
                type="text"
                required
                value={editVehicle}
                onChange={(e) => setEditVehicle(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">From</label>
              <input
                type="text"
                required
                value={editFrom}
                onChange={(e) => setEditFrom(e.target.value)}
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">To</label>
              <input
                type="text"
                required
                value={editTo}
                onChange={(e) => setEditTo(e.target.value)}
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
              />
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#0B65E8] hover:bg-[#0452C8] text-xs font-extrabold text-white disabled:opacity-70"
            >
              {savingEdit ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Trip & Payment Details (exact order & inline Admin editing matching mockup) */}
        <section className="lg:col-span-6 card-surface rounded-[18px] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
            <div className="flex items-center gap-2.5">
              <IndianRupee className="w-5 h-5 shrink-0" />
              <h2 className="text-[15px] font-extrabold">Trip & Payment Details</h2>
            </div>
            {isFinancialDirty && (
              <span className="rounded-full bg-[#FF7A00] px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                Unsaved
              </span>
            )}
          </div>

          <div className="divide-y divide-[#EBF0F7] text-[13.5px]">
            {[
              { id: 'td-freight', label: 'Freight Amount', value: editFreight, onChange: setEditFreight, isAdvance: false, min: '1' },
              { id: 'td-commission', label: 'Commission', value: editCommission, onChange: setEditCommission, isAdvance: false, min: '0' },
              { id: 'td-loading', label: 'Loading Expenses', value: editLoadingExp, onChange: setEditLoadingExp, isAdvance: false, min: '0' },
              { id: 'td-tds', label: 'TDS', value: editTds, onChange: setEditTds, isAdvance: false, min: '0' },
              { id: 'td-advance', label: 'Advance Amount', value: editAdvance, onChange: setEditAdvance, isAdvance: true, min: '0' },
            ].map((field) => {
              const numVal = toNum(field.value);
              const isInvalidField =
                !Number.isFinite(numVal) || numVal < 0 || (field.id === 'td-freight' && numVal <= 0);
              return (
                <div
                  key={field.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <label
                    htmlFor={field.id}
                    className="font-semibold text-[#1E3354] text-[13.5px] shrink-0"
                  >
                    {field.label}
                  </label>
                  <div className="flex items-center gap-2 w-[160px] sm:w-[196px]">
                    <span className="font-bold text-[#0B65E8] text-[14px] shrink-0">₹</span>
                    <input
                      id={field.id}
                      type="number"
                      step="any"
                      min={field.min}
                      inputMode="decimal"
                      value={field.value}
                      onChange={(e) => {
                        setErrorMsg(null);
                        field.onChange(e.target.value);
                      }}
                      className={`w-full rounded-xl border px-3 py-1.5 sm:py-2 text-right font-mono text-[16px] sm:text-[14px] font-extrabold tabular-nums focus:outline-none focus:ring-2 ${
                        isInvalidField
                          ? 'border-[#DC2626] bg-[#FEF2F2] text-[#D91E18] focus:ring-[#DC2626]/20'
                          : field.isAdvance
                            ? 'border-[#A7F3D0] bg-[#ECFDF3] text-[#0B8F08] focus:border-[#0B8F08] focus:ring-[#0B8F08]/20'
                            : 'border-[#CBD7E6] bg-white text-[#002057] focus:border-[#0B65E8] focus:ring-[#0B65E8]/20'
                      }`}
                    />
                  </div>
                </div>
              );
            })}

            {/* 6. Balance Amount (auto-calculated read-only) */}
            <div
              className={`-mx-2 px-2 py-2.5 rounded-xl flex items-center justify-between gap-3 ${
                liveBreakdown.balanceAmount < 0 ? 'bg-[#FEF2F2]' : 'bg-[#E8FBE8]'
              }`}
            >
              <span
                className={`text-[13.5px] font-extrabold ${
                  liveBreakdown.balanceAmount < 0 ? 'text-[#991B1B]' : 'text-[#002057]'
                }`}
              >
                Balance Amount
              </span>
              <div className="flex items-center gap-2 w-[160px] sm:w-[196px]">
                <span
                  className={`font-bold text-[14px] shrink-0 ${
                    liveBreakdown.balanceAmount < 0 ? 'text-[#D91E18]' : 'text-[#0B8F08]'
                  }`}
                >
                  ₹
                </span>
                <div
                  aria-live="polite"
                  className={`w-full rounded-xl border px-3 py-1.5 sm:py-2 text-right font-mono text-[15px] sm:text-[15px] font-extrabold tabular-nums ${
                    liveBreakdown.balanceAmount < 0
                      ? 'border-[#FECACA] bg-[#FEE2E2] text-[#D91E18]'
                      : 'border-[#BBF7D0] bg-[#DCFCE7] text-[#0B8F08]'
                  }`}
                >
                  {Math.round(liveBreakdown.balanceAmount).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* 7. Trip Date */}
            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="font-semibold text-[#1E3354] text-[13.5px]">Trip Date</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1F3A] text-[13px] text-right">
                <Calendar className="w-4 h-4 text-[#526581] shrink-0" />
                {formatDateTime(trip.createdAt)}
              </span>
            </div>

            {/* 8. Unloading Date */}
            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="font-semibold text-[#1E3354] text-[13.5px]">Unloading Date</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1F3A] text-[13px] text-right">
                <Calendar className="w-4 h-4 text-[#526581] shrink-0" />
                {trip.unloadedAt ? formatDateTime(trip.unloadedAt) : 'Not unloaded yet'}
              </span>
            </div>
          </div>

          {liveValidationError && (
            <div
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[12px] font-semibold text-[#B91C1C] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{liveValidationError}</span>
            </div>
          )}

          {isFinancialDirty && (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingFinancials}
                onClick={handleResetFinancials}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] px-3.5 py-2 text-xs font-bold text-[#002057]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                disabled={savingFinancials || Boolean(liveValidationError)}
                onClick={() => void handleSaveFinancials()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B8F08] hover:bg-[#087306] disabled:opacity-55 px-4 py-2 text-xs font-extrabold text-white shadow-sm"
              >
                {savingFinancials ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save Amounts
              </button>
            </div>
          )}

          <div className="pt-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-[#EBF0F7]">
            <span className="inline-flex items-start gap-1.5 text-[11.5px] font-semibold text-[#526581] leading-snug">
              <Info className="w-3.5 h-3.5 text-[#0B65E8] shrink-0 mt-0.5" />
              <span>
                Balance = Freight − (Commission + Loading Expenses + TDS + Advance)
              </span>
            </span>
            <button
              type="button"
              onClick={() => onGoToPayments(trip.id)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B65E8] hover:bg-[#0452C8] px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-extrabold text-white transition-colors shrink-0"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              Record Payment
            </button>
          </div>
        </section>

        {/* POD Status & Physical Verification */}
        <section className="lg:col-span-6 card-surface rounded-[18px] p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="text-[15px] font-extrabold">POD Status & Confirmation</h2>
              </div>
              <img
                src="/assets/aistudio/POD_Document_Verification_Badge_159750f7.png"
                alt="POD verification badge"
                className="w-7 h-7 object-contain shrink-0"
              />
            </div>

            <dl className="divide-y divide-[#EBF0F7] text-[13.5px]">
              <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 py-2.5">
                <dt className="text-[#526581] font-medium">Status</dt>
                <dd>
                  <PodStatusBadge status={effPod} />
                </dd>
              </div>
              <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 py-2.5">
                <dt className="text-[#526581] font-medium">Days Since Unloaded</dt>
                <dd
                  className={`font-extrabold tabular-nums ${
                    pendingDays >= 10
                      ? 'text-[#D91E18]'
                      : pendingDays > 0
                        ? 'text-[#E66A00]'
                        : 'text-[#0B1F3A]'
                  }`}
                >
                  {trip.adminConfirmedPhysicalPod
                    ? 'Closed'
                    : trip.unloadedAt
                      ? `${pendingDays} Days`
                      : 'Waiting for unload'}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 py-2.5">
                <dt className="text-[#526581] font-medium">Reminder</dt>
                <dd>
                  {reminderActive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F1FE] px-2.5 py-1 text-xs font-bold text-[#0B65E8]">
                      <BellRing className="w-3.5 h-3.5" />
                      Active Daily
                    </span>
                  ) : trip.adminConfirmedPhysicalPod ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F7E8] px-2.5 py-1 text-xs font-bold text-[#0B8F08]">
                      <BellOff className="w-3.5 h-3.5" />
                      Stopped (Confirmed)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3FA] px-2.5 py-1 text-xs font-bold text-[#526581]">
                      Starts on Unload
                    </span>
                  )}
                </dd>
              </div>
              {trip.adminConfirmedPhysicalPod && (
                <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 py-2.5">
                  <dt className="text-[#526581] font-medium">Confirmed At</dt>
                  <dd className="font-bold text-[#0B8F08] text-right break-words">
                    {formatDateTime(trip.adminConfirmedAt)}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {trip.adminConfirmedPhysicalPod ? (
            <div className="rounded-xl bg-[#E8F7E8] border border-[#BBF7D0] px-4 py-3 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#0B8F08] shrink-0" />
              <div className="text-xs text-[#166534]">
                <p className="font-extrabold">Physical Original POD Confirmed (Locked)</p>
                <p className="mt-0.5">
                  This confirmation is permanent in Firestore rules and cannot be reversed.
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmPromptOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] py-3 px-4 text-[14px] font-extrabold text-white shadow-[0_6px_16px_rgba(255,122,0,0.32)] transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              Mark POD Received
            </button>
          )}
        </section>
      </div>

      {/* Full-Width Trip Amount Summary Strip (Desktop 6-col / Mobile stacked 4+2 matching mockup) */}
      <TripAmountSummaryCard
        freightAmount={liveBreakdown.freightAmount}
        commissionAmount={liveBreakdown.commissionAmount}
        loadingExpenses={liveBreakdown.loadingExpenses}
        tdsAmount={liveBreakdown.tdsAmount}
        advancePaid={liveBreakdown.advancePaid}
        balanceAmount={liveBreakdown.balanceAmount}
      />

      {/* Uploaded POD Documents + Linked Courier + Linked Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* POD Front & Back */}
        <section className="lg:col-span-5 card-surface rounded-[18px] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#FF7A00]" />
            <h2 className="text-[15px] font-extrabold text-[#002057]">POD Front & Back</h2>
          </div>

          {pod?.frontUrl || pod?.backUrl ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'Front Side', url: pod.frontUrl },
                { label: 'Back Side', url: pod.backUrl },
              ].map((side) => (
                <div
                  key={side.label}
                  className="rounded-xl border border-[#DCE5F1] bg-[#F8FAFD] p-3 flex flex-col justify-between gap-2"
                >
                  <p className="text-xs font-bold text-[#002057]">{side.label}</p>
                  {side.url ? (
                    <a
                      href={side.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B65E8] hover:bg-[#0452C8] px-3 py-2 text-xs font-bold text-white"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open / Download
                    </a>
                  ) : (
                    <span className="text-xs text-[#7A8DA8]">Not provided</span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE] p-4 text-xs text-[#526581]">
              No digital POD links submitted yet. Binary file uploads will activate once
              Cloudflare R2 storage is connected.
            </div>
          )}
        </section>

        {/* Linked Courier */}
        <section className="lg:col-span-3 card-surface rounded-[18px] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#0B65E8]" />
            <h2 className="text-[15px] font-extrabold text-[#002057]">Courier / Docket</h2>
          </div>

          {linkedCouriers.length === 0 ? (
            <p className="text-xs text-[#526581] rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE] p-4">
              No courier docket linked to this trip yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {linkedCouriers.map((c) => (
                <div key={c.id} className="rounded-xl border border-[#E2E8F2] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#002057]">{c.courierName}</span>
                    <CourierStatusBadge status={c.status} />
                  </div>
                  <p className="text-xs font-mono text-[#526581]">{c.docketNumber}</p>
                  {c.slipUrl && (
                    <a
                      href={c.slipUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#0B65E8] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Courier Slip
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Linked Payments */}
        <section className="lg:col-span-4 card-surface rounded-[18px] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <IndianRupee className="w-4 h-4 text-[#0B8F08]" />
            <h2 className="text-[15px] font-extrabold text-[#002057]">Payment History</h2>
          </div>

          {linkedPayments.length === 0 ? (
            <p className="text-xs text-[#526581] rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE] p-4">
              No UTR payment transfers recorded for this trip yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {linkedPayments.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#E2E8F2] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#002057]">{p.type}</span>
                    <span className="text-xs font-mono font-extrabold text-[#0B8F08] tabular-nums">
                      {formatINR(p.amount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <span className="text-[11px] font-mono text-[#526581]">
                      UTR: {p.utrNumber}
                    </span>
                    <PaymentStatusBadge status={p.status} />
                  </div>
                  <p className="text-[11px] text-[#7A8DA8] mt-1">
                    {formatDateShort(p.createdAt)} {p.mode ? `· ${p.mode}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Immutable Confirmation Modal */}
      {confirmPromptOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 pb-safe">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/POD_Document_Verification_Badge_159750f7.png"
                alt="Confirm physical POD"
                className="w-12 h-12 object-contain shrink-0"
              />
              <div className="min-w-0">
                <h3 className="text-[16px] font-extrabold text-[#002057]">
                  Confirm Physical Original POD?
                </h3>
                <p className="text-xs text-[#526581] break-words">
                  {trip.vehicleNumber} · {ownerLabel}
                </p>
              </div>
            </div>
            <p className="text-[13px] text-[#334663] leading-relaxed">
              Only confirm once the <strong>original signed physical POD</strong> has arrived at
              Dimpy Road Carrier. This permanently stops all POD reminders and unlocks{' '}
              <strong>Final Balance</strong> payment. It cannot be reversed.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={confirming}
                onClick={() => setConfirmPromptOpen(false)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl border border-[#CBD7E6] text-xs font-bold text-[#002057]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirming}
                onClick={() => void handleConfirmOriginalPod()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-[#0B8F08] hover:bg-[#087306] text-xs font-extrabold text-white disabled:opacity-70"
              >
                {confirming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Yes, POD Physically Received
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
