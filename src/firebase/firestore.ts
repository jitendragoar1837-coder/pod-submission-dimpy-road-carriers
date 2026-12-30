import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  getDocs,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  deleteField,
  serverTimestamp,
  type Timestamp,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  INITIAL_ADMIN_UID,
  INITIAL_ADMIN_NAME,
  INITIAL_ADMIN_EMAIL,
  isInitialAdminUid,
} from './config';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type {
  ComputedNotification,
  CourierStatus,
  FirestoreCourier,
  FirestoreLedgerEntry,
  FirestorePayment,
  FirestorePod,
  FirestoreTrip,
  NavKey,
  OwnerNavKey,
  PaymentMode,
  PaymentStatus,
  PaymentType,
  PodStatus,
  TripStatus,
} from '../types';

export type FirestoreUserRole = 'admin' | 'owner';
export type FirestoreUserStatus = 'active' | 'pending' | 'suspended';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: FirestoreUserRole;
  status: FirestoreUserStatus;
  companyName?: string;
  phone?: string;
  ownerCode?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PendingOwnerInput {
  name: string;
  email: string;
  companyName?: string;
  phone?: string;
}

export interface CreateAdminTripInput {
  ownerUid: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  freightAmount: number;
  commissionAmount?: number;
  loadingExpenses?: number;
  tdsAmount?: number;
  advancePaid: number;
}

export interface CreatedTripResult {
  id: string;
  lrNumber: string;
  ownerUid: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  freightAmount: number;
  commissionAmount: number;
  loadingExpenses: number;
  tdsAmount: number;
  advancePaid: number;
  balanceAmount: number;
}

export interface TripFinancialBreakdown {
  freightAmount: number;
  commissionAmount: number;
  loadingExpenses: number;
  tdsAmount: number;
  advancePaid: number;
  totalDeductions: number;
  balanceAmount: number;
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Exact balance formula:
 * Balance = Freight - Commission - Loading Expenses - TDS - Advance
 */
export function calculateTripBalance(input: {
  freightAmount: number;
  commissionAmount?: number;
  loadingExpenses?: number;
  tdsAmount?: number;
  advancePaid?: number;
}): TripFinancialBreakdown {
  const freightAmount = roundMoney(input.freightAmount);
  const commissionAmount = roundMoney(input.commissionAmount ?? 0);
  const loadingExpenses = roundMoney(input.loadingExpenses ?? 0);
  const tdsAmount = roundMoney(input.tdsAmount ?? 0);
  const advancePaid = roundMoney(input.advancePaid ?? 0);
  const totalDeductions = roundMoney(
    commissionAmount + loadingExpenses + tdsAmount + advancePaid
  );
  const balanceAmount = roundMoney(freightAmount - totalDeductions);
  return {
    freightAmount,
    commissionAmount,
    loadingExpenses,
    tdsAmount,
    advancePaid,
    totalDeductions,
    balanceAmount,
  };
}

export function validateTripFinancials(input: {
  freightAmount: number;
  commissionAmount?: number;
  loadingExpenses?: number;
  tdsAmount?: number;
  advancePaid?: number;
}): string | null {
  const maxVal = 100000000;
  const f = input.freightAmount;
  const c = input.commissionAmount ?? 0;
  const l = input.loadingExpenses ?? 0;
  const t = input.tdsAmount ?? 0;
  const a = input.advancePaid ?? 0;

  if (!Number.isFinite(f) || f <= 0 || f > maxVal) {
    return 'Freight Amount must be greater than ₹0 and within valid limits.';
  }
  if (!Number.isFinite(c) || c < 0 || c > maxVal) {
    return 'Commission cannot be negative.';
  }
  if (!Number.isFinite(l) || l < 0 || l > maxVal) {
    return 'Loading Expenses cannot be negative.';
  }
  if (!Number.isFinite(t) || t < 0 || t > maxVal) {
    return 'TDS cannot be negative.';
  }
  if (!Number.isFinite(a) || a < 0 || a > maxVal) {
    return 'Advance Amount cannot be negative.';
  }
  const { totalDeductions } = calculateTripBalance({
    freightAmount: f,
    commissionAmount: c,
    loadingExpenses: l,
    tdsAmount: t,
    advancePaid: a,
  });
  if (totalDeductions > roundMoney(f)) {
    return `Combined deductions & advance (${formatINR(totalDeductions)}) exceed available Freight (${formatINR(f)}).`;
  }
  return null;
}

export interface CreateHistoricalTripInput extends CreateAdminTripInput {
  wasUnloaded?: boolean;
  podAlreadyReceived?: boolean;
}

// ============================================================
// Formatting & Domain Helpers
// ============================================================

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

export function timestampToMillis(ts?: Timestamp | null): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toMillis === 'function') return ts.toMillis();
  } catch {
    return 0;
  }
  return 0;
}

