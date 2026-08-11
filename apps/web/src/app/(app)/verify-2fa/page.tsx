'use client';

import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { verifyTotpAndClearPending } from './actions';

export default function VerifyTotpPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleVerify() {
    startTransition(async () => {
      const res = await verifyTotpAndClearPending(code);
      if ('error' in res) {
        setError(res.error);
      } else {
        router.push('/dashboard');
        router.refresh();
      }
    });
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-card space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Verify your identity</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter the 6-digit code from your authenticator app.
          </p>
        </div>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          pattern="\d{6}"
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-center text-2xl tracking-widest focus:outline-none focus:ring-2 focus:ring-primary"
          aria-label="TOTP verification code"
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button className="w-full" onClick={handleVerify} disabled={code.length !== 6}>
          Verify
        </Button>
      </div>
    </div>
  );
}
