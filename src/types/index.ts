import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'owner';

export type NavKey =
  | 'dashboard'
  | 'new_trip'
  | 'trips'
  | 'trip_details'
  | 'owners'
  | 'pod'
  | 'pod_pending_report'
  | 'courier'
  | 'payments'
  | 'ledger'
  | 'reports'
  | 'notifications'
  | 'settings';

export type OwnerNavKey =
  | 'dashboard'
  | 'trips'
  | 'upload_pod'
  | 'courier'
  | 'payments'
  | 'ledger'
  | 'notifications'
  | 'settings';

export type MasterTab = 'vehicles' | 'drivers' | 'routes' | 'consignors' | 'branches';

export type DateRangeKey = 'all' | 'this_month' | 'last30' | 'last90' | 'y2027';

export type TripStatus = 'In Transit' | 'Unloaded' | 'Completed';
export type PodStatus = 'Pending' | 'Overdue 10+' | 'In Courier' | 'Received';
export type PaymentType = 'Advance' | 'Final Balance' | 'Detention';
export type PaymentMode = 'NEFT' | 'RTGS' | 'IMPS';
export type PaymentStatus = 'Processing' | 'Verified';
export type CourierStatus = 'Dispatched' | 'In Transit' | 'Delivered';

export interface FirestoreTrip {
  id: string;
  ownerUid: string;
  lrNumber: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  freightAmount: number;
  commissionAmount: number;
  loadingExpenses: number;
  tdsAmount: number;
  advancePaid: number;
  balanceAmount: number;
  status: TripStatus;
  podStatus: PodStatus;
  adminConfirmedPhysicalPod: boolean;
  unloadedAt?: Timestamp | null;
  adminConfirmedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  // Driver link digital submission metadata (separate from immutable physical POD confirmation)
  podSubmissionStatus?: 'Submitted';
  podSubmittedBy?: 'Driver' | 'Staff' | 'Owner';
  podSubmittedAt?: Timestamp | null;
  podSubmissionChannel?: string;
  hasDocketPhoto?: boolean;
  whatsappDeliveryStatus?: 'sent' | 'delivered' | 'read' | 'failed' | 'retry_pending';
  whatsappDeliveryMode?: 'freeform_image' | 'template_image';
  whatsappLastErrorCode?: number | null;
}

export interface FirestorePod {
  id: string;
  ownerUid: string;
  tripId: string;
  frontUrl?: string;
  backUrl?: string;
  status: 'Pending' | 'Submitted' | 'Confirmed';
  submittedAt?: Timestamp | null;
  confirmedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FirestoreCourier {
  id: string;
  ownerUid: string;
  tripId?: string;
  docketNumber: string;
  courierName: string;
  lrNumbers: string[];
  destinationBranch?: string;
  slipUrl?: string;
  status: CourierStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FirestorePayment {
  id: string;
  ownerUid: string;
  tripId: string;
  lrNumber: string;
  amount: number;
  utrNumber: string;
  type: PaymentType;
  mode?: PaymentMode;
  status: PaymentStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FirestoreLedgerEntry {
  id: string;
  ownerUid: string;
  tripId?: string;
  paymentId?: string;
  reference: string;
  particulars?: string;
  debit: number;
  credit: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ComputedNotification {
  id: string;
  title: string;
  description: string;
  timeLabel: string;
  sortTime: number;
  severity: 'alert' | 'warning' | 'info' | 'success';
  category:
    | 'registration'
    | 'trip_assigned'
    | 'trip_unloaded'
    | 'pod_daily'
    | 'pod_urgent'
    | 'pod_submitted'
    | 'pod_received'
    | 'courier'
    | 'payment';
  read: boolean;
  source?: 'live' | 'firestore';
  targetAdminNav?: NavKey;
  targetOwnerNav?: OwnerNavKey;
  tripId?: string;
  ownerUid?: string;
}

export interface OwnerAggregatedStats {
  ownerUid: string;
  displayName: string;
  ownerCode: string;
  email: string;
  phone: string;
  status: 'active' | 'pending' | 'suspended';
  totalTrips: number;
  podReceived: number;
  podPending: number;
  overdue10: number;
  totalFreight: number;
  totalAdvance: number;
  totalFinalPaid: number;
  totalDeductions: number;
  balanceAmount: number;
}

export interface NotificationPreferences {
  browserAlertsEnabled: boolean;
  dailyPodReminderEnabled: boolean;
  urgent10DayAlertEnabled: boolean;
  paymentAlertEnabled: boolean;
}
