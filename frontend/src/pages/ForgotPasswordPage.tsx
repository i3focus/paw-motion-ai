import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, requestPasswordReset } from '../api/client';
import { BrandLogo, Button, EmailInput, ErrorMessage } from '../components/ui';
import { isValidEmail, normalizeEmail } from '../lib/validation';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      setFieldError('Enter a valid email address');
      return;
    }
    setFieldError(null);
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset(normalizedEmail);
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429
        ? 'Too many attempts. Wait a while and try again.'
        : e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream p-6">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 inline-block"><BrandLogo /></Link>
        {sent ? (
          <div>
            <h2 className="text-heading">Check your inbox</h2>
            <p className="mt-2 text-body text-muted">
              If <strong className="text-ink">{normalizeEmail(email)}</strong> is registered, a reset link is on its way.
              It expires in 30 minutes.
            </p>
            <p className="mt-4 text-body text-muted">
              Didn't get it? Check the spam folder or <button type="button" onClick={() => setSent(false)}
                className="font-extrabold text-teal hover:underline">try again</button>.
            </p>
            <p className="mt-6 text-center text-body text-muted">
              <Link to="/login" className="font-extrabold text-teal hover:underline">Back to sign in</Link>
            </p>
          </div>
        ) : (
          <div>
            <h2 className="text-heading">Forgot your password?</h2>
            <p className="mt-1 text-body text-muted">
              Enter your account email and we'll send you a link to choose a new one.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <EmailInput label="Email" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError ?? undefined} required />
              <ErrorMessage message={error} />
              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting ? 'Please wait…' : 'Send reset link'}
              </Button>
            </form>
            <p className="mt-6 text-center text-body text-muted">
              Remembered it? <Link to="/login" className="font-extrabold text-teal hover:underline">Sign in</Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
