import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  Home,
  IndianRupee,
  Loader2,
  MapPin,
  Search,
  Truck,
  AlertCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  calculateTripBalance,
  createAdminTrip,
  formatINR,
  listApprovedOwners,
  validateTripFinancials,
  type CreatedTripResult,
  type UserProfile,
} from '../../firebase/firestore';

interface NewTripEntryViewProps {
  onCancel: () => void;
  onTripCreated: (created: CreatedTripResult, owner: UserProfile) => void;
}

function getOwnerDisplayName(owner: UserProfile): string {
  return owner.companyName?.trim() || owner.name?.trim() || owner.email;
}

export const NewTripEntryView: React.FC<NewTripEntryViewProps> = ({
  onCancel,
  onTripCreated,
}) => {
  const [approvedOwners, setApprovedOwners] = useState<UserProfile[]>([]);
  const [loadingOwners, setLoadingOwners] = useState(true);
  const [ownersError, setOwnersError] = useState<string | null>(null);

  // Searchable dropdown state
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [ownerSearch, setOwnerSearch] = useState('');
  const [selectedOwner, setSelectedOwner] = useState<UserProfile | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Exact approved form fields
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [tripFrom, setTripFrom] = useState('');
  const [tripTo, setTripTo] = useState('');
  const [freightAmount, setFreightAmount] = useState('');
  const [commissionAmount, setCommissionAmount] = useState('');
  const [loadingExpenses, setLoadingExpenses] = useState('');
  const [tdsAmount, setTdsAmount] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadOwners = async () => {
    setLoadingOwners(true);
    setOwnersError(null);
    try {
      const list = await listApprovedOwners();
      setApprovedOwners(list);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not load approved Transport Owners from Firestore.';
      setOwnersError(message);
    } finally {
      setLoadingOwners(false);
    }
  };

  useEffect(() => {
    void loadOwners();
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 20);

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen]);

  const filteredOwners = useMemo(() => {
    const q = ownerSearch.trim().toLowerCase();
    if (!q) return approvedOwners;
    return approvedOwners.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.companyName ?? '').toLowerCase().includes(q) ||
        (o.ownerCode ?? '').toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q)
    );
  }, [approvedOwners, ownerSearch]);

  const parsedFreight = freightAmount === '' ? 0 : Number(freightAmount);
  const parsedCommission = commissionAmount === '' ? 0 : Number(commissionAmount);
  const parsedLoadingExp = loadingExpenses === '' ? 0 : Number(loadingExpenses);
  const parsedTds = tdsAmount === '' ? 0 : Number(tdsAmount);
  const parsedAdvance = advanceAmount === '' ? 0 : Number(advanceAmount);
  const breakdown = calculateTripBalance({
    freightAmount: Number.isFinite(parsedFreight) ? parsedFreight : 0,
    commissionAmount: Number.isFinite(parsedCommission) ? parsedCommission : 0,
    loadingExpenses: Number.isFinite(parsedLoadingExp) ? parsedLoadingExp : 0,
    tdsAmount: Number.isFinite(parsedTds) ? parsedTds : 0,
    advancePaid: Number.isFinite(parsedAdvance) ? parsedAdvance : 0,
  });
  const balanceAmount = breakdown.balanceAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedOwner) {
      setFormError('Please select an approved Transport Owner.');
      return;
    }

    const cleanVehicle = vehicleNumber.trim().toUpperCase().slice(0, 32);
    const cleanFrom = tripFrom.trim().slice(0, 120);
    const cleanTo = tripTo.trim().slice(0, 120);

    if (!cleanVehicle) {
      setFormError('Please enter the Vehicle Number.');
      return;
    }
    if (!cleanFrom) {
      setFormError('Please enter the Trip From (loading) location.');
      return;
    }
    if (!cleanTo) {
      setFormError('Please enter the Trip To (unloading) location.');
      return;
    }
    const finErr = validateTripFinancials({
      freightAmount: parsedFreight,
      commissionAmount: parsedCommission,
      loadingExpenses: parsedLoadingExp,
      tdsAmount: parsedTds,
      advancePaid: parsedAdvance,
    });
    if (finErr) {
      setFormError(finErr);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createAdminTrip({
        ownerUid: selectedOwner.uid,
        vehicleNumber: cleanVehicle,
        routeFrom: cleanFrom,
        routeTo: cleanTo,
        freightAmount: breakdown.freightAmount,
        commissionAmount: breakdown.commissionAmount,
        loadingExpenses: breakdown.loadingExpenses,
        tdsAmount: breakdown.tdsAmount,
        advancePaid: breakdown.advancePaid,
      });
      onTripCreated(created, selectedOwner);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to save trip to Firestore. Please try again.';
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] font-semibold">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-[#526581] hover:text-[#002057] transition-colors"
        >
          <Home className="w-3.5 h-3.5" />
          Dashboard
        </button>
        <ChevronRight className="w-3.5 h-3.5 text-[#8A9BB5]" />
        <span className="text-[#002057] font-bold">New Trip</span>
      </nav>

      {/* Page Header */}
      <div className="flex items-center gap-3.5">
        <div
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-white shrink-0 shadow-[0_6px_18px_rgba(255,122,0,0.32)]"
          style={{
            background: 'linear-gradient(135deg, #FF991A 0%, #FF6B00 100%)',
          }}
        >
          <Truck className="w-6 h-6 sm:w-7 sm:h-7" />
        </div>
        <div>
          <h1 className="text-[22px] sm:text-[26px] font-extrabold text-[#002057] tracking-tight leading-tight">
            New Trip Entry
          </h1>
          <p className="text-[13.5px] text-[#526581] mt-0.5">
            Add vehicle trip details and freight information.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5" noValidate>
        {formError && (
          <div
            role="alert"
            className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-[13px] font-semibold text-[#B91C1C] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{formError}</span>
          </div>
        )}

        {/* Section 1: Trip Details */}
        <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2.5 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
            <Truck className="w-5 h-5 shrink-0 text-[#002057]" />
            <h2 className="text-[16px] font-extrabold tracking-tight">Trip Details</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Transport Owner (searchable dropdown of approved owners only) */}
            <div ref={dropdownRef} className="relative">
              <label
                htmlFor="transport-owner-trigger"
                className="block text-[13px] font-bold text-[#002057] mb-1.5"
              >
                Transport Owner <span className="text-[#D91E18]">*</span>
              </label>

              <button
                id="transport-owner-trigger"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((prev) => !prev)}
                className={`w-full min-h-[46px] flex items-center justify-between gap-2 rounded-xl border bg-white px-3.5 py-2.5 text-left text-[16px] sm:text-[14px] transition-colors ${
                  dropdownOpen
                    ? 'border-[#0B65E8] ring-2 ring-[#0B65E8]/15'
                    : 'border-[#CBD7E6] hover:border-[#94A9C7]'
                }`}
              >
                {selectedOwner ? (
                  <span className="min-w-0 truncate">
                    <span className="font-semibold text-[#002057]">
                      {getOwnerDisplayName(selectedOwner)}
                    </span>
                    {selectedOwner.ownerCode && (
                      <span className="ml-2 font-mono text-xs text-[#526581]">
                        {selectedOwner.ownerCode}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-[#7A8DA8]">
                    {loadingOwners ? 'Loading approved owners…' : 'Select Transport Owner'}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-[#526581] shrink-0 transition-transform ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dropdownOpen && (
                <div className="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-[#CBD7E6] rounded-xl shadow-[0_14px_32px_rgba(0,32,87,0.16)] overflow-hidden">
                  <div className="p-2 border-b border-[#EBF0F7] bg-[#F8FAFD]">
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={ownerSearch}
                        onChange={(e) => setOwnerSearch(e.target.value)}
                        placeholder="Search approved owner name or ID…"
                        className="w-full rounded-lg border border-[#CBD7E6] bg-white pl-9 pr-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] text-[#0B1F3A] placeholder:text-[#7A8DA8] focus:border-[#0B65E8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div role="listbox" className="max-h-[42dvh] sm:max-h-56 overflow-y-auto py-1">
                    {loadingOwners ? (
                      <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs text-[#526581]">
                        <Loader2 className="w-4 h-4 animate-spin text-[#0B65E8]" />
                        Loading approved owners…
                      </div>
                    ) : ownersError ? (
                      <div className="px-4 py-4 space-y-2 text-center">
                        <p className="text-xs font-medium text-[#B91C1C] break-words">
                          {ownersError}
                        </p>
                        <button
                          type="button"
                          onClick={() => void loadOwners()}
                          className="text-xs font-bold text-[#0B65E8] hover:underline"
                        >
                          Retry
                        </button>
                      </div>
                    ) : filteredOwners.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-[#526581]">
                        {approvedOwners.length === 0
                          ? 'No approved (active) Transport Owners found in Firestore yet.'
                          : 'No approved owners match your search.'}
                      </div>
                    ) : (
                      filteredOwners.map((owner) => {
                        const isSelected = selectedOwner?.uid === owner.uid;
                        const label = getOwnerDisplayName(owner);
                        return (
                          <button
                            key={owner.uid}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setSelectedOwner(owner);
                              setDropdownOpen(false);
                              setOwnerSearch('');
                              setFormError(null);
                            }}
                            className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                              isSelected ? 'bg-[#EEF5FF]' : 'hover:bg-[#F5F8FD]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-bold text-[#002057] truncate">
                                {label}
                              </p>
                              <p className="text-[11.5px] text-[#526581] truncate">
                                {owner.ownerCode ? (
                                  <span className="font-mono mr-1.5">{owner.ownerCode}</span>
                                ) : null}
                                {owner.email}
                              </p>
                            </div>
                            {isSelected && (
                              <Check className="w-4 h-4 text-[#0B65E8] shrink-0" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Vehicle Number */}
            <div>
              <label
                htmlFor="new-trip-vehicle"
                className="block text-[13px] font-bold text-[#002057] mb-1.5"
              >
                Vehicle Number <span className="text-[#D91E18]">*</span>
              </label>
              <input
                id="new-trip-vehicle"
                type="text"
                required
                maxLength={32}
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                placeholder="e.g. MH12AB1234"
                className="w-full min-h-[46px] rounded-xl border border-[#CBD7E6] bg-white px-3.5 py-2.5 text-[16px] sm:text-[14px] font-mono text-[#0B1F3A] placeholder:text-[#7A8DA8] placeholder:font-sans focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
              />
            </div>

            {/* 3. Trip From */}
            <div>
              <label
                htmlFor="new-trip-from"
                className="block text-[13px] font-bold text-[#002057] mb-1.5"
              >
                Trip From <span className="text-[#D91E18]">*</span>
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#526581] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-trip-from"
                  type="text"
                  required
                  maxLength={120}
                  value={tripFrom}
                  onChange={(e) => setTripFrom(e.target.value)}
                  placeholder="Enter Loading Location"
                  className="w-full min-h-[46px] rounded-xl border border-[#CBD7E6] bg-white pl-10 pr-3.5 py-2.5 text-[16px] sm:text-[14px] text-[#0B1F3A] placeholder:text-[#7A8DA8] focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
                />
              </div>
            </div>

            {/* 4. Trip To */}
            <div>
              <label
                htmlFor="new-trip-to"
                className="block text-[13px] font-bold text-[#002057] mb-1.5"
              >
                Trip To <span className="text-[#D91E18]">*</span>
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#526581] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-trip-to"
                  type="text"
                  required
                  maxLength={120}
                  value={tripTo}
                  onChange={(e) => setTripTo(e.target.value)}
                  placeholder="Enter Unloading Location"
                  className="w-full min-h-[46px] rounded-xl border border-[#CBD7E6] bg-white pl-10 pr-3.5 py-2.5 text-[16px] sm:text-[14px] text-[#0B1F3A] placeholder:text-[#7A8DA8] focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Bottom 2-Column Row: Freight & Payment + POD Reminder Info */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* Section 2: Freight & Payment */}
          <section className="lg:col-span-6 card-surface rounded-[18px] p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2.5 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
              <IndianRupee className="w-5 h-5 shrink-0 text-[#002057]" />
              <h2 className="text-[16px] font-extrabold tracking-tight">Freight & Payment</h2>
            </div>

            <div className="space-y-3">
              {/* 1. Freight Amount */}
              <div>
                <label
                  htmlFor="new-trip-freight"
                  className="block text-[13px] font-bold text-[#002057] mb-1"
                >
                  Freight Amount (₹) <span className="text-[#D91E18]">*</span>
                </label>
                <input
                  id="new-trip-freight"
                  type="number"
                  min="0"
                  max="100000000"
                  step="any"
                  inputMode="decimal"
                  required
                  value={freightAmount}
                  onChange={(e) => setFreightAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-white px-3.5 py-2 text-[16px] sm:text-[14.5px] font-mono font-semibold tabular-nums text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 2. Commission */}
                <div>
                  <label
                    htmlFor="new-trip-commission"
                    className="block text-[12.5px] font-bold text-[#002057] mb-1"
                  >
                    Commission (₹)
                  </label>
                  <input
                    id="new-trip-commission"
                    type="number"
                    min="0"
                    max="100000000"
                    step="any"
                    inputMode="decimal"
                    value={commissionAmount}
                    onChange={(e) => setCommissionAmount(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 text-[16px] sm:text-[14px] font-mono font-semibold tabular-nums text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
                  />
                </div>

                {/* 3. Loading Expenses */}
                <div>
                  <label
                    htmlFor="new-trip-loading"
                    className="block text-[12.5px] font-bold text-[#002057] mb-1"
                  >
                    Loading Expenses (₹)
                  </label>
                  <input
                    id="new-trip-loading"
                    type="number"
                    min="0"
                    max="100000000"
                    step="any"
                    inputMode="decimal"
                    value={loadingExpenses}
                    onChange={(e) => setLoadingExpenses(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 text-[16px] sm:text-[14px] font-mono font-semibold tabular-nums text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
                  />
                </div>

                {/* 4. TDS */}
                <div>
                  <label
                    htmlFor="new-trip-tds"
                    className="block text-[12.5px] font-bold text-[#002057] mb-1"
                  >
                    TDS (₹)
                  </label>
                  <input
                    id="new-trip-tds"
                    type="number"
                    min="0"
                    max="100000000"
                    step="any"
                    inputMode="decimal"
                    value={tdsAmount}
                    onChange={(e) => setTdsAmount(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-white px-3 py-2 text-[16px] sm:text-[14px] font-mono font-semibold tabular-nums text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B65E8] focus:ring-2 focus:ring-[#0B65E8]/15 focus:outline-none"
                  />
                </div>
              </div>

              {/* 5. Advance Amount */}
              <div>
                <label
                  htmlFor="new-trip-advance"
                  className="block text-[13px] font-bold text-[#002057] mb-1"
                >
                  Advance Amount (₹)
                </label>
                <input
                  id="new-trip-advance"
                  type="number"
                  min="0"
                  max="100000000"
                  step="any"
                  inputMode="decimal"
                  value={advanceAmount}
                  onChange={(e) => setAdvanceAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[44px] rounded-xl border border-[#A7F3D0] bg-[#ECFDF3] px-3.5 py-2 text-[16px] sm:text-[14.5px] font-mono font-bold tabular-nums text-[#0B8F08] placeholder:text-[#6EE7B7] focus:border-[#0B8F08] focus:ring-2 focus:ring-[#0B8F08]/15 focus:outline-none"
                />
              </div>

              {/* 6. Balance Amount (auto-calculated, read-only) */}
              <div>
                <label
                  htmlFor="new-trip-balance"
                  className="block text-[13px] font-bold text-[#002057] mb-1"
                >
                  Balance Amount (₹)
                </label>
                <div
                  id="new-trip-balance"
                  aria-live="polite"
                  className={`w-full rounded-xl px-4 py-3 text-[18px] font-mono font-extrabold tabular-nums flex items-center justify-between gap-2 ${
                    balanceAmount < 0
                      ? 'bg-[#FEF2F2] text-[#D91E18] border border-[#FECACA]'
                      : 'bg-[#E8FBE8] text-[#0B8F08] border border-[#BBF7D0]'
                  }`}
                >
                  <span>{formatINR(balanceAmount)}</span>
                  <span className="text-[11px] font-sans font-bold tracking-wide text-[#526581]">
                    Auto-calculated
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] font-semibold text-[#526581]">
                  Balance = Freight − (Commission + Loading Expenses + TDS + Advance)
                </p>
              </div>
            </div>
          </section>

          {/* Section 3: POD Reminder (Compact Informational Only) */}
          <section className="lg:col-span-6 card-surface rounded-[18px] p-4 sm:p-5 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3.5">
              <div className="flex items-center gap-2.5 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
                <BellRing className="w-5 h-5 shrink-0 text-[#002057]" />
                <h2 className="text-[16px] font-extrabold tracking-tight">POD Reminder</h2>
              </div>

              <ul className="space-y-2.5 text-[13px] text-[#334663] leading-snug">
                <li className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#0B65E8] shrink-0 mt-0.5" />
                  <span>
                    Reminder starts only after Transport Owner marks{' '}
                    <strong className="text-[#002057]">Truck Unloaded</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <BellRing className="w-4 h-4 text-[#FF7A00] shrink-0 mt-0.5" />
                  <span>Daily in-app and browser notifications continue until resolved.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#D91E18] shrink-0 mt-0.5" />
                  <span>
                    After <strong className="text-[#D91E18]">10 days</strong>, an urgent alert is
                    shown.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#0B8F08] shrink-0 mt-0.5" />
                  <span>
                    All reminders stop only when Admin physically receives the original POD and
                    confirms <strong className="text-[#0B8F08]">POD Received</strong>.
                  </span>
                </li>
              </ul>
            </div>

            <div className="pt-2 border-t border-[#EBF0F7] flex items-center gap-2 text-[11.5px] font-semibold text-[#526581]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0B8F08] shrink-0" />
              <span>Trip creation date & time are recorded automatically.</span>
            </div>
          </section>
        </div>

        {/* Bottom Action Bar */}
        <div className="card-surface rounded-[18px] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#CBD7E6] bg-white text-[14px] font-bold text-[#002057] hover:bg-[#F3F7FD] disabled:opacity-60 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Cancel
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] disabled:opacity-70 text-white text-[14px] font-extrabold shadow-[0_6px_16px_rgba(255,122,0,0.34)] transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving Trip…
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Create Trip
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
