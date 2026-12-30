import React, { useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Loader2,
  User,
  UserPlus,
  UserCheck,
  Building2,
  Phone,
  LogIn,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';
import loginTruckBg from '../../assets/images/login_truck_desktop_1798620157290.jpg';
import { BrandLogo } from '../common/BrandLogo';
import { signInWithEmail, registerPendingOwner, resetPasswordByEmail } from '../../firebase/auth';
import { getFriendlyAuthError } from '../../firebase/firestoreErrors';
import { useAuth } from '../../context/AuthContext';

type AuthMode = 'login' | 'register' | 'forgot';

const BrandLockup: React.FC<{ mobile?: boolean }> = ({ mobile = false }) => (
  <div className="flex flex-col items-center text-center select-none">
    {/* Circular POD Document Logo — free of truck imagery */}
    <div
      className={`rounded-full bg-white shadow-[0_8px_24px_rgba(0,32,87,0.22)] ring-[4px] ring-[#FF7A00] flex items-center justify-center shrink-0 ${
        mobile ? 'p-[3px]' : 'p-1'
      }`}
    >
      <BrandLogo
        variant="circular"
        className={
          mobile
            ? '!w-[68px] !h-[68px] sm:!w-[78px] sm:!h-[78px] !ring-0 !shadow-none !p-0.5'
            : '!w-[90px] !h-[90px] xl:!w-[100px] xl:!h-[100px] !ring-0 !shadow-none !p-0.5'
        }
      />
    </div>

    {/* "POD Submission" navy banner flanked by orange speed accents */}
    <div className={`flex items-center justify-center ${mobile ? 'mt-2.5 gap-2' : 'mt-3 gap-3'}`}>
      <div className={`hidden sm:flex flex-col items-end ${mobile ? 'gap-1' : 'gap-1.5'}`} aria-hidden="true">
        <span className={`block bg-[#FF7A00] -skew-x-[18deg] rounded-[1px] ${mobile ? 'w-7 h-[3px]' : 'w-12 h-[5px]'}`} />
        <span className={`block bg-[#FF7A00] -skew-x-[18deg] rounded-[1px] ${mobile ? 'w-4 h-[3px]' : 'w-8 h-[4px]'}`} />
      </div>
      <span
        className={`inline-block bg-gradient-to-r from-[#001D4E] via-[#002868] to-[#001D4E] text-white font-extrabold italic tracking-tight shadow-[0_4px_14px_rgba(0,32,87,0.28)] -skew-x-[12deg] rounded-[5px] ${
          mobile
            ? 'px-5 py-1 text-[17px] sm:text-[20px] leading-tight'
            : 'px-8 py-1.5 text-[24px] xl:text-[28px] leading-tight'
        }`}
      >
        <span className="inline-block skew-x-[12deg]">POD Submission</span>
      </span>
      <div className={`hidden sm:flex flex-col items-start ${mobile ? 'gap-1' : 'gap-1.5'}`} aria-hidden="true">
        <span className={`block bg-[#FF7A00] -skew-x-[18deg] rounded-[1px] ${mobile ? 'w-7 h-[3px]' : 'w-12 h-[5px]'}`} />
        <span className={`block bg-[#FF7A00] -skew-x-[18deg] rounded-[1px] ${mobile ? 'w-4 h-[3px]' : 'w-8 h-[4px]'}`} />
      </div>
    </div>

    {/* "Dimpy Road Carrier" — large, bold, professional typography */}
    <h1
      className={`font-extrabold italic tracking-[-0.025em] text-[#001E52] leading-[1.06] ${
        mobile
          ? 'mt-1.5 text-[28px] sm:text-[34px]'
          : 'mt-2 text-[42px] xl:text-[54px]'
      }`}
      style={{
        textShadow: '0 2px 10px rgba(255, 255, 255, 0.85), 0 0 22px rgba(255, 255, 255, 0.65)',
      }}
    >
      Dimpy Road Carrier
    </h1>

    {/* "Hyderabad" orange ribbon flanked by tapered orange lines */}
    <div className={`flex items-center justify-center ${mobile ? 'mt-1 gap-2' : 'mt-1.5 gap-3.5'}`}>
      <span
        aria-hidden="true"
        className={`block rounded-full bg-gradient-to-l from-[#FF7A00] to-transparent ${
          mobile ? 'w-9 sm:w-12 h-[3px]' : 'w-16 xl:w-20 h-[4px]'
        }`}
      />
      <span
        className={`inline-block bg-gradient-to-r from-[#FF6A00] to-[#FF8800] text-white font-extrabold italic tracking-tight shadow-[0_4px_12px_rgba(255,106,0,0.34)] -skew-x-[12deg] rounded-[4px] ${
          mobile
            ? 'px-5 py-0.5 text-[15px] sm:text-[18px] leading-snug'
            : 'px-8 py-0.5 text-[22px] xl:text-[26px] leading-snug'
        }`}
      >
        <span className="inline-block skew-x-[12deg]">Hyderabad</span>
      </span>
      <span
        aria-hidden="true"
        className={`block rounded-full bg-gradient-to-r from-[#FF7A00] to-transparent ${
          mobile ? 'w-9 sm:w-12 h-[3px]' : 'w-16 xl:w-20 h-[4px]'
        }`}
      />
    </div>
  </div>
);

export const LoginScreen: React.FC = () => {
  const { setSessionProfile } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setResetSent(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSent(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const result = await signInWithEmail(email, password);
        setSessionProfile(result.user, result.profile);
      } else if (mode === 'register') {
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
      } else {
        if (!email.trim()) {
          setError('Please enter your registered email address.');
          setSubmitting(false);
          return;
        }
        await resetPasswordByEmail(email);
        setResetSent(
          `Password reset link sent to ${email.trim()}. Please check your inbox and spam folder.`
        );
      }
    } catch (err) {
      setError(getFriendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const headerTitle =
    mode === 'login'
      ? 'Sign In'
      : mode === 'register'
        ? 'Register Owner'
        : 'Reset Password';

  const headerSubtitle =
    mode === 'login'
      ? 'Admin & Transport Owner Access'
      : mode === 'register'
        ? 'New accounts require Admin approval'
        : 'Password Recovery';

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip flex flex-col justify-between bg-gradient-to-b from-[#1E7BE0] via-[#7CC0F7] to-[#FFE2C2]">
      {/* Desktop Full-Bleed Sunset Highway Truck Backdrop */}
      <div className="hidden lg:block fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <img
          src={loginTruckBg}
          alt="Dimpy Road Carrier highway freight truck at sunset"
          className="w-full h-full object-cover object-[28%_bottom]"
        />
        {/* Soft upper sky lift for crisp dark-navy headline legibility */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-white/40 via-white/10 to-transparent"
        />
      </div>

      {/* Mobile Upper Sky Glow */}
      <div
        aria-hidden="true"
        className="lg:hidden fixed inset-0 pointer-events-none z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 22%, rgba(255,255,255,0.68) 0%, rgba(169,216,255,0.28) 48%, rgba(255,204,158,0.45) 100%)',
        }}
      />

      {/* Top-Left Navy & Orange Curved Corner Accent (matches mockup) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 220"
        fill="none"
        className="fixed top-0 left-0 w-[135px] sm:w-[190px] lg:w-[270px] xl:w-[320px] h-auto pointer-events-none z-10"
      >
        <path d="M0 0H265C168 38 78 108 0 212V0Z" fill="#FF7A00" />
        <path d="M0 0H228C136 36 58 98 0 184V0Z" fill="#002057" />
        <path d="M0 0H218C128 34 52 94 0 176V0Z" fill="url(#topNavyCurve)" />
        <defs>
          <linearGradient id="topNavyCurve" x1="0" y1="0" x2="220" y2="176" gradientUnits="userSpaceOnUse">
            <stop stopColor="#001B4A" />
            <stop offset="1" stopColor="#002D72" />
          </linearGradient>
        </defs>
      </svg>

      {/* Main Content Container */}
      <main className="relative z-20 flex-1 flex flex-col w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-14 pt-safe">
        {/* Top Centered Branding */}
        <header className="pt-4 sm:pt-6 lg:pt-5 xl:pt-6 flex flex-col items-center">
          <div className="lg:hidden">
            <BrandLockup mobile />
          </div>
          <div className="hidden lg:block">
            <BrandLockup />
          </div>
        </header>

        {/* Auth Card Placement: centered on mobile, balanced right side on desktop leaving truck fully visible */}
        <div className="flex-1 flex items-start lg:items-center justify-center lg:justify-end pt-4 pb-5 sm:pt-5 sm:pb-6 lg:pt-3 lg:pb-12 xl:pr-10">
          <div className="w-full max-w-[430px] sm:max-w-[450px] lg:max-w-[460px] bg-white/[0.97] backdrop-blur-sm rounded-[26px] lg:rounded-[30px] p-5 sm:p-7 lg:px-8 lg:py-7 shadow-[0_22px_55px_rgba(0,27,74,0.28)] border border-white">
            {/* Card Header */}
            <div className="flex flex-col items-center text-center">
              <div className="flex items-center justify-center gap-2.5">
                <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-[#FF8B00] to-[#F26100] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(255,122,0,0.34)] shrink-0">
                  {mode === 'login' ? (
                    <UserCheck className="w-5 h-5" />
                  ) : mode === 'register' ? (
                    <UserPlus className="w-5 h-5" />
                  ) : (
                    <KeyRound className="w-5 h-5" />
                  )}
                </span>
                <h2 className="text-[24px] sm:text-[28px] font-extrabold text-[#002057] tracking-tight leading-none">
                  {headerTitle}
                </h2>
              </div>

              {/* Tapered orange hairline subtitle */}
              <div className="mt-2 flex items-center justify-center gap-2.5 w-full">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-7 sm:w-9 rounded-full bg-gradient-to-l from-[#FF7A00] to-transparent"
                />
                <p className="text-[12.5px] sm:text-[13.5px] font-bold text-[#0B2D63] tracking-tight whitespace-nowrap">
                  {headerSubtitle}
                </p>
                <span
                  aria-hidden="true"
                  className="h-[2px] w-7 sm:w-9 rounded-full bg-gradient-to-r from-[#FF7A00] to-transparent"
                />
              </div>
            </div>

            {/* Segmented Mode Switcher */}
            {mode !== 'forgot' && (
              <div className="mt-4 sm:mt-5 grid grid-cols-2 gap-1 p-1 rounded-full bg-[#EDF3FB] border border-[#DCE6F5]">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-[42px] px-2 sm:px-3 rounded-full text-[12.5px] sm:text-[13.5px] font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-gradient-to-r from-[#001D4E] to-[#003178] text-white shadow-[0_4px_12px_rgba(0,32,87,0.28)]'
                      : 'text-[#002057] hover:bg-white/70'
                  }`}
                >
                  <User className="w-4 h-4 shrink-0" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`min-h-[42px] px-2 sm:px-3 rounded-full text-[12.5px] sm:text-[13.5px] font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-gradient-to-r from-[#001D4E] to-[#003178] text-white shadow-[0_4px_12px_rgba(0,32,87,0.28)]'
                      : 'text-[#002057] hover:bg-white/70'
                  }`}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>Register Owner</span>
                </button>
              </div>
            )}

            {/* Status Banners */}
            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-semibold text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {resetSent && (
              <div
                role="status"
                className="mt-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-semibold text-[#065F46]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{resetSent}</span>
              </div>
            )}

            {/* Auth Form */}
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {mode === 'register' && (
                <>
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-[13px] font-extrabold text-[#002057] mb-1"
                    >
                      Full Name <span className="text-[#D91E18]">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#002057]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-name"
                        type="text"
                        required
                        maxLength={120}
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Enter owner name"
                        className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-4 py-2 text-sm text-[#0B1F3A] placeholder:text-[#64748B] focus:bg-white focus:border-[#0B65E8] focus:outline-none transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-company"
                        className="block text-[13px] font-extrabold text-[#002057] mb-1"
                      >
                        Company Name
                      </label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-[#002057]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-company"
                          type="text"
                          maxLength={160}
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Transport company"
                          className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-3 py-2 text-sm text-[#0B1F3A] placeholder:text-[#64748B] focus:bg-white focus:border-[#0B65E8] focus:outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-phone"
                        className="block text-[13px] font-extrabold text-[#002057] mb-1"
                      >
                        Mobile Number
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#002057]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-phone"
                          type="tel"
                          maxLength={24}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98XXX XXXXX"
                          className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] pl-10 pr-3 py-2 text-sm text-[#0B1F3A] placeholder:text-[#64748B] focus:bg-white focus:border-[#0B65E8] focus:outline-none transition-colors"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-[13px] font-extrabold text-[#002057] mb-1"
                >
                  Email Address <span className="text-[#D91E18]">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#002057]/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full min-h-[46px] rounded-xl border border-[#B9CAE0] bg-white pl-10 pr-4 py-2.5 text-sm text-[#0B1F3A] placeholder:text-[#64748B] focus:border-[#0B65E8] focus:outline-none transition-colors"
                  />
                </div>
              </div>

              {mode !== 'forgot' && (
                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-[13px] font-extrabold text-[#002057] mb-1"
                  >
                    Password <span className="text-[#D91E18]">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#002057]/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full min-h-[46px] rounded-xl border border-[#B9CAE0] bg-white pl-10 pr-12 py-2.5 text-sm text-[#0B1F3A] placeholder:text-[#64748B] focus:border-[#0B65E8] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#002057]/75 hover:text-[#002057] transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'login' && (
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-[13px] font-extrabold text-[#0044B8] hover:text-[#002057] transition-colors"
                  >
                    Forgot Password?
                  </button>
                </div>
              )}

              {mode === 'register' && (
                <p className="text-[11.5px] text-[#526581] leading-snug pt-0.5">
                  Account access remains locked until approved by Admin.
                </p>
              )}

              {mode === 'forgot' && (
                <p className="text-[12.5px] text-[#526581] leading-relaxed">
                  Enter your registered email address and we will send you a Firebase password reset link.
                </p>
              )}

              {/* Prominent Primary Orange CTA */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] py-3 px-5 rounded-xl bg-gradient-to-r from-[#FF8400] via-[#FF7300] to-[#F25D00] hover:from-[#F27900] hover:to-[#DC5300] disabled:opacity-60 text-white text-[17px] font-extrabold shadow-[0_8px_22px_rgba(242,93,0,0.38)] transition-all flex items-center justify-center gap-2.5 active:scale-[0.99]"
              >
                {submitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : mode === 'login' ? (
                  <LogIn className="w-5 h-5" />
                ) : mode === 'register' ? (
                  <UserPlus className="w-5 h-5" />
                ) : (
                  <Mail className="w-5 h-5" />
                )}
                <span>
                  {mode === 'login'
                    ? submitting
                      ? 'Signing In...'
                      : 'Sign In'
                    : mode === 'register'
                      ? submitting
                        ? 'Registering...'
                        : 'Register Owner'
                      : submitting
                        ? 'Sending Link...'
                        : 'Send Reset Link'}
                </span>
              </button>

              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full min-h-[42px] pt-1 flex items-center justify-center gap-1.5 text-[13px] font-bold text-[#002057] hover:text-[#FF7A00] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Sign In</span>
                </button>
              )}
            </form>
          </div>
        </div>
      </main>

      {/* Mobile Compact Truck Highway Banner */}
      <div className="lg:hidden relative z-10 w-full mt-auto overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#FFE2C2] to-transparent z-10 pointer-events-none"
        />
        <img
          src={loginTruckBg}
          alt="Dimpy Road Carrier freight truck"
          className="w-full h-[196px] sm:h-[235px] object-cover object-[42%_58%] block"
        />
      </div>

      {/* Bottom Sweeping Navy & Orange Curve (Desktop + Mobile) */}
      <div
        aria-hidden="true"
        className="relative -mt-7 sm:-mt-9 lg:mt-0 lg:fixed bottom-0 inset-x-0 z-20 pointer-events-none overflow-hidden leading-none"
      >
        <svg
          viewBox="0 0 1440 72"
          preserveAspectRatio="none"
          className="block w-full h-[28px] sm:h-[38px] lg:h-[54px] xl:h-[64px]"
        >
          <path d="M0 10C390 74 1030 76 1440 16V72H0V10Z" fill="#FF7A00" />
          <path d="M0 24C390 84 1030 86 1440 28V72H0V24Z" fill="#002057" />
        </svg>
      </div>
    </div>
  );
};
