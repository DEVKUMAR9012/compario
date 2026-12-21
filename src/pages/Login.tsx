import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useReducedMotion, useMotionValue, useSpring, useTransform, motion } from 'framer-motion';
import { extractApiError } from '../lib/api';
import { getAuthErrorMessage } from '../lib/authError';
import { requestGoogleAccessToken } from '../lib/googleAuth';
import { BODY, PANEL_BG, PANEL_T, DISPLAY } from './login/loginTheme';
import { LoginNetworkHero } from './login/LoginNetworkHero';
import Logo from '../components/Logo';
import { Field, GoogleIcon } from './login/LoginField';
import { EyeOff, Eye, Loader2 } from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════════════
   CONSTANTS
═══════════════════════════════════════════════════════════════════════ */
type Focus = 'none' | 'email' | 'password';

type Phase = 'idle' | 'loading';

type Mode = 'signin' | 'signup' | 'verify' | 'forgot';

type ForgotStep = 'request' | 'reset';

function useIsDesktop() {
  const q = '(min-width: 768px)';
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setV(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return v;
}

export default function Login() {
  const navigate = useNavigate();
  const {
    user,
    loading: authLoading,
    login,
    requestRegistration,
    register,
    cancelAutoSignIn,
    loginWithGoogleToken,
    getAuthConfig,
    requestPasswordReset,
    resetPassword,
  } = useAuth();
  const reduce = !!useReducedMotion();
  const isDesktop = useIsDesktop();
  const containerRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  const [mode, setMode] = useState<Mode>('signin');
  const [forgotStep, setForgotStep] = useState<ForgotStep>('request');
  const [focus, setFocus] = useState<Focus>('none');
  const [phase, setPhase] = useState<Phase>('idle');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [accountExists, setAccountExists] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const verifyingSignup = mode === 'verify';

  useEffect(() => {
    if (!verifyingSignup || resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn(seconds => seconds - 1), 1000);
    return () => window.clearTimeout(id);
  }, [verifyingSignup, resendIn]);

  const loading = phase === 'loading';
  const busy = loading || googleLoading || sendingCode;
  // "Charged" = password field active, or both fields filled → green burst
  const charged = !loading && (focus === 'password' || (email.length > 0 && password.length > 0));
  const compress = charged ? 0.86 : focus === 'email' ? 0.94 : 1;

  /* ── Pointer: spotlight + parallax ── */
  const rawX = useMotionValue(0.5);
  const rawY = useMotionValue(0.5);
  const springX = useSpring(rawX, { stiffness: 55, damping: 20 });
  const springY = useSpring(rawY, { stiffness: 55, damping: 20 });
  const px = useTransform(springX, (v) => (v - 0.5) * 2);
  const py = useTransform(springY, (v) => (v - 0.5) * 2);
  const spotlight = useTransform(
    [springX, springY],
    ([x, y]: number[]) =>
      `radial-gradient(720px circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,0.65) 0%, transparent 62%)`
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const r = containerRef.current?.getBoundingClientRect();
      if (!r) return;
      rawX.set((e.clientX - r.left) / r.width);
      rawY.set((e.clientY - r.top) / r.height);
    },
    [rawX, rawY]
  );

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  // Redirect already-authenticated visitors away from /login
  useEffect(() => {
    if (!authLoading && user && phase === 'idle' && !googleLoading) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, phase, googleLoading, navigate]);

  const finishAndNavigate = (startedAt: number) => {
    const remaining = reduce ? 0 : Math.max(0, 850 - (Date.now() - startedAt));
    timer.current = window.setTimeout(() => navigate('/', { replace: true }), remaining);
  };

  const switchMode = (nextMode: Mode) => {
    if (busy) return;
    cancelAutoSignIn();
    setMode(nextMode);
    setAccountExists(false);
    setShowPw(false);
    setResendIn(0);
    setForgotStep('request');
    setError('');
    setNotice('');
    setPassword('');
    setOtp('');
    setFocus('none');
  };

  const sendSignupCode = async () => {
    if (busy || resendIn > 0) return;
    setSendingCode(true);
    setAccountExists(false);
    setError('');
    setNotice('');
    try {
      await requestRegistration(name.trim(), email.trim());
      if (verifyingSignup) setNotice('A new code was sent. Use the latest email.');
      setMode('verify');
      setShowPw(false);
      setOtp('');
      setResendIn(30);
    } catch (err) {
      const failure = extractApiError(err, 'Could not send a verification code.');
      setAccountExists(failure.code === 'ACCOUNT_EXISTS');
      setError(failure.message);
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Please enter your email address.');
      return;
    }

    setError('');
    setNotice('');

    if (mode === 'forgot') {
      if (forgotStep === 'request') {
        setGoogleLoading(true);
        try {
          const msg = await requestPasswordReset(cleanEmail);
          setNotice(msg);
          setForgotStep('reset');
        } catch (err) {
          setError(getAuthErrorMessage(err, 'Could not send reset code.'));
        } finally {
          setGoogleLoading(false);
        }
        return;
      }

      if (otp.trim().length !== 6) {
        setError('Please enter the 6-digit verification code.');
        return;
      }
      if (password.length < 6) {
        setError('New password must be at least 6 characters.');
        return;
      }

      const startedAt = Date.now();
      setPhase('loading');
      setFocus('none');
      try {
        await resetPassword(cleanEmail, otp.trim(), password);
        finishAndNavigate(startedAt);
      } catch (err) {
        setPhase('idle');
        setError(getAuthErrorMessage(err, 'Could not reset password.'));
      }
      return;
    }

    if (mode === 'signup') {
      if (password.length < 6 || password.length > 128) {
        setError('Password must be between 6 and 128 characters.');
        return;
      }
      await sendSignupCode();
      return;
    }
    if (verifyingSignup && otp.length !== 6) {
      setError('Enter the 6-digit verification code.');
      return;
    }

    const startedAt = Date.now();
    setPhase('loading');
    setFocus('none');

    try {
      if (verifyingSignup) {
        await register(name.trim(), cleanEmail, password, otp);
      } else {
        await login(cleanEmail, password);
      }
      finishAndNavigate(startedAt);
    } catch (err) {
      setPhase('idle');
      setError(getAuthErrorMessage(err, verifyingSignup ? 'Verification failed.' : 'Invalid email or password.'));
    }
  };

  const handleGoogleSignIn = async () => {
    cancelAutoSignIn();
    if (busy) return;
    setError('');
    setNotice('');
    setGoogleLoading(true);

    try {
      const { googleClientId } = await getAuthConfig();
      if (!googleClientId) {
        setError(
          'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID in server/.env (or VITE_GOOGLE_CLIENT_ID in .env) and restart the server.'
        );
        return;
      }

      const accessToken = await requestGoogleAccessToken(googleClientId);
      const startedAt = Date.now();
      setPhase('loading');
      setFocus('none');
      await loginWithGoogleToken({ accessToken });
      finishAndNavigate(startedAt);
    } catch (err) {
      setPhase('idle');
      setError(getAuthErrorMessage(err, 'Google sign-in failed.'));
    } finally {
      setGoogleLoading(false);
    }
  };

  const slideOut = loading && isDesktop;

  return (
    <div
      ref={containerRef}
      onMouseMove={onMouseMove}
      className="relative h-screen w-screen overflow-hidden"
      style={{ fontFamily: BODY, backgroundColor: '#e8ecf0' }}
    >
      <p role="status" className="sr-only">{loading ? 'Verifying your session' : ''}</p>

      {/* Micro-grid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.16) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />
      {/* Pointer spotlight */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 z-0" style={{ background: spotlight }} />

      {/* ═════════════ LEFT — price network ═════════════ */}
      <LoginNetworkHero
        reduce={reduce} loading={loading} charged={charged} compress={compress}
        px={px} py={py} slideOut={slideOut}
      />

      {/* ═════════════ RIGHT — sign-in form ═════════════ */}
      <motion.div
        className="absolute right-0 top-0 z-10 flex h-full w-full justify-center overflow-y-auto border-slate-200 md:w-[43%] md:border-l"
        style={{ backgroundColor: PANEL_BG }}
        initial={false}
        animate={slideOut ? { x: '100%', opacity: 0 } : { x: '0%', opacity: 1 }}
        transition={PANEL_T}
      >
        <div className="my-auto w-full max-w-[372px] px-7 py-8">
          {/* Logo */}
          <Logo className="mb-7 justify-center" iconClassName="h-10 w-10" textClassName="text-[36px]" />

          {/* Headline */}
          <div className="mx-auto mb-7 max-w-[310px] text-center text-[22px] font-normal leading-[1.3] text-slate-700" style={{ fontFamily: DISPLAY }}>
            <h1 className="font-normal">
              {mode === 'signin' && 'Welcome back.'}
              {mode === 'signup' && 'Create your account.'}
              {verifyingSignup && 'Verify your email'}
              {mode === 'forgot' && (forgotStep === 'request' ? 'Reset your password.' : 'Verify & update.')}
            </h1>
            <p className="text-slate-600">
              {mode === 'signin' && 'Your smarter shopping decisions start here.'}
              {mode === 'signup' && 'We’ll send a code to verify your email.'}
              {verifyingSignup && (
                <span className="mt-3 block break-words text-base leading-relaxed">
                  Enter the 6-digit code sent to <strong className="text-slate-900">{email.trim()}</strong>.
                  It expires in 10 minutes.
                </span>
              )}
              {mode === 'forgot' && (forgotStep === 'request'
                ? 'We will email you a 6-digit verification code.'
                : `Enter the code sent to ${email}.`)}
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] leading-snug text-red-700">
              {error}
              {accountExists && (
                <button type="button" onClick={() => switchMode('forgot')}
                  className="mt-2 block font-semibold underline underline-offset-2">
                  Verify email and reset password
                </button>
              )}
            </div>
          )}
          {notice && (
            <div role="status" className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] leading-snug text-emerald-800">
              {notice}
            </div>
          )}

          <form onInput={cancelAutoSignIn} onSubmitCapture={cancelAutoSignIn} onSubmit={handleSubmit}>
            <fieldset disabled={busy} className="min-w-0 space-y-[22px]">
            {mode === 'signup' && (
              <Field
                id="name" label="Full name" type="text" autoComplete="name"
                required={false} placeholder="Alex Rivera"
                value={name} onChange={setName}
                onFocus={() => setFocus('email')} onBlur={() => setFocus('none')}
              />
            )}

            {!verifyingSignup && <Field
              id="email" label="Email address" type="email" autoComplete="email"
              value={email} onChange={(v) => { setEmail(v); setError(''); setAccountExists(false); }}
              onFocus={() => setFocus('email')} onBlur={() => setFocus('none')}
            />}

            {(verifyingSignup || (mode === 'forgot' && forgotStep === 'reset')) && (
              <Field
                id="otp" label="6-digit code" type="text" autoComplete="one-time-code"
                inputMode="numeric" maxLength={6} placeholder="Enter code"
                value={otp} onChange={(v) => { setOtp(v.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                onFocus={() => setFocus('email')} onBlur={() => setFocus('none')}
              />
            )}

            {!verifyingSignup && (mode !== 'forgot' || forgotStep === 'reset') && (
              <div>
                <Field
                  id="password"
                  label={mode === 'forgot' ? 'New password' : 'Password'}
                  type={showPw ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  minLength={mode === 'signin' ? undefined : 6}
                  placeholder={mode === 'signin' ? 'Password' : 'At least 6 characters'}
                  value={password}
                  onChange={(v) => { setPassword(v); setError(''); }}
                  onFocus={() => setFocus('password')}
                  onBlur={() => setFocus('none')}
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      aria-pressed={showPw}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20"
                    >
                      {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  }
                />
                {mode === 'signin' && (
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="rounded text-[12.5px] text-slate-600 underline underline-offset-2 transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <motion.button
                type="submit"
                disabled={busy}
                whileHover={reduce ? undefined : { scale: 1.012 }}
                whileTap={reduce ? undefined : { scale: 0.98 }}
                className="flex h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-neutral-950 text-[14.5px] font-semibold text-white shadow-sm transition-colors hover:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/40 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-80"
                style={{ outlineColor: 'transparent' }}
              >
                {loading ? (
                  <><Loader2 size={16} className="animate-spin" /> Verifying…</>
                ) : sendingCode ? (
                  <><Loader2 size={16} className="animate-spin" /> Sending code…</>
                ) : verifyingSignup ? (
                  'Verify & create account'
                ) : mode === 'signup' ? (
                  'Send verification code'
                ) : mode === 'forgot' ? (
                  forgotStep === 'request'
                    ? (googleLoading ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : 'Send reset code')
                    : 'Reset password & sign in'
                ) : (
                  'Continue'
                )}
              </motion.button>

              {verifyingSignup && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                  <button type="button" className="py-2 text-slate-600 hover:underline"
                    onClick={() => switchMode('signup')}>Edit email</button>
                  <button type="button" disabled={resendIn > 0} onClick={sendSignupCode}
                    className="py-2 text-emerald-700 hover:underline disabled:text-slate-500 disabled:no-underline">
                    {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                  </button>
                </div>
              )}
              {!verifyingSignup && mode !== 'forgot' && (
                <motion.button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  whileHover={reduce ? undefined : { scale: 1.012 }}
                  whileTap={reduce ? undefined : { scale: 0.98 }}
                  className="flex h-[50px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-slate-400/80 bg-transparent text-[14.5px] font-medium text-slate-800 transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20 disabled:opacity-60"
                >
                  {googleLoading ? (
                    <><Loader2 size={16} className="animate-spin" /> Connecting to Google…</>
                  ) : (
                    <><GoogleIcon /> Continue with Google</>
                  )}
                </motion.button>
              )}
            </div>
            </fieldset>
          </form>

          <p className="mt-6 text-center text-[12.5px] text-slate-500">
            {mode === 'signin' && (
              <>
                No account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="rounded font-semibold text-slate-800 underline underline-offset-2 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20"
                >
                  Create one free
                </button>
              </>
            )}
            {(mode === 'signup' || verifyingSignup) && (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="rounded font-semibold text-slate-800 underline underline-offset-2 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20"
                >
                  Sign in
                </button>
              </>
            )}
            {mode === 'forgot' && (
              <>
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="rounded font-semibold text-slate-800 underline underline-offset-2 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20"
                >
                  Back to sign in
                </button>
              </>
            )}
          </p>
        </div>
      </motion.div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Jost:wght@300;400;500;600&display=swap');
        @keyframes dash-flow { to { stroke-dashoffset: -38.1; } }
        .flow-line { animation-name: dash-flow; animation-timing-function: linear; animation-iteration-count: infinite; }
        @media (prefers-reduced-motion: reduce) { .flow-line { animation: none; } }
      `}</style>
    </div>
  );
}
