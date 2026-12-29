import React, { useState } from 'react';
import { Clock, ShieldAlert, RefreshCw, LogOut, AlertCircle } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import type { UserProfile } from '../../firebase/firestore';

interface PendingApprovalScreenProps {
  email: string;
  uid: string;
  profile: UserProfile | null;
  error: string | null;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const PendingApprovalScreen: React.FC<PendingApprovalScreenProps> = ({
  email,
  uid,
  profile,
  error,
  onRefresh,
  onLogout,
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const isSuspended = profile?.status === 'suspended';

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EEF3FA] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md card-surface rounded-[22px] p-6 sm:p-8 text-center space-y-5">
        <div className="flex justify-center">
          <BrandLogo compact className="w-16 h-16 rounded-2xl p-1.5" />
        </div>

        <div
          className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
            isSuspended || error
              ? 'bg-[#FEF2F2] text-[#D91E18]'
              : 'bg-[#FFF3E5] text-[#FF7A00]'
          }`}
        >
          {isSuspended || error ? (
            <ShieldAlert className="w-7 h-7" />
          ) : (
            <Clock className="w-7 h-7" />
          )}
        </div>

        <div>
          <h1 className="text-xl font-extrabold text-[#002057]">
            {error
              ? 'Profile Access Required'
              : isSuspended
                ? 'Account Suspended'
                : 'Awaiting Admin Approval'}
          </h1>
          <p className="mt-2 text-sm text-[#526581] leading-relaxed">
            {error
              ? error
              : isSuspended
                ? 'Your Transport Owner account is currently suspended. Contact Dimpy Road Carrier admin to restore access.'
                : 'Your Transport Owner registration has been received. Access to trips, PODs, payments, and ledgers unlocks once Admin activates your account.'}
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#B91C1C] flex items-start gap-2 text-left">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Publish the prepared Firestore Security Rules in Firebase Console and ensure your user profile exists under <span className="font-mono">users/{uid}</span>.
            </span>
          </div>
        )}

        <div className="rounded-xl bg-[#F5F8FD] border border-[#E2E9F3] p-3.5 text-left text-xs space-y-1.5">
          <div className="flex justify-between gap-3">
            <span className="text-[#526581]">Name</span>
            <span className="font-bold text-[#002057] truncate">
              {profile?.name || 'Registered User'}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#526581]">Email</span>
            <span className="font-medium text-[#0B1F3A] truncate">{email}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#526581]">Role · Status</span>
            <span className="font-bold text-[#002057]">
              {profile?.role ?? 'owner'} ·{' '}
              <span className={isSuspended ? 'text-[#D91E18]' : 'text-[#E66A00]'}>
                {profile?.status ?? 'pending'}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#002057] hover:bg-[#062f75] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="py-2.5 px-4 rounded-xl border border-[#CBD7E6] hover:bg-[#F3F7FD] text-[#0B1F3A] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
