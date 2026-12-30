import React, { useState } from 'react';
import {
  Settings,
  User,
  BellRing,
  Building2,
  Smartphone,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { NotificationPreferences } from '../../types';
import { updateOwnProfileFields, type UserProfile } from '../../firebase/firestore';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '../../services/notifications/notificationEngine';
import {
  disableFcmForUser,
  enableFcmForUser,
} from '../../services/notifications/fcmClient';
import { PageHeader } from './PageHeader';
import { PWAInstallButton } from './PWAInstallButton';

interface AccountSettingsViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  prefs: NotificationPreferences;
  onUpdatePrefs: (next: NotificationPreferences) => void;
  onProfileSaved: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({
  profile,
  isAdmin,
  prefs,
  onUpdatePrefs,
  onProfileSaved,
  onToast,
}) => {
  const [name, setName] = useState(profile.name);
  const [companyName, setCompanyName] = useState(profile.companyName || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permission, setPermission] = useState(getBrowserNotificationPermission);
  const [pushBusy, setPushBusy] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) {
      setErrorMsg('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await updateOwnProfileFields(profile.uid, isAdmin, {
        name,
        companyName: isAdmin ? undefined : companyName,
        phone,
      });
      await onProfileSaved();
      onToast('Profile settings saved to Firestore.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleBrowserToggle = async (checked: boolean) => {
    if (checked && permission === 'default') {
      const res = await requestBrowserNotificationPermission();
      setPermission(res);
      if (res !== 'granted') {
        onUpdatePrefs({ ...prefs, browserAlertsEnabled: false });
        return;
      }
    }
    onUpdatePrefs({ ...prefs, browserAlertsEnabled: checked });
    onToast(
      checked ? 'Browser notification alerts enabled.' : 'Browser notification alerts paused.',
      'info'
    );
  };

  const handleEnablePushDevice = async () => {
    setPushBusy(true);
    try {
      const res = await enableFcmForUser(profile.uid);
      setPermission(getBrowserNotificationPermission());
      if (res.ok) {
        onUpdatePrefs({ ...prefs, browserAlertsEnabled: true });
        onToast(res.message, 'success');
      } else {
        onToast(res.message, res.code === 'permission_denied' ? 'warning' : 'info');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePushDevice = async () => {
    setPushBusy(true);
    try {
      await disableFcmForUser(profile.uid);
      onUpdatePrefs({ ...prefs, browserAlertsEnabled: false });
      onToast('Device push token removed.', 'info');
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, notification preferences, company details, and PWA installation."
        icon={Settings}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Profile Form */}
        <section className="lg:col-span-7 card-surface rounded-[18px] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2.5 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
            <User className="w-5 h-5" />
            <h2 className="text-[15px] font-extrabold">Profile Information</h2>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-[#002057] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13.5px]"
              />
            </div>

            {!isAdmin && (
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">
                  Transport Company Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13.5px]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">Email</label>
                <input
                  type="email"
                  readOnly
                  value={profile.email}
                  className="w-full rounded-xl border border-[#DCE5F1] bg-[#F4F7FB] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px] text-[#526581]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#002057] mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full rounded-xl border border-[#CBD7E6] px-3 py-2.5 sm:py-2 text-[16px] sm:text-[13px]"
                />
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] px-5 py-2.5 min-h-[44px] sm:min-h-0 text-[13px] font-extrabold text-white disabled:opacity-70"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save Profile
              </button>
            </div>
          </form>
        </section>

        {/* Right Stack: Notifications + Company Info + PWA */}
        <div className="lg:col-span-5 space-y-4">
          <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center gap-2.5 bg-[#D9E9FC] text-[#002057] px-3.5 py-2.5 rounded-xl">
              <BellRing className="w-5 h-5" />
              <h2 className="text-[15px] font-extrabold">Notification Settings</h2>
            </div>

            <div className="space-y-2.5 text-[13px]">
              <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                <div>
                  <p className="font-bold text-[#002057]">Browser Notifications</p>
                  <p className="text-[11.5px] text-[#526581]">
                    Permission: {permission}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.browserAlertsEnabled && permission === 'granted'}
                  onChange={(e) => void handleBrowserToggle(e.target.checked)}
                  className="w-4 h-4 accent-[#FF7A00] shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                <span className="font-semibold text-[#002057]">Daily POD Pending Reminders</span>
                <input
                  type="checkbox"
                  checked={prefs.dailyPodReminderEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, dailyPodReminderEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#FF7A00] shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                <span className="font-semibold text-[#002057]">10+ Days Urgent Alerts</span>
                <input
                  type="checkbox"
                  checked={prefs.urgent10DayAlertEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, urgent10DayAlertEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#FF7A00] shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                <span className="font-semibold text-[#002057]">Payment & UTR Alerts</span>
                <input
                  type="checkbox"
                  checked={prefs.paymentAlertEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, paymentAlertEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#FF7A00] shrink-0"
                />
              </label>

              <div className="pt-2 border-t border-[#EBF0F7] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[#526581]">
                  Closed-app FCM Web Push
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={() => void handleEnablePushDevice()}
                    className="rounded-xl bg-[#0B65E8] hover:bg-[#0452C8] px-3 py-1.5 text-[11.5px] font-extrabold text-white disabled:opacity-60"
                  >
                    {pushBusy ? 'Working…' : 'Enable Push'}
                  </button>
                  {permission === 'granted' && (
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleDisablePushDevice()}
                      className="rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F8FAFC] px-2.5 py-1.5 text-[11.5px] font-bold text-[#334663] disabled:opacity-60"
                    >
                      Disable
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="card-surface rounded-[18px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#FF7A00]" />
              <h2 className="text-[14.5px] font-extrabold text-[#002057]">
                Company & App Info
              </h2>
            </div>
            <div className="text-xs text-[#526581] space-y-1">
              <p>
                <strong className="text-[#002057]">Application:</strong> DRC POD
              </p>
              <p>
                <strong className="text-[#002057]">Company:</strong> Dimpy Road Carrier Hyderabad
              </p>
              <p className="flex items-center gap-1.5 text-[#0B8F08] font-bold pt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Connected to Firebase project dmp-pod---dimpy-road-carrier
              </p>
            </div>
            <div className="pt-2 border-t border-[#EBF0F7] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#002057]">
                <Smartphone className="w-4 h-4 text-[#0B65E8]" />
                Install Mobile / Desktop PWA
              </div>
              <PWAInstallButton variant="settings" />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
