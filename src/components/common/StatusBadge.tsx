import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Package,
  Truck,
  ShieldAlert,
} from 'lucide-react';
import type { CourierStatus, PaymentStatus, PodStatus, TripStatus } from '../../types';

export const PodStatusBadge: React.FC<{
  status: PodStatus;
  pendingDays?: number;
}> = ({ status, pendingDays }) => {
  if (status === 'Received') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7E8] px-2.5 py-1 text-[11.5px] font-bold text-[#0B8F08] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Received
      </span>
    );
  }
  if (status === 'Overdue 10+') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FDEAEA] px-2.5 py-1 text-[11.5px] font-bold text-[#D91E18] whitespace-nowrap tabular-nums">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        10+ Days{pendingDays && pendingDays > 0 ? ` (${pendingDays}d)` : ''}
      </span>
    );
  }
  if (status === 'In Courier') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F1FE] px-2.5 py-1 text-[11.5px] font-bold text-[#0B65E8] whitespace-nowrap">
        <Package className="w-3.5 h-3.5 shrink-0" />
        In Courier
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF2E2] px-2.5 py-1 text-[11.5px] font-bold text-[#E66A00] whitespace-nowrap tabular-nums">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      Pending{pendingDays && pendingDays > 0 ? ` (${pendingDays}d)` : ''}
    </span>
  );
};

export const TripStatusBadge: React.FC<{ status: TripStatus }> = ({ status }) => {
  if (status === 'Completed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7E8] px-2.5 py-1 text-[11.5px] font-bold text-[#0B8F08] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Completed
      </span>
    );
  }
  if (status === 'Unloaded') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F1FE] px-2.5 py-1 text-[11.5px] font-bold text-[#0B65E8] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Unloaded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF3FA] px-2.5 py-1 text-[11.5px] font-bold text-[#002057] whitespace-nowrap">
      <Truck className="w-3.5 h-3.5 shrink-0" />
      In Transit
    </span>
  );
};

export const AccountStatusBadge: React.FC<{
  status: 'active' | 'pending' | 'suspended';
}> = ({ status }) => {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7E8] px-2.5 py-1 text-[11.5px] font-bold text-[#0B8F08] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Active
      </span>
    );
  }
  if (status === 'suspended') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FDEAEA] px-2.5 py-1 text-[11.5px] font-bold text-[#D91E18] whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        Suspended
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF2E2] px-2.5 py-1 text-[11.5px] font-bold text-[#E66A00] whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      Pending
    </span>
  );
};

export const CourierStatusBadge: React.FC<{ status: CourierStatus }> = ({ status }) => {
  const cls =
    status === 'Delivered'
      ? 'bg-[#E8F7E8] text-[#0B8F08]'
      : status === 'In Transit'
        ? 'bg-[#E8F1FE] text-[#0B65E8]'
        : 'bg-[#FFF2E2] text-[#E66A00]';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
};

export const PaymentStatusBadge: React.FC<{ status: PaymentStatus }> = ({ status }) => {
  const cls =
    status === 'Verified'
      ? 'bg-[#E8F7E8] text-[#0B8F08]'
      : 'bg-[#FFF2E2] text-[#E66A00]';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
};
