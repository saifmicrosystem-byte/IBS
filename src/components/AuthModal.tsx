import { useEffect, useState, FormEvent } from 'react';
import { Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { api, setAuthToken } from '../lib/api';
import { INDIAN_STATES } from '../lib/i18n';
import type { UserProfile } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  selectedState?: string;
  initialReferralCode?: string;
  onStateSelected?: (state: string) => void;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({
  open,
  initialMode = 'register',
  selectedState = '',
  initialReferralCode = '',
  onStateSelected,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [stateName, setStateName] = useState(selectedState);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [institution, setInstitution] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function normalizeClientPhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    let cleaned = digits;
    if (cleaned.length === 12 && cleaned.startsWith('91')) cleaned = cleaned.slice(2);
    else if (cleaned.length === 11 && cleaned.startsWith('0')) cleaned = cleaned.slice(1);
    return /^[6-9]\d{9}$/.test(cleaned) ? cleaned : '';
  }

  useEffect(() => {
    if (selectedState && !stateName) {
      setStateName(selectedState);
    }
  }, [selectedState, stateName]);

  useEffect(() => {
    if (initialReferralCode && !referralCode) {
      setReferralCode(initialReferralCode.toUpperCase());
    }
  }, [initialReferralCode, referralCode]);

  if (!open) return null;

  async function handleGoogleSignIn() {
    setError('');
    setLoading(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      setAuthToken(idToken);
      const res = await api.auth.firebaseSync({
        state: stateName || undefined,
        institution: institution || undefined,
        referralCode: referralCode.trim() || undefined,
      });
      if (res.token) {
        setAuthToken(res.token);
      }
      if (res.user.state) onStateSelected?.(res.user.state);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        setError('Google Sign-In domain not authorized yet in Firebase Console. Use Email/Mobile Sign Up below or add this domain in Firebase Authorized Domains.');
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Google sign-in window was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups or use Email / Mobile form below.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'register') {
      if (!stateName) {
        setError('Please select your State');
        return;
      }
      const normalizedPhone = normalizeClientPhone(phone);
      if (!normalizedPhone) {
        setError('Please enter a valid 10-digit mobile number');
        return;
      }
    } else if (!loginIdentifier.trim()) {
      setError('Please enter your Email or Mobile Number');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'register') {
        const normalizedPhone = normalizeClientPhone(phone);
        const res = await api.auth.register({
          name,
          state: stateName,
          phone: normalizedPhone,
          email,
          password,
          institution,
          referralCode: referralCode.trim() || undefined,
        });
        setAuthToken(res.token);
        onStateSelected?.(stateName);
        onAuthenticated(res.user);
      } else {
        const res = await api.auth.login({ identifier: loginIdentifier.trim(), password });
        setAuthToken(res.token);
        if (res.user.state) onStateSelected?.(res.user.state);
        onAuthenticated(res.user);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="stage-card w-full max-w-md overflow-hidden max-h-[92dvh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[#f5c542]/30 flex items-center justify-between gap-3">
          <div>
            <h2 className="stage-heading font-display text-lg font-black">
              {mode === 'register' ? 'Create Scholar Account' : 'Sign In to IBS Scholarship'}
            </h2>
            <p className="text-xs text-[#b9c3ff] mt-0.5">
              Sync free practice analytics and unlock scholarship exams.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4 space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-white text-[#1f2937] hover:bg-slate-100 font-bold text-sm flex items-center justify-center gap-2.5 shadow-md transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-2H12z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] text-[#b9c3ff]/80 uppercase tracking-wider">
            <span className="h-px flex-1 bg-white/15" />
            <span>or with email / mobile</span>
            <span className="h-px flex-1 bg-white/15" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`min-h-[44px] py-2 text-xs font-bold rounded-xl border transition-colors ${
                mode === 'register'
                  ? 'stage-btn-gold'
                  : 'bg-white/10 border-[#f5c542]/40 text-white hover:bg-white/15'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`min-h-[44px] py-2 text-xs font-bold rounded-xl border transition-colors ${
                mode === 'login'
                  ? 'stage-btn-gold'
                  : 'bg-white/10 border-[#f5c542]/40 text-white hover:bg-white/15'
              }`}
            >
              Sign In
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold space-y-1.5">
              <p>{error}</p>
              {mode === 'register' && error.toLowerCase().includes('already exists') && (
                <button
                  type="button"
                  onClick={() => {
                    setLoginIdentifier(email.trim() || phone.trim());
                    setMode('login');
                    setError('');
                  }}
                  className="underline text-[#ffd45a] font-bold hover:text-white cursor-pointer"
                >
                  Account already saved — Switch to Sign In →
                </button>
              )}
            </div>
          )}

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#ffd45a] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="stage-input w-full px-3.5 py-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#ffd45a] mb-1">State *</label>
                <select
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="stage-input w-full px-3.5 py-3 text-sm"
                >
                  <option value="">Select your State</option>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#ffd45a] mb-1">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  maxLength={15}
                  className="stage-input w-full px-3.5 py-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#ffd45a] mb-1">
                  School / College (Optional)
                </label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="NIT Surathkal / Kendriya Vidyalaya"
                  className="stage-input w-full px-3.5 py-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#ffd45a] mb-1">
                  Referral Code (Optional)
                </label>
                <input
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="e.g. IBS8F2A10"
                  className="stage-input w-full px-3.5 py-3 text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#ffd45a] mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@university.edu"
                  className="stage-input w-full px-3.5 py-3 text-sm"
                />
              </div>
            </>
          )}

          {mode === 'login' && (
            <div>
              <label className="block text-xs font-semibold text-[#ffd45a] mb-1">
                Email or Mobile Number *
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="aarav@university.edu or 9876543210"
                className="stage-input w-full px-3.5 py-3 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#ffd45a] mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="stage-input w-full pl-3.5 pr-11 py-3 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#b9c3ff] hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="stage-btn-gold w-full min-h-[48px] py-3 px-4 text-sm disabled:opacity-60"
          >
            {loading ? 'Processing...' : mode === 'register' ? 'Register & Start Practicing' : 'Sign In'}
          </button>

          <div className="flex items-center gap-2 pt-1 text-xs text-[#b9c3ff]">
            <ShieldCheck className="w-4 h-4 text-[#4ade80] shrink-0" />
            <span>Protected scholar session with encrypted authentication.</span>
          </div>
        </form>
      </div>
    </div>
  );
}
