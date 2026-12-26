'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { friendlyError } from '@cirqlu/shared';

import { Logo } from '@/components/logo';
import { Button, Field, Input, Notice } from '@/components/ui';
import { signOut, staffFrom, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function SignInPage() {
  const router = useRouter();
  const auth = useAuth();
  const staff = staffFrom(auth);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (staff) router.replace('/');
  }, [staff, router]);

  async function sendCode() {
    setError(null);
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Enter your work email address.');
      return;
    }
    setBusy(true);
    const { error: sendError } = await supabase().auth.signInWithOtp({ email: address });
    setBusy(false);
    if (sendError) {
      setError(friendlyError(sendError));
      return;
    }
    setEmail(address);
    setStep('code');
  }

  async function verify() {
    setError(null);
    const token = code.replace(/\D/g, '');
    if (token.length !== 6) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setBusy(true);
    const { error: verifyError } = await supabase().auth.verifyOtp({ email, token, type: 'email' });
    setBusy(false);
    if (verifyError) setError(friendlyError(verifyError));
  }

  const notStaff = auth.status === 'signed-in' && !staff;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="space-y-2">
          <Logo />
          <h1 className="text-xl font-semibold">Staff sign-in</h1>
          <p className="text-sm text-zinc-500">
            For Cirqlu&apos;s moderators and admins. We&apos;ll email you a code.
          </p>
        </div>

        {notStaff ? (
          <div className="space-y-3">
            <Notice tone="warning" title="This account can't use the console">
              {auth.session.user.email} isn&apos;t a Cirqlu moderator or admin. Ask an admin to add
              you, then sign in again.
            </Notice>
            <Button onClick={() => void signOut()}>Sign out</Button>
          </div>
        ) : step === 'email' ? (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void sendCode();
            }}
          >
            <Field label="Work email">
              {(id) => (
                <Input
                  id={id}
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  data-testid="email-input"
                />
              )}
            </Field>
            {error ? (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" className="w-full" loading={busy}>
              Send code
            </Button>
          </form>
        ) : (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void verify();
            }}
          >
            <p className="text-sm text-zinc-600">
              We sent a code to <span className="font-medium text-zinc-900">{email}</span>.
            </p>
            <Field label="Code">
              {(id) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={7}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="tracking-[0.3em]"
                  data-testid="code-input"
                />
              )}
            </Field>
            {error ? (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" className="w-full" loading={busy}>
              Sign in
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => {
                setStep('email');
                setCode('');
                setError(null);
              }}
            >
              Use a different email
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
