import React, { useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  User,
  Building2,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { signInWithEmail, registerPendingOwner } from '../../firebase/auth';
import { getFriendlyAuthError } from '../../firebase/firestoreErrors';
import { useAuth } from '../../context/AuthContext';

export const LoginScreen: React.FC = () => {
  const { setSessionProfile } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const result = await signInWithEmail(email, password);
        setSessionProfile(result.user, result.profile);
      } else {
        if (!ownerName.trim()) {
          setError('Please enter your full name.');
          setSubmitting(false);
          return;
        }
        const result = await registerPendingOwner({
          name: ownerName,
          companyName,
          phone,
          email,
          password,
        });
        setSessionProfile(result.user, result.profile);
      }
    } catch (err) {
      setError(getFriendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#EEF3FA]">
      {/* Left Brand Panel (Desktop) */}
      <div
        className="hidden lg:flex lg:w-[44%] xl:w-[42%] text-white flex-col justify-between p-10 xl:p-14 relative overflow-hidden"
        style={{
          background: 'linear-gradient(160deg, #022663 0%, #001B4A 58%, #00102B 100%)',
        }}
      >
        <div>
          <div className="flex items-center gap-4">
            <BrandLogo compact className="w-14 h-14 rounded-2xl p-1" />
            <div>
              <p className="text-2xl font-extrabold italic tracking-tight leading-none">
                <span className="text-white">DMP </span>
                <span className="text-[#FF7A00]">POD</span>
              </p>
              <p className="text-sm font-semibold italic text-white/80 mt-1">
                Dimpy Road Carrier
              </p>
            </div>
          </div>

          <h1 className="mt-12 text-3xl xl:text-[36px] font-extrabold leading-tight tracking-tight text-balance">
            Transport Management &amp; POD Tracking Portal
          </h1>
          <p className="mt-4 text-[15px] text-white/80 leading-relaxed max-w-md">
            Track consignments, confirm unloading, verify original Proof of Delivery receipts, and monitor owner payments and ledgers from one unified workspace.
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden border border-white/15 bg-white/5">
            <img
              src="/owner-truck-banner.png"
              alt="Dimpy Road Carrier highway freight truck"
              referrerPolicy="no-referrer"
              className="w-full h-36 object-cover object-right opacity-95"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-white/70">
            <ShieldCheck className="w-4 h-4 text-[#FF7A00] shrink-0" />
            <span>Protected by Firebase Authentication and role-based Firestore rules.</span>
          </div>
        </div>
      </div>

      {/* Right Login / Register Form Panel */}
      <div className="flex-1 flex flex-col justify-center items-center px-4 py-8 sm:px-8">
        <div className="w-full max-w-[440px]">
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex flex-col items-center text-center mb-6">
            <BrandLogo className="w-[104px] h-[90px] rounded-[20px] p-1" />
            <h1 className="mt-3 text-xl font-extrabold italic tracking-tight text-[#002057]">
              DMP <span className="text-[#D91E18]">POD</span>
            </h1>
            <p className="text-xs font-semibold italic text-[#526581]">
              Dimpy Road Carrier
            </p>
          </div>

          <div className="card-surface rounded-[22px] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="text-[22px] font-extrabold text-[#002057] tracking-tight">
                  {mode === 'login' ? 'Sign In' : 'Owner Registration'}
                </h2>
                <p className="text-[13px] text-[#526581] mt-0.5">
                  {mode === 'login'
                    ? 'Admin & Transport Owner access'
                    : 'New accounts require Admin approval'}
                </p>
              </div>
              <PWAInstallButton variant="header" />
            </div>

            {/* Mode Switcher Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#EEF3FA] rounded-xl mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-[#002057] shadow-xs'
                    : 'text-[#526581] hover:text-[#002057]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-[#002057] shadow-xs'
                    : 'text-[#526581] hover:text-[#002057]'
                }`}
              >
                Register Owner
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-medium text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-xs font-bold text-[#002057] mb-1.5"
                    >
                      Full Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-name"
                        type="text"
                        required
                        maxLength={120}
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Enter owner name"
                        className="w-full rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-4 py-2.5 text-sm text-[#0B1F3A] focus:bg-white focus:border-[#0B65E8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-company"
                      className="block text-xs font-bold text-[#002057] mb-1.5"
                    >
                      Transport Company Name
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-company"
                        type="text"
                        maxLength={160}
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Balaji Goods Carrier"
                        className="w-full rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-4 py-2.5 text-sm text-[#0B1F3A] focus:bg-white focus:border-[#0B65E8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-xs font-bold text-[#002057] mb-1.5"
                    >
                      Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-phone"
                        type="tel"
                        maxLength={24}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98XXX XXXXX"
                        className="w-full rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-4 py-2.5 text-sm text-[#0B1F3A] focus:bg-white focus:border-[#0B65E8] focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-bold text-[#002057] mb-1.5"
                >
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-4 py-2.5 text-sm text-[#0B1F3A] focus:bg-white focus:border-[#0B65E8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-bold text-[#002057] mb-1.5"
                >
                  Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-11 py-2.5 text-sm text-[#0B1F3A] focus:bg-white focus:border-[#0B65E8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#002057]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <p className="text-[11.5px] text-[#526581] leading-snug">
                  New registrations are created with <strong>owner</strong> role and{' '}
                  <strong>pending</strong> status. Trips, PODs, payments, and ledger access stay locked until approved by Admin.
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl bg-[#FF7A00] hover:bg-[#E06800] disabled:opacity-60 text-white text-sm font-extrabold shadow-[0_4px_14px_rgba(255,122,0,0.34)] transition-colors flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {mode === 'login'
                    ? submitting
                      ? 'Signing in...'
                      : 'Sign In'
                    : submitting
                      ? 'Creating account...'
                      : 'Submit Owner Registration'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
