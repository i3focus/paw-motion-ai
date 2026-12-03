import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { usePartnerAuth } from '../partnerAuth';
import { BrandLogo, Button, EmailInput, ErrorMessage, PasswordInput, TextArea, TextInput, UrlInput } from '../components/ui';
import { isValidEmail, isValidHttpUrl, normalizeEmail, normalizeUrl, passwordIssues, PASSWORD_REQUIREMENTS } from '../lib/validation';

export function PartnerAuthPage() {
  const { login, register } = usePartnerAuth();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register'>(searchParams.get('mode') === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setMode(searchParams.get('mode') === 'register' ? 'register' : 'login');
  }, [searchParams]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      errors.email = 'Enter a valid email address';
    }
    if (mode === 'register') {
      const missing = passwordIssues(password);
      if (missing.length > 0) {
        errors.password = `Password needs ${missing.join(', ')}`;
      }
    } else if (password.length < 8) {
      errors.password = 'Password must be at least 8 characters';
    }
    if (mode === 'register') {
      if (!displayName.trim()) {
        errors.displayName = 'Contact name is required';
      }
      if (!businessName.trim()) {
        errors.businessName = 'Business name is required';
      }
      if (website.trim() && !isValidHttpUrl(website)) {
        errors.website = 'Enter a valid http(s) website URL';
      }
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(normalizedEmail, password);
      } else {
        await register({
          email: normalizedEmail,
          password,
          displayName: displayName.trim(),
          businessName: businessName.trim(),
          website: normalizeUrl(website) || undefined,
          description: description.trim() || undefined,
        });
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="bg-cream relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="relative w-full max-w-lg rounded-[30px] border border-line bg-white/95 p-8 shadow-card backdrop-blur">
        <BrandLogo className="text-body uppercase tracking-wide" />
        <h1 className="mt-2 font-display text-2xl font-bold text-ink">Partner Portal</h1>
        <p className="mt-1 text-body text-muted">Register your business, publish campaigns, and let AI recommend topics to pet owners.</p>

        <div className="mt-6 grid grid-cols-2 rounded-2xl bg-sand p-1 text-body font-semibold">
          <button type="button" onClick={() => setMode('login')} className={`rounded-xl py-2 transition ${mode === 'login' ? 'bg-white shadow-sm text-ink' : 'text-muted'}`}>Login</button>
          <button type="button" onClick={() => setMode('register')} className={`rounded-xl py-2 transition ${mode === 'register' ? 'bg-white shadow-sm text-ink' : 'text-muted'}`}>Register</button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          {mode === 'register' ? (
            <>
              <TextInput
                label="Contact name"
                required
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                error={fieldErrors.displayName}
                maxLength={120}
              />
              <TextInput
                label="Business name"
                required
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                error={fieldErrors.businessName}
                maxLength={160}
              />
              <UrlInput
                label="Website"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                error={fieldErrors.website}
                maxLength={300}
                placeholder="https://…"
              />
              <TextArea label="Business description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={1000} />
            </>
          ) : null}
          <EmailInput
            label="Email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
          />
          <PasswordInput
            label="Password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            minLength={8}
            hint={mode === 'register' ? PASSWORD_REQUIREMENTS : undefined}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          />
          {mode === 'login' ? (
            <p className="text-right text-caption">
              <a className="font-bold text-teal hover:underline" href="/forgot-password">Forgot your password?</a>
            </p>
          ) : null}
          <ErrorMessage message={error} />
          <Button type="submit" disabled={submitting} className="w-full">{submitting ? 'Please wait…' : mode === 'login' ? 'Login' : 'Register partner'}</Button>
        </form>

        <p className="mt-6 text-center text-body text-muted">
          Pet owner? <a className="font-semibold text-teal hover:text-teal-dark" href="/">Open owner portal</a>
        </p>
      </div>
    </main>
  );
}
