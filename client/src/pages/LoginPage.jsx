import { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';

const PLACEHOLDER_CLIENT_ID = 'replace-with-google-client-id.apps.googleusercontent.com';

export function LoginPage() {
  const { user, loading, loginWithGoogle } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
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
    <main className="max-w-lg mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-6 sm:p-8">
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2 h-2 rounded-full bg-accent shrink-0" aria-hidden="true" />
          <span className="font-mono-tabular text-[0.75rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
            Campus Access
          </span>
        </div>
        <h1 className="text-[1.75rem] font-bold tracking-[-0.03em] text-neutral-900">
          Sign in to FindIt
        </h1>
        <p className="mt-2 text-[0.9375rem] text-neutral-600">
          Use your Google account to post lost or found items, view AI matches, and manage claims.
        </p>

        <div className="mt-6 pt-6 border-t border-neutral-200">
          {isMissingClientId ? (
            <div className="border border-amber-300 bg-amber-50 rounded-xl p-4 text-[0.8125rem] text-amber-900">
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
            <div className="flex flex-col items-start gap-3">
              <GoogleLogin
                onSuccess={handleSuccess}
                onError={() =>
                  setError('Google sign-in window closed or failed. Please try again.')
                }
                theme="outline"
                size="large"
                text="signin_with"
              />
              {submitting && (
                <p className="font-mono-tabular text-[0.8125rem] text-neutral-600">
                  Verifying session...
                </p>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[0.8125rem] text-rose-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="mt-6 pt-5 border-t border-neutral-200 flex items-start gap-2.5 text-[0.8125rem] text-neutral-600">
          <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-neutral-500" aria-hidden="true" />
          <span>
            Sessions are stored in an httpOnly cookie. Your email stays private until a claim is
            explicitly approved.
          </span>
        </div>
      </div>
    </main>
  );
}
