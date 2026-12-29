import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { Loader2, MailCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';

export default function SetupProfilePage() {
  const { user, isLoading: authLoading, setUser } = useAuthStore();
  const navigate = useNavigate();

  const needsUsername = Boolean(user && !user.username);
  const needsEmailUpdate = Boolean(user?.email_update_required);

  const [username, setUsername] = useState(user?.username || '');
  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [sentToEmail, setSentToEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.username && !username) {
      setUsername(user.username);
    }
  }, [user?.username, username]);

  useEffect(() => {
    if (!authLoading && !user?.email && !sentToEmail) {
      navigate('/login', { replace: true });
    }
  }, [authLoading, user?.email, sentToEmail, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) {
      toast.error('Your session is missing an email address. Please sign in again.');
      navigate('/login', { replace: true });
      return;
    }

    const finalUsername = needsUsername ? username.trim() : (user.username || username.trim());
    const finalEmail = needsEmailUpdate ? newEmail.trim() : user.email;
    if (!finalUsername || !finalEmail) return;

    setLoading(true);
    setError(null);
    try {
      const res = await authService.updateProfile({
        username: finalUsername,
        email: finalEmail,
      });

      if (res?.email_sent) {
        setSentToEmail(res.email || finalEmail);
        setUser(null);
        toast.success('Verification email sent! Check your inbox.');
        return;
      }

      toast.success('Profile updated successfully');
      setUser({
        ...user,
        username: finalUsername,
        email: finalEmail,
        email_update_required: false,
      });
      navigate('/game');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to update profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!sentToEmail) return;
    setResending(true);
    try {
      await authService.resendVerification(sentToEmail);
      toast.success('Verification email sent again.');
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Could not resend email right now.');
    } finally {
      setResending(false);
    }
  };

  if (sentToEmail) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="w-full max-w-md rounded-sm border border-app-border border-t-2 border-t-[#c8963e] bg-app-surface p-6 text-center shadow-xl sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-sm border border-app-border bg-app-surface-muted text-app-accent">
            <MailCheck size={24} aria-hidden="true" />
          </div>
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">
            Email Verification
          </p>
          <h2 className="mb-3 font-serif text-2xl font-semibold text-app-text">
            Check your inbox.
          </h2>
          <p className="mb-6 text-sm leading-6 text-app-text-secondary">
            We sent a verification link to <strong className="text-app-text">{sentToEmail}</strong>. Confirm it before signing back in.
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

  if (!authLoading && !user?.email) {
    return null;
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh]">
      <div className="w-full max-w-md rounded-sm border border-app-border border-t-2 border-t-[#c8963e] bg-app-surface p-5 shadow-xl sm:p-8">
        <p className="mb-2 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">
          {needsEmailUpdate ? 'Action Required' : 'Profile Setup'}
        </p>
        <h2 className="mb-2 text-center font-serif text-2xl font-semibold text-app-text">
          {needsEmailUpdate && !needsUsername ? 'Update your email' : 'Set up your profile'}
        </h2>
        <p className="mb-6 text-center text-sm leading-6 text-app-text-secondary">
          {needsEmailUpdate
            ? 'Your current email uses a temporary or unsupported domain. Please add a real email address and verify it to continue.'
            : 'Please choose a nickname to get started.'}
        </p>

        {needsEmailUpdate && user?.email && (
          <div className="mb-5 rounded-sm border border-app-border border-l-[3px] border-l-[#c8963e] bg-app-surface-muted p-3 text-xs leading-5 text-app-text-secondary">
            Current email: <strong className="font-mono text-app-text">{user.email}</strong>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-5 rounded-sm border border-red-300 bg-red-50 p-3 text-sm leading-6 text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {needsUsername && (
            <div>
              <label htmlFor="setup-username" className="mb-1 block text-sm font-medium text-app-text-secondary">
                Nickname
              </label>
              <input
                id="setup-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your nickname"
                className="min-h-11 w-full rounded-sm border border-app-border bg-app-surface-muted px-4 py-2 text-base text-app-text focus:border-app-accent focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-app-focus transition-colors"
                required
                minLength={3}
                maxLength={30}
                autoFocus={!needsEmailUpdate}
              />
            </div>
          )}

          {needsEmailUpdate && (
            <div>
              <label htmlFor="setup-email" className="mb-1 block text-sm font-medium text-app-text-secondary">
                New permanent email
              </label>
              <input
                id="setup-email"
                type="email"
                autoComplete="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-11 w-full rounded-sm border border-app-border bg-app-surface-muted px-4 py-2 text-base text-app-text focus:border-app-accent focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-app-focus transition-colors"
                required
                maxLength={100}
                autoFocus
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (needsUsername && !username.trim()) || (needsEmailUpdate && !newEmail.trim())}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-sm bg-app-accent py-2 text-sm font-semibold text-app-canvas transition-colors hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="animate-spin" size={20} />
            ) : needsEmailUpdate ? (
              'Update & Send Verification Email'
            ) : (
              'Start Playing'
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
