import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, resetPassword } from '../api/client';
import { BrandLogo, Button, ErrorMessage, PasswordInput } from '../components/ui';
import { passwordIssues, PASSWORD_REQUIREMENTS } from '../lib/validation';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    const missing = passwordIssues(password);
    if (missing.length > 0) errors.password = `Password needs ${missing.join(', ')}`;
    if (confirm !== password) errors.confirm = 'Passwords do not match';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400
        ? 'This reset link is invalid or has expired. Request a new one.'
        : e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream p-6">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 inline-block"><BrandLogo /></Link>
          <h2 className="text-heading">Invalid reset link</h2>
          <p className="mt-2 text-body text-muted">
            This link is missing its token. Open the full link from your email, or request a new one.
          </p>
          <p className="mt-6 text-center text-body text-muted">
            <Link to="/forgot-password" className="font-extrabold text-teal hover:underline">Request a new link</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream p-6">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 inline-block"><BrandLogo /></Link>
        {done ? (
          <div>
            <h2 className="text-heading">Password updated</h2>
            <p className="mt-2 text-body text-muted">
              Your password was changed and all previous sessions were signed out.
              Sign in again with your new password.
            </p>
            <Button className="mt-6 w-full" size="lg" onClick={() => navigate('/login', { replace: true })}>
              Go to sign in
            </Button>
          </div>
        ) : (
          <div>
            <h2 className="text-heading">Choose a new password</h2>
            <p className="mt-1 text-body text-muted">This link works once and expires 30 minutes after it was sent.</p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <PasswordInput label="New password" value={password} onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password} autoComplete="new-password" hint={PASSWORD_REQUIREMENTS} required />
              <PasswordInput label="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                error={fieldErrors.confirm} autoComplete="new-password" required />
              <ErrorMessage message={error} />
              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting ? 'Please wait…' : 'Update password'}
              </Button>
            </form>
            <p className="mt-6 text-center text-body text-muted">
              Link expired? <Link to="/forgot-password" className="font-extrabold text-teal hover:underline">Request a new one</Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