export function formatDateShort(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Reminder starts ONLY after Transport Owner marks Truck Unloaded (`unloadedAt` set)
 * and stops ONLY when Admin confirms physical receipt (`adminConfirmedPhysicalPod === true`).
 */
export function isTripReminderActive(trip: FirestoreTrip): boolean {
  if (trip.adminConfirmedPhysicalPod || trip.podStatus === 'Received') return false;
  return Boolean(trip.unloadedAt) || trip.status === 'Unloaded' || trip.status === 'Completed';
}

export function getTripPendingDays(trip: FirestoreTrip): number {
  if (!isTripReminderActive(trip)) return 0;
  const startMs = timestampToMillis(trip.unloadedAt);
  if (!startMs) return 0;
  const diff = Date.now() - startMs;
  if (diff <= 0) return 0;
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

export function getEffectivePodStatus(trip: FirestoreTrip): PodStatus {
  if (trip.adminConfirmedPhysicalPod || trip.podStatus === 'Received') return 'Received';
  if (trip.podStatus === 'In Courier') return 'In Courier';
  const days = getTripPendingDays(trip);
  if (days >= 10) return 'Overdue 10+';
  return 'Pending';
}

function generateTripReference(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `TRP-${yy}${mm}${dd}-${suffix}`;
}

function mapUserProfile(uid: string, data: DocumentData): UserProfile {
  return {
    uid,
    name: typeof data.name === 'string' ? data.name : '',
    email: typeof data.email === 'string' ? data.email : '',
    role: data.role === 'admin' ? 'admin' : 'owner',
    status:
      data.status === 'active' || data.status === 'suspended' ? data.status : 'pending',
    companyName: typeof data.companyName === 'string' ? data.companyName : undefined,
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    ownerCode: typeof data.ownerCode === 'string' ? data.ownerCode : undefined,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapTrip(id: string, d: DocumentData): FirestoreTrip {
  const freight = typeof d.freightAmount === 'number' && Number.isFinite(d.freightAmount) ? d.freightAmount : 0;
  const commission =
    typeof d.commissionAmount === 'number' && Number.isFinite(d.commissionAmount)
      ? d.commissionAmount
      : 0;
  const loadingExpenses =
    typeof d.loadingExpenses === 'number' && Number.isFinite(d.loadingExpenses)
      ? d.loadingExpenses
      : 0;
  const tds =
    typeof d.tdsAmount === 'number' && Number.isFinite(d.tdsAmount) ? d.tdsAmount : 0;
  const advance =
    typeof d.advancePaid === 'number' && Number.isFinite(d.advancePaid) ? d.advancePaid : 0;
  const computedBalance = calculateTripBalance({
    freightAmount: freight,
    commissionAmount: commission,
    loadingExpenses,
    tdsAmount: tds,
    advancePaid: advance,
  }).balanceAmount;
  const balance =
    typeof d.balanceAmount === 'number' && Number.isFinite(d.balanceAmount)
      ? d.balanceAmount
      : Math.max(0, computedBalance);
  return {
    id,
    ownerUid: String(d.ownerUid ?? ''),
    lrNumber: String(d.lrNumber ?? ''),
    vehicleNumber: String(d.vehicleNumber ?? ''),
    routeFrom: String(d.routeFrom ?? ''),
    routeTo: String(d.routeTo ?? ''),
    freightAmount: freight,
    commissionAmount: commission,
    loadingExpenses,
    tdsAmount: tds,
    advancePaid: advance,
    balanceAmount: balance,
    status: (d.status === 'Unloaded' || d.status === 'Completed'
      ? d.status
      : 'In Transit') as TripStatus,
    podStatus: (d.podStatus === 'Received' ||
    d.podStatus === 'Overdue 10+' ||
    d.podStatus === 'In Courier'
      ? d.podStatus
      : 'Pending') as PodStatus,
    adminConfirmedPhysicalPod: Boolean(d.adminConfirmedPhysicalPod),
    unloadedAt: d.unloadedAt ?? null,
    adminConfirmedAt: d.adminConfirmedAt ?? null,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
    podSubmissionStatus: d.podSubmissionStatus === 'Submitted' ? 'Submitted' : undefined,
    podSubmittedBy:
      d.podSubmittedBy === 'Driver' ||
      d.podSubmittedBy === 'Staff' ||
      d.podSubmittedBy === 'Owner'
        ? d.podSubmittedBy
        : undefined,
    podSubmittedAt: d.podSubmittedAt ?? null,
    podSubmissionChannel:
      typeof d.podSubmissionChannel === 'string' ? d.podSubmissionChannel : undefined,
    hasDocketPhoto: Boolean(d.hasDocketPhoto),
    whatsappDeliveryStatus:
      d.whatsappDeliveryStatus === 'sent' ||
      d.whatsappDeliveryStatus === 'delivered' ||
      d.whatsappDeliveryStatus === 'read' ||
      d.whatsappDeliveryStatus === 'failed' ||
      d.whatsappDeliveryStatus === 'retry_pending'
        ? d.whatsappDeliveryStatus
        : undefined,
    whatsappDeliveryMode:
      d.whatsappDeliveryMode === 'freeform_image' ||
      d.whatsappDeliveryMode === 'template_image'
        ? d.whatsappDeliveryMode
        : undefined,
    whatsappLastErrorCode:
      typeof d.whatsappLastErrorCode === 'number' ? d.whatsappLastErrorCode : null,
  };
}

function mapPod(id: string, d: DocumentData): FirestorePod {
  return {
    id,
    ownerUid: String(d.ownerUid ?? ''),
    tripId: String(d.tripId ?? ''),
    frontUrl: typeof d.frontUrl === 'string' ? d.frontUrl : undefined,
    backUrl: typeof d.backUrl === 'string' ? d.backUrl : undefined,
    status:
      d.status === 'Confirmed' || d.status === 'Submitted' ? d.status : 'Pending',
    submittedAt: d.submittedAt ?? null,
    confirmedAt: d.confirmedAt ?? null,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
  };
}

function mapCourier(id: string, d: DocumentData): FirestoreCourier {
  return {
    id,
    ownerUid: String(d.ownerUid ?? ''),
    tripId: typeof d.tripId === 'string' ? d.tripId : undefined,
    docketNumber: String(d.docketNumber ?? ''),
    courierName: String(d.courierName ?? ''),
    lrNumbers: Array.isArray(d.lrNumbers)
      ? d.lrNumbers.filter((x): x is string => typeof x === 'string')
      : [],
    destinationBranch:
      typeof d.destinationBranch === 'string' ? d.destinationBranch : undefined,
    slipUrl: typeof d.slipUrl === 'string' ? d.slipUrl : undefined,
    status: (d.status === 'Delivered' || d.status === 'In Transit'
      ? d.status
      : 'Dispatched') as CourierStatus,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
  };
}

function mapPayment(id: string, d: DocumentData): FirestorePayment {
  return {
    id,
    ownerUid: String(d.ownerUid ?? ''),
    tripId: String(d.tripId ?? ''),
    lrNumber: String(d.lrNumber ?? ''),
    amount: typeof d.amount === 'number' ? d.amount : 0,
    utrNumber: String(d.utrNumber ?? ''),
    type: (d.type === 'Final Balance' || d.type === 'Detention'
      ? d.type
      : 'Advance') as PaymentType,
    mode:
      d.mode === 'RTGS' || d.mode === 'IMPS' || d.mode === 'NEFT'
        ? (d.mode as PaymentMode)
        : undefined,
    status: (d.status === 'Verified' ? 'Verified' : 'Processing') as PaymentStatus,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
  };
}

function mapLedger(id: string, d: DocumentData): FirestoreLedgerEntry {
  return {
    id,
    ownerUid: String(d.ownerUid ?? ''),
    tripId: typeof d.tripId === 'string' ? d.tripId : undefined,
    paymentId: typeof d.paymentId === 'string' ? d.paymentId : undefined,
    reference: String(d.reference ?? ''),
    particulars: typeof d.particulars === 'string' ? d.particulars : undefined,
    debit: typeof d.debit === 'number' ? d.debit : 0,
    credit: typeof d.credit === 'number' ? d.credit : 0,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
  };
}

// ============================================================
// User Profile Operations
// ============================================================

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!uid) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return mapUserProfile(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getUserRoleAndStatus(
  uid: string
): Promise<{ role: FirestoreUserRole; status: FirestoreUserStatus } | null> {
  const profile = await getUserProfile(uid);
  if (!profile) return null;
  return { role: profile.role, status: profile.status };
}

export async function ensureInitialAdminProfile(user: User): Promise<UserProfile> {
  if (!isInitialAdminUid(user.uid)) {
    throw new Error('Unauthorized: Only the designated Admin UID can initialize the Admin profile.');
  }
  const path = `users/${INITIAL_ADMIN_UID}`;
  const existing = await getUserProfile(INITIAL_ADMIN_UID);
  if (existing) return existing;

  const payload = {
    name: INITIAL_ADMIN_NAME,
    email: INITIAL_ADMIN_EMAIL,
    role: 'admin' as const,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', INITIAL_ADMIN_UID), payload);
    const created = await getUserProfile(INITIAL_ADMIN_UID);
    return (
      created ?? {
        uid: INITIAL_ADMIN_UID,
        name: INITIAL_ADMIN_NAME,
        email: INITIAL_ADMIN_EMAIL,
        role: 'admin',
        status: 'active',
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPendingOwnerProfile(
  uid: string,
  input: PendingOwnerInput
): Promise<UserProfile> {
  if (!uid || isInitialAdminUid(uid)) {
    throw new Error('Cannot create a pending owner profile for this UID.');
  }
  const path = `users/${uid}`;
  const cleanName = input.name.trim().slice(0, 120);
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 180);
  const cleanCompany = input.companyName?.trim().slice(0, 160);
  const cleanPhone = input.phone?.trim().slice(0, 24);

  const payload: Record<string, unknown> = {
    name: cleanName,
    email: cleanEmail,
    role: 'owner',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanCompany) payload.companyName = cleanCompany;
  if (cleanPhone) payload.phone = cleanPhone;

  try {
    await setDoc(doc(db, 'users', uid), payload);
    return {
      uid,
      name: cleanName,
      email: cleanEmail,
      role: 'owner',
      status: 'pending',
      companyName: cleanCompany,
      phone: cleanPhone,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveUserProfileAfterAuth(user: User): Promise<UserProfile | null> {
  if (isInitialAdminUid(user.uid)) {
    return ensureInitialAdminProfile(user);
  }
  return getUserProfile(user.uid);
}

export async function listAllUserProfiles(maxCount = 200): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(Math.min(Math.max(1, maxCount), 200)));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUserProfile(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listApprovedOwners(maxCount = 200): Promise<UserProfile[]> {
  const profiles = await listAllUserProfiles(maxCount);
  return profiles
    .filter((u) => u.role === 'owner' && u.status === 'active' && !isInitialAdminUid(u.uid))
    .sort((a, b) => {
      const labelA = (a.companyName || a.name || a.email).toLowerCase();
      const labelB = (b.companyName || b.name || b.email).toLowerCase();
      return labelA.localeCompare(labelB);
    });
}

export async function updateOwnerAccountStatus(
  ownerUid: string,
  status: FirestoreUserStatus,
  ownerCode?: string
): Promise<void> {
  if (isInitialAdminUid(ownerUid)) {
    throw new Error('The initial Admin account status cannot be modified here.');
  }
  const path = `users/${ownerUid}`;
  const updates: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (ownerCode && ownerCode.trim()) {
    updates.ownerCode = ownerCode.trim().slice(0, 40);
  }
  try {
    await updateDoc(doc(db, 'users', ownerUid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnProfileFields(
  uid: string,
  isAdminUser: boolean,
  fields: { name?: string; companyName?: string; phone?: string }
): Promise<void> {
  const path = `users/${uid}`;
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof fields.name === 'string' && fields.name.trim()) {
    updates.name = fields.name.trim().slice(0, 120);
  }
  if (!isAdminUser && typeof fields.companyName === 'string') {
    updates.companyName = fields.companyName.trim().slice(0, 160);
  }
  if (typeof fields.phone === 'string') {
    updates.phone = fields.phone.trim().slice(0, 24);
  }
  try {
    await updateDoc(doc(db, 'users', uid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================
// Trips Operations
// ============================================================

export async function listAllTrips(maxCount = 200): Promise<FirestoreTrip[]> {
  try {
    const q = query(collection(db, 'trips'), limit(Math.min(Math.max(1, maxCount), 200)));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapTrip(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'trips');
  }
}

/** Real-time Admin listener so Driver link POD submissions appear automatically without manual refresh. */
export function subscribeAllTrips(
  onTrips: (trips: FirestoreTrip[]) => void,
  onError?: (err: unknown) => void,
  maxCount = 200
): Unsubscribe {
  const q = query(collection(db, 'trips'), limit(Math.min(Math.max(1, maxCount), 200)));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs
        .map((d) => mapTrip(d.id, d.data()))
        .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onTrips(mapped);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function listOwnerTrips(ownerUid: string, maxCount = 100): Promise<FirestoreTrip[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'trips'),
      where('ownerUid', '==', ownerUid),
      limit(Math.min(Math.max(1, maxCount), 100))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapTrip(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'trips');
  }
}

export async function createAdminTrip(input: CreateAdminTripInput): Promise<CreatedTripResult> {
  const path = 'trips';
  const cleanOwnerUid = input.ownerUid.trim();
  const cleanVehicle = input.vehicleNumber.trim().toUpperCase().slice(0, 32);
  const cleanFrom = input.routeFrom.trim().slice(0, 120);
  const cleanTo = input.routeTo.trim().slice(0, 120);
  const financialErr = validateTripFinancials({
    freightAmount: input.freightAmount,
    commissionAmount: input.commissionAmount ?? 0,
    loadingExpenses: input.loadingExpenses ?? 0,
    tdsAmount: input.tdsAmount ?? 0,
    advancePaid: input.advancePaid,
  });
  if (financialErr) {
    throw new Error(financialErr);
  }
  const {
    freightAmount: freight,
    commissionAmount: commission,
    loadingExpenses,
    tdsAmount: tds,
    advancePaid: advance,
    balanceAmount: balance,
  } = calculateTripBalance({
    freightAmount: input.freightAmount,
    commissionAmount: input.commissionAmount ?? 0,
    loadingExpenses: input.loadingExpenses ?? 0,
    tdsAmount: input.tdsAmount ?? 0,
    advancePaid: input.advancePaid,
  });

  if (!cleanOwnerUid || isInitialAdminUid(cleanOwnerUid)) {
    throw new Error('Please select a valid approved Transport Owner.');
  }
  if (!cleanVehicle || !cleanFrom || !cleanTo) {
    throw new Error('Vehicle Number, Trip From, and Trip To are required.');
  }

  const tripRef = generateTripReference();
  const payload = {
    ownerUid: cleanOwnerUid,
    lrNumber: tripRef,
    vehicleNumber: cleanVehicle,
    routeFrom: cleanFrom,
    routeTo: cleanTo,
    freightAmount: freight,
    commissionAmount: commission,
    loadingExpenses,
    tdsAmount: tds,
    advancePaid: advance,
    balanceAmount: balance,
    status: 'In Transit' as const,
    podStatus: 'Pending' as const,
    adminConfirmedPhysicalPod: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, path), payload);

    // Also record the freight debit and deduction/advance credit entries in ledger automatically (best-effort)
    try {
      await addDoc(collection(db, 'ledger'), {
        ownerUid: cleanOwnerUid,
        tripId: docRef.id,
        reference: tripRef,
        particulars: `Trip Freight: ${cleanVehicle} (${cleanFrom} → ${cleanTo})`.slice(0, 240),
        debit: freight,
        credit: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (commission > 0) {
        await addDoc(collection(db, 'ledger'), {
          ownerUid: cleanOwnerUid,
          tripId: docRef.id,
          reference: `${tripRef}-COMM`,
          particulars: `Commission Deduction: ${cleanVehicle}`.slice(0, 240),
          debit: 0,
          credit: commission,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (loadingExpenses > 0) {
        await addDoc(collection(db, 'ledger'), {
          ownerUid: cleanOwnerUid,
          tripId: docRef.id,
          reference: `${tripRef}-LOAD`,
          particulars: `Loading Expenses Deduction: ${cleanVehicle}`.slice(0, 240),
          debit: 0,
          credit: loadingExpenses,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (tds > 0) {
        await addDoc(collection(db, 'ledger'), {
          ownerUid: cleanOwnerUid,
          tripId: docRef.id,
          reference: `${tripRef}-TDS`,
          particulars: `TDS Deduction: ${cleanVehicle}`.slice(0, 240),
          debit: 0,
          credit: tds,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (advance > 0) {
        await addDoc(collection(db, 'ledger'), {
          ownerUid: cleanOwnerUid,
          tripId: docRef.id,
          reference: `${tripRef}-ADV`,
          particulars: `Advance on Trip Creation: ${cleanVehicle}`.slice(0, 240),
          debit: 0,
          credit: advance,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Ledger auto-entry is non-fatal; Admin can add ledger entries manually if needed.
    }

    return {
      id: docRef.id,
      lrNumber: tripRef,
      ownerUid: cleanOwnerUid,
      vehicleNumber: cleanVehicle,
      routeFrom: cleanFrom,
      routeTo: cleanTo,
      freightAmount: freight,
      commissionAmount: commission,
      loadingExpenses,
      tdsAmount: tds,
      advancePaid: advance,
      balanceAmount: balance,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createHistoricalTrip(
  input: CreateHistoricalTripInput
): Promise<CreatedTripResult> {
  const created = await createAdminTrip(input);
  const path = `trips/${created.id}`;
  if (input.podAlreadyReceived) {
    await confirmTripOriginalPod(created.id);
  } else if (input.wasUnloaded) {
    try {
      await updateDoc(doc(db, 'trips', created.id), {
        status: 'Unloaded',
        unloadedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  return created;
}

export async function updateTripByAdmin(
  tripId: string,
  updates: {
    vehicleNumber?: string;
    routeFrom?: string;
    routeTo?: string;
    freightAmount?: number;
    commissionAmount?: number;
    loadingExpenses?: number;
    tdsAmount?: number;
    advancePaid?: number;
    status?: TripStatus;
    podStatus?: Exclude<PodStatus, 'Received'>;
    markUnloaded?: boolean;
  }
): Promise<void> {
  const path = `trips/${tripId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof updates.vehicleNumber === 'string' && updates.vehicleNumber.trim()) {
    payload.vehicleNumber = updates.vehicleNumber.trim().toUpperCase().slice(0, 32);
  }
  if (typeof updates.routeFrom === 'string' && updates.routeFrom.trim()) {
    payload.routeFrom = updates.routeFrom.trim().slice(0, 120);
  }
  if (typeof updates.routeTo === 'string' && updates.routeTo.trim()) {
    payload.routeTo = updates.routeTo.trim().slice(0, 120);
  }
  const hasFinancialUpdate =
    typeof updates.freightAmount === 'number' ||
    typeof updates.commissionAmount === 'number' ||
    typeof updates.loadingExpenses === 'number' ||
    typeof updates.tdsAmount === 'number' ||
    typeof updates.advancePaid === 'number';
  if (hasFinancialUpdate) {
    if (typeof updates.freightAmount !== 'number') {
      throw new Error('Freight Amount is required when updating trip financials.');
    }
    const financialErr = validateTripFinancials({
      freightAmount: updates.freightAmount,
      commissionAmount: updates.commissionAmount ?? 0,
      loadingExpenses: updates.loadingExpenses ?? 0,
      tdsAmount: updates.tdsAmount ?? 0,
      advancePaid: updates.advancePaid ?? 0,
    });
    if (financialErr) {
      throw new Error(financialErr);
    }
    const calc = calculateTripBalance({
      freightAmount: updates.freightAmount,
      commissionAmount: updates.commissionAmount ?? 0,
      loadingExpenses: updates.loadingExpenses ?? 0,
      tdsAmount: updates.tdsAmount ?? 0,
      advancePaid: updates.advancePaid ?? 0,
    });
    payload.freightAmount = calc.freightAmount;
    payload.commissionAmount = calc.commissionAmount;
    payload.loadingExpenses = calc.loadingExpenses;
    payload.tdsAmount = calc.tdsAmount;
    payload.advancePaid = calc.advancePaid;
    payload.balanceAmount = calc.balanceAmount;
  }
  if (updates.status) payload.status = updates.status;
  if (updates.podStatus) payload.podStatus = updates.podStatus;
  if (updates.markUnloaded) {
    payload.status = 'Unloaded';
    payload.unloadedAt = serverTimestamp();
  }
  try {
    await updateDoc(doc(db, 'trips', tripId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function confirmTripOriginalPod(tripId: string): Promise<void> {
  const path = `trips/${tripId}`;
  try {
    await updateDoc(doc(db, 'trips', tripId), {
      podStatus: 'Received',
      status: 'Completed',
      adminConfirmedPhysicalPod: true,
      adminConfirmedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markTripUnloadedByOwner(tripId: string): Promise<void> {
  const path = `trips/${tripId}`;
  try {
    await updateDoc(doc(db, 'trips', tripId), {
      status: 'Unloaded',
      unloadedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================
// PODs Operations
// ============================================================

export async function listAllPods(maxCount = 200): Promise<FirestorePod[]> {
  try {
    const q = query(collection(db, 'pods'), limit(Math.min(Math.max(1, maxCount), 200)));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPod(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'pods');
  }
}

export async function listOwnerPods(ownerUid: string, maxCount = 100): Promise<FirestorePod[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'pods'),
      where('ownerUid', '==', ownerUid),
      limit(Math.min(Math.max(1, maxCount), 100))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPod(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'pods');
  }
}

export async function submitOwnerPodLinks(params: {
  existingPodId?: string;
  ownerUid: string;
  tripId: string;
  frontUrl: string;
  backUrl: string;
}): Promise<string> {
  const front = params.frontUrl.trim();
  const back = params.backUrl.trim();
  if (params.existingPodId) {
    const path = `pods/${params.existingPodId}`;
    try {
      await updateDoc(doc(db, 'pods', params.existingPodId), {
        frontUrl: front,
        backUrl: back,
        status: 'Submitted',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return params.existingPodId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  const path = 'pods';
  try {
    const ref = await addDoc(collection(db, 'pods'), {
      ownerUid: params.ownerUid,
      tripId: params.tripId,
      frontUrl: front,
      backUrl: back,
      status: 'Submitted',
      submittedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function confirmPodRecordByAdmin(params: {
  existingPodId?: string;
  ownerUid: string;
  tripId: string;
}): Promise<void> {
  if (params.existingPodId) {
    const path = `pods/${params.existingPodId}`;
    try {
      await updateDoc(doc(db, 'pods', params.existingPodId), {
        status: 'Confirmed',
        confirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await addDoc(collection(db, 'pods'), {
        ownerUid: params.ownerUid,
        tripId: params.tripId,
        status: 'Confirmed',
        confirmedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'pods');
    }
  }
}

// ============================================================
// Couriers / Dockets Operations
// ============================================================

export async function listAllCouriers(maxCount = 200): Promise<FirestoreCourier[]> {
  try {
    const q = query(collection(db, 'couriers'), limit(Math.min(Math.max(1, maxCount), 200)));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCourier(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'couriers');
  }
}

export async function listOwnerCouriers(
  ownerUid: string,
  maxCount = 100
): Promise<FirestoreCourier[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'couriers'),
      where('ownerUid', '==', ownerUid),
      limit(Math.min(Math.max(1, maxCount), 100))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCourier(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'couriers');
  }
}

export async function createCourierEntry(params: {
  ownerUid: string;
  tripIds: string[];
  lrNumbers: string[];
  courierName: string;
  docketNumber: string;
  destinationBranch?: string;
  slipUrl?: string;
  isAdminAction: boolean;
}): Promise<string> {
  const path = 'couriers';
  const cleanLrs = params.lrNumbers.map((s) => s.trim()).filter(Boolean).slice(0, 50);
  if (cleanLrs.length === 0) {
    throw new Error('Select at least one pending POD trip for this courier docket.');
  }

  const payload: Record<string, unknown> = {
    ownerUid: params.ownerUid.trim(),
    docketNumber: params.docketNumber.trim().toUpperCase().slice(0, 80),
    courierName: params.courierName.trim().slice(0, 120),
    lrNumbers: cleanLrs,
    status: 'Dispatched',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.tripIds.length === 1) {
    payload.tripId = params.tripIds[0];
  }
  if (params.destinationBranch?.trim()) {
    payload.destinationBranch = params.destinationBranch.trim().slice(0, 120);
  }
  if (params.slipUrl?.trim()) {
    payload.slipUrl = params.slipUrl.trim().slice(0, 1024);
  }

  try {
    const ref = await addDoc(collection(db, path), payload);

    // If Admin logged the courier entry, also reflect podStatus: 'In Courier' on unconfirmed trips.
    // Note: Reminders remain ACTIVE until Admin confirms physical receipt!
    if (params.isAdminAction) {
      for (const tid of params.tripIds) {
        try {
          await updateDoc(doc(db, 'trips', tid), {
            podStatus: 'In Courier',
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if trip was already confirmed
        }
      }
    }

    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCourierStatusByAdmin(
  courierId: string,
  status: CourierStatus
): Promise<void> {
  const path = `couriers/${courierId}`;
  try {
    await updateDoc(doc(db, 'couriers', courierId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================
// Payments & Ledger Operations
// ============================================================

export async function listAllPayments(maxCount = 200): Promise<FirestorePayment[]> {
  try {
    const q = query(collection(db, 'payments'), limit(Math.min(Math.max(1, maxCount), 200)));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPayment(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'payments');
  }
}

export async function listOwnerPayments(
  ownerUid: string,
  maxCount = 100
): Promise<FirestorePayment[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'payments'),
      where('ownerUid', '==', ownerUid),
      limit(Math.min(Math.max(1, maxCount), 100))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPayment(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'payments');
  }
}

export async function listAllLedger(maxCount = 200): Promise<FirestoreLedgerEntry[]> {
  try {
    const q = query(collection(db, 'ledger'), limit(Math.min(Math.max(1, maxCount), 200)));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapLedger(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ledger');
  }
}

export async function listOwnerLedger(
  ownerUid: string,
  maxCount = 100
): Promise<FirestoreLedgerEntry[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'ledger'),
      where('ownerUid', '==', ownerUid),
      limit(Math.min(Math.max(1, maxCount), 100))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapLedger(d.id, d.data()))
      .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ledger');
  }
}

export async function recordPaymentAndLedger(params: {
  trip: FirestoreTrip;
  amount: number;
  type: PaymentType;
  mode: PaymentMode;
  utrNumber: string;
  status: PaymentStatus;
  transferDateLabel?: string;
  transferTimeLabel?: string;
  remarks?: string;
}): Promise<string> {
  const { trip, type } = params;
  const amount = Math.round(params.amount * 100) / 100;

  if (type === 'Final Balance' && (!trip.adminConfirmedPhysicalPod || trip.podStatus !== 'Received')) {
    throw new Error(
      'Final Balance payment is blocked until Admin confirms physical receipt of the original POD.'
    );
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const cleanUtr = params.utrNumber.trim().toUpperCase().slice(0, 64);
  if (!cleanUtr) throw new Error('UTR Number is required.');

  // Strictly match firestore.rules payment allowlist (no extra keys like remarks)
  const paymentPayload = {
    ownerUid: trip.ownerUid,
    tripId: trip.id,
    lrNumber: trip.lrNumber,
    amount,
    utrNumber: cleanUtr,
    type,
    mode: params.mode,
    status: params.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  let paymentId: string;
  try {
    const pRef = await addDoc(collection(db, 'payments'), paymentPayload);
    paymentId = pRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'payments');
  }

  // Update paired ledger credit entry with transfer date, time & optional remarks in particulars
  const detailParts = [
    `${type} (${params.mode})`,
    `UTR: ${cleanUtr}`,
    params.transferDateLabel ? `Date: ${params.transferDateLabel}` : '',
    params.transferTimeLabel ? params.transferTimeLabel : '',
    params.remarks?.trim() ? `Note: ${params.remarks.trim()}` : '',
  ].filter(Boolean);

  try {
    await addDoc(collection(db, 'ledger'), {
      ownerUid: trip.ownerUid,
      tripId: trip.id,
      paymentId,
      reference: cleanUtr.slice(0, 80),
      particulars: detailParts.join(' · ').slice(0, 240),
      debit: 0,
      credit: amount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'ledger');
  }

  // Keep trip advancePaid/balanceAmount synced when recording an Advance payment
  if (type === 'Advance') {
    const calc = calculateTripBalance({
      freightAmount: trip.freightAmount,
      commissionAmount: trip.commissionAmount,
      loadingExpenses: trip.loadingExpenses,
      tdsAmount: trip.tdsAmount,
      advancePaid: roundMoney(trip.advancePaid + amount),
    });
    const newBalance = Math.max(0, calc.balanceAmount);
    try {
      await updateDoc(doc(db, 'trips', trip.id), {
        advancePaid: calc.advancePaid,
        balanceAmount: newBalance,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }

  return paymentId;
}

export async function createLedgerEntry(params: {
  ownerUid: string;
  tripId?: string;
  reference: string;
  particulars: string;
  debit: number;
  credit: number;
}): Promise<string> {
  const debit = Math.max(0, Math.round(params.debit * 100) / 100);
  const credit = Math.max(0, Math.round(params.credit * 100) / 100);
  if (debit === 0 && credit === 0) {
    throw new Error('Either Debit or Credit amount must be greater than 0.');
  }
  const payload: Record<string, unknown> = {
    ownerUid: params.ownerUid,
    reference: params.reference.trim().slice(0, 80),
    particulars: params.particulars.trim().slice(0, 240),
    debit,
    credit,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.tripId) payload.tripId = params.tripId;
  try {
    const ref = await addDoc(collection(db, 'ledger'), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'ledger');
  }
}

// ============================================================
// Persistent Notifications History (Optional until rules published)
// ============================================================

const ADMIN_NAV_KEYS = new Set<NavKey>([
  'dashboard',
  'new_trip',
  'trips',
  'trip_details',
  'owners',
  'pod',
  'pod_pending_report',
  'courier',
  'payments',
  'ledger',
  'reports',
  'notifications',
  'settings',
]);

const OWNER_NAV_KEYS = new Set<OwnerNavKey>([
  'dashboard',
  'trips',
  'upload_pod',
  'courier',
  'payments',
  'ledger',
  'notifications',
  'settings',
]);

export async function listUserNotifications(
  uid: string,
  isAdminUser: boolean,
  maxCount = 60
): Promise<{ available: boolean; items: ComputedNotification[] }> {
  if (!uid) return { available: false, items: [] };
  try {
    const q = isAdminUser
      ? query(
          collection(db, 'notifications'),
          where('recipientRole', '==', 'admin'),
          limit(Math.min(Math.max(1, maxCount), 100))
        )
      : query(
          collection(db, 'notifications'),
          where('recipientUid', '==', uid),
          limit(Math.min(Math.max(1, maxCount), 100))
        );
    const snap = await getDocs(q);
    const items: ComputedNotification[] = snap.docs
      .map((d) => {
        const data = d.data();
        const createdTs = data.createdAt as Timestamp | undefined;
        const sortTime = timestampToMillis(createdTs) || 0;
        const rawNav = typeof data.targetNav === 'string' ? data.targetNav : '';
        const rawCategory = typeof data.category === 'string' ? data.category : 'pod_daily';
        const severity: ComputedNotification['severity'] =
          data.severity === 'alert' ||
          data.severity === 'warning' ||
          data.severity === 'success'
            ? data.severity
            : 'info';
        const category: ComputedNotification['category'] =
          rawCategory === 'registration' ||
          rawCategory === 'trip_assigned' ||
          rawCategory === 'trip_unloaded' ||
          rawCategory === 'pod_daily' ||
          rawCategory === 'pod_urgent' ||
          rawCategory === 'pod_submitted' ||
          rawCategory === 'pod_received' ||
          rawCategory === 'courier' ||
          rawCategory === 'payment'
            ? rawCategory
            : 'pod_daily';

        return {
          id: d.id,
          title: typeof data.title === 'string' ? data.title : 'DRC POD Alert',
          description: typeof data.body === 'string' ? data.body : '',
          timeLabel: sortTime ? formatDateTime(createdTs) : 'Recent',
          sortTime,
          severity,
          category,
          read: data.read === true,
          source: 'firestore' as const,
          targetAdminNav:
            isAdminUser && ADMIN_NAV_KEYS.has(rawNav as NavKey)
              ? (rawNav as NavKey)
              : undefined,
          targetOwnerNav:
            !isAdminUser && OWNER_NAV_KEYS.has(rawNav as OwnerNavKey)
              ? (rawNav as OwnerNavKey)
              : undefined,
          tripId: typeof data.tripId === 'string' ? data.tripId : undefined,
          ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
        };
      })
      .sort((a, b) => b.sortTime - a.sortTime);
    return { available: true, items };
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      // Expected until firestore.rules.proposed is reviewed and manually published.
      return { available: false, items: [] };
    }
    return { available: false, items: [] };
  }
}

export async function markFirestoreNotificationRead(notificationId: string): Promise<boolean> {
  if (!notificationId) return false;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      readAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

// Keep legacy field cleanup export unused warning away if needed
export { deleteField };

