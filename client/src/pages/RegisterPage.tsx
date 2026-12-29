import { useState } from 'react';
import { useAuthStore } from '../stores/authStore';
import { authService } from '../services/api';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, MailCheck } from 'lucide-react';
import { GoogleOAuthProvider, useGoogleLogin } from '@react-oauth/google';
import { toast } from 'react-hot-toast';

const GOOGLE_CLIENT_ID = "624396927539-luhujtnrft1igdoug3bim8ac9nmvf3sk.apps.googleusercontent.com";

export default function RegisterPage() {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <RegisterPageContent />
    </GoogleOAuthProvider>
  );
}

function RegisterPageContent() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resending, setResending] = useState(false);
  const { login } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await authService.register({ username, email, password });
      if (res?.verification_required) {
        setVerificationSent(true);
        toast.success('Verification email sent! Check your inbox.');
        return;
      }
      toast.success('Registration successful. Please login.');
      navigate('/login');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      await authService.resendVerification(email.trim() || username.trim());
      toast.success('If an unverified account matches, a new link was sent.');
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Could not resend email right now.');
    } finally {
      setResending(false);
    }
  };

  const googleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
        try {
            setLoading(true);
            const user = await authService.googleLogin(tokenResponse.access_token);
            login(user);
            navigate('/game');
        } catch (err: any) {
            setError(err.response?.data?.detail || 'Google Login failed.');
        } finally {
            setLoading(false);
        }
    },
    onError: () => setError('Google Login Failed'),
  });

  if (verificationSent) {
    return (
      <div className="mx-auto w-full max-w-md py-8 text-app-text">
        <div className="rounded-sm border border-app-border border-t-2 border-t-[#c8963e] bg-app-surface p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-sm border border-app-border bg-app-surface-muted text-app-accent">
            <MailCheck size={24} aria-hidden="true" />
          </div>
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">
            Email Verification
          </p>
          <h1 className="mb-3 font-serif text-3xl text-app-text">Check your inbox.</h1>
          <p className="mb-6 text-sm leading-6 text-app-text-secondary">
            We sent a verification link to <strong className="text-app-text">{email}</strong>. Click it to activate your account before logging in.
          </p>
          <div className="space-y-3">
            <Link
              to="/login"
              className="flex min-h-11 w-full items-center justify-center rounded-sm bg-app-accent px-5 py-2.5 text-sm font-semibold text-app-canvas transition-colors hover:bg-app-accent-hover"
            >
              Go to Login
            </Link>
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-sm border border-app-border bg-app-surface-muted px-5 py-2.5 text-sm font-medium text-app-text transition-colors hover:border-app-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resending ? <Loader2 className="animate-spin" size={16} /> : null}
              Resend verification email
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md py-4 text-app-text sm:py-8">
      <div className="w-full">
        <header className="mb-8 border-b border-app-border pb-7">
          <p className="mb-4 font-mono text-xs text-app-accent">Join the discovery</p>
          <h1 className="font-serif text-4xl leading-tight tracking-tight text-app-text sm:text-5xl">Create Account</h1>
          <p className="mt-4 text-base leading-7 text-app-text-secondary">Save your progress, build your streak, and join the leaderboard.</p>
        </header>
        
        {error && (
          <div role="alert" className="mb-5 rounded-sm border border-red-300 bg-red-50 p-4 text-sm leading-6 text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="register-username" className="mb-2 block text-sm font-medium text-app-text">Username</label>
            <input
              id="register-username"
              autoComplete="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-sm border border-app-border bg-app-surface px-3 py-3 text-base text-app-text focus:border-app-focus focus:outline-none focus:ring-1 focus:ring-app-focus"
              required
            />
          </div>
          <div>
            <label htmlFor="register-email" className="mb-2 block text-sm font-medium text-app-text">Email</label>
            <input
              id="register-email"
              autoComplete="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-sm border border-app-border bg-app-surface px-3 py-3 text-base text-app-text focus:border-app-focus focus:outline-none focus:ring-1 focus:ring-app-focus"
              required
            />
          </div>
          <div>
            <label htmlFor="register-password" className="mb-2 block text-sm font-medium text-app-text">Password</label>
            <input
              id="register-password"
              autoComplete="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-sm border border-app-border bg-app-surface px-3 py-3 text-base text-app-text focus:border-app-focus focus:outline-none focus:ring-1 focus:ring-app-focus"
              required
            />
          </div>
          
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-sm bg-app-accent px-5 py-3 text-sm font-semibold text-app-canvas transition-colors hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <><Loader2 aria-hidden="true" className="animate-spin" size={18} /><span>Creating account…</span></> : 'Sign Up'}
          </button>
        </form>

        <div className="my-6 flex items-center">
            <div className="flex-1 border-t border-app-border"></div>
            <span className="px-4 text-app-text-muted text-sm">OR</span>
            <div className="flex-1 border-t border-app-border"></div>
        </div>

        <div className="flex justify-center">
             <button
                onClick={() => googleLogin()}
                disabled={loading}
                className="flex w-full items-center justify-center gap-3 rounded-sm border border-app-border bg-app-surface px-5 py-3 text-sm font-medium text-app-text transition-colors hover:bg-app-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus disabled:cursor-not-allowed disabled:opacity-50"
             >
                <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24">
                    <path
                        fill="#EA4335"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.24-1.19-.6z"
                    />
                    <path
                        fill="#4285F4"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                </svg>
                Sign up with Google
             </button>
        </div>

        <p className="mt-5 text-center text-xs leading-6 text-app-text-secondary">
          By signing up, you agree to our{' '}
          <Link to="/terms" className="underline underline-offset-4 transition-colors hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus">Terms of Service</Link>
          {' '}and{' '}
          <Link to="/privacy-policy" className="underline underline-offset-4 transition-colors hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus">Privacy Policy</Link>.
        </p>

        <p className="mt-7 border-t border-app-border pt-6 text-center text-sm text-app-text-secondary">
          Already have an account?{' '}
          <Link to="/login" className="text-app-accent underline underline-offset-4 hover:text-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus">
            Login
          </Link>
        </p>
      </div>
    </div>
  );
}
