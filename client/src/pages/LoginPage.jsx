import { useEffect, useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import {
  AlertCircle,
  ArrowLeft,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';

const PLACEHOLDER_CLIENT_ID = 'replace-with-google-client-id.apps.googleusercontent.com';

const HIGHLIGHTS = [
  {
    icon: Sparkles,
    iconWrap: 'bg-accent-subtle text-accent border border-blue-200 dark:border-blue-500/25',
    title: '4-Signal AI Matching',
    description: 'Combines CLIP visual similarity, text, CIELAB color, and campus zones.',
  },
  {
    icon: ShieldCheck,
    iconWrap: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25',
    title: 'Privacy-Gated Contact',
    description: 'Emails remain hidden until a verification answer is explicitly approved.',
  },
  {
    icon: KeyRound,
    iconWrap: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25',
    title: 'Cryptographic Handoff PIN',
    description: 'Confirm physical returns using a 6-digit QR PIN at safe campus desks.',
  },
];

function useIsDarkMode() {
  const [isDark, setIsDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

export function LoginPage() {
  const { user, loading, loginWithGoogle } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const isDark = useIsDarkMode();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
  const isMissingClientId = !clientId || clientId === PLACEHOLDER_CLIENT_ID;
  const from = location.state?.from;
  const redirectTarget = from ? `${from.pathname}${from.search || ''}` : '/dashboard';

  if (!loading && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  async function handleSuccess(credentialResponse) {
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      setError('Google sign-in did not return an ID token. Please try again.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await loginWithGoogle(idToken);
      toast.success('Signed in to FindIt.');
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      if (err?.status === 403) {
        setError(err.message || 'Your Google account is not allowed to sign in.');
      } else if (err?.status === 401) {
        setError('Google sign-in token was invalid or expired. Please try again.');
      } else {
        setError(err?.message || 'Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left showcase panel */}
        <section
          aria-label="About FindIt"
          className="lg:col-span-7 fi-blueprint-bg border border-neutral-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-8"
        >
          <div className="space-y-5">
            <div className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-full bg-accent shrink-0"
                aria-hidden="true"
              />
              <span className="text-lg font-bold tracking-tight text-neutral-900">
                FindIt
              </span>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold bg-accent-subtle text-accent border border-blue-200 dark:border-blue-500/25">
                v2.0
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 leading-tight">
                Campus lost and found, built around privacy and proof.
              </h2>
              <p className="mt-2.5 text-sm text-neutral-600 max-w-lg leading-relaxed">
                Report lost or found belongings in seconds, strip photo metadata locally, and
                reunite items with verified owners without exposing personal contact details.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              {HIGHLIGHTS.map(({ icon: Icon, iconWrap, title, description }) => (
                <div
                  key={title}
                  className="bg-white border border-neutral-200 rounded-xl p-3.5 flex items-start gap-3.5"
                >
                  <span
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconWrap}`}
                    aria-hidden="true"
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900">{title}</p>
                    <p className="text-xs text-neutral-600 mt-0.5">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 font-semibold text-neutral-600 hover:text-neutral-900 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Browse campus feed
            </Link>
            <span className="font-mono-tabular text-[11px] font-medium text-neutral-500">
              EXIF STRIPPED · HMAC-SHA256
            </span>
          </div>
        </section>

        {/* Right sign-in card */}
        <section className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold uppercase tracking-wide border bg-accent-subtle text-accent border-blue-200 dark:border-blue-500/25">
              Account Access
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-neutral-900">
              Sign in to FindIt
            </h1>
            <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed">
              Use any Google account to post reports, review AI match suggestions, and manage
              claims.
            </p>

            <div className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50 p-5">
              {isMissingClientId ? (
                <div className="border border-amber-300 bg-amber-50 rounded-xl p-4 text-xs text-amber-900">
                  <p className="font-semibold">Google Client ID not configured</p>
                  <p className="mt-1">
                    Set{' '}
                    <code className="font-mono-tabular bg-amber-100 rounded px-1 py-0.5">
                      VITE_GOOGLE_CLIENT_ID
                    </code>{' '}
                    in{' '}
                    <code className="font-mono-tabular bg-amber-100 rounded px-1 py-0.5">
                      client/.env
                    </code>{' '}
                    and restart Vite to enable live Google sign-in.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    Continue with Google
                  </p>
                  <div className="flex justify-center">
                    <GoogleLogin
                      key={isDark ? 'dark' : 'light'}
                      onSuccess={handleSuccess}
                      onError={() =>
                        setError('Google sign-in window closed or failed. Please try again.')
                      }
                      theme={isDark ? 'filled_black' : 'outline'}
                      size="large"
                      shape="pill"
                      text="continue_with"
                    />
                  </div>
                  {submitting && (
                    <p
                      role="status"
                      className="font-mono-tabular text-xs font-medium text-neutral-600"
                    >
                      Verifying session...
                    </p>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-800"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="pt-5 border-t border-neutral-200 space-y-2.5 text-xs text-neutral-600">
            <div className="flex items-start gap-2.5">
              <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-neutral-500" aria-hidden="true" />
              <span>
                Sessions use a secure <span className="font-mono-tabular text-neutral-900">httpOnly</span> cookie with 7-day expiry.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>
                Your email stays private until you or the finder approves a claim.
              </span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
