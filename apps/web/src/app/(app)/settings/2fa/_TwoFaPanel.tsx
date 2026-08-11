'use client';

import { Button } from '@/components/ui/button';
import QRCode from 'qrcode';
import { useState, useTransition } from 'react';
import { disable2fa, enable2fa, generate2faSecret } from './actions';

export function TwoFaPanel({ enabled, hasSecret }: { enabled: boolean; hasSecret: boolean }) {
  const [step, setStep] = useState<'idle' | 'setup' | 'done'>(enabled ? 'done' : 'idle');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Suppress unused-variable warning; hasSecret may drive future UX
  void hasSecret;

  async function handleSetup() {
    setError(null);
    const { secret: s, uri } = await generate2faSecret();
    setSecret(s);
    const dataUrl = await QRCode.toDataURL(uri);
    setQrDataUrl(dataUrl);
    setStep('setup');
  }

  function handleVerify() {
    startTransition(async () => {
      const res = await enable2fa(code);
      if ('error' in res) {
        setError(res.error);
      } else {
        setStep('done');
        setError(null);
      }
    });
  }

  function handleDisable() {
    startTransition(async () => {
      await disable2fa();
      setStep('idle');
      setQrDataUrl(null);
      setSecret(null);
      setCode('');
      setError(null);
    });
  }

  if (step === 'done') {
    return (
      <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-4">
        <div className="flex items-center gap-3">
          <span className="text-emerald-600 text-2xl" aria-hidden="true">
            ✓
          </span>
          <div>
            <p className="font-semibold">2FA is enabled</p>
            <p className="text-sm text-muted-foreground">Your account is protected with TOTP.</p>
          </div>
        </div>
        <Button variant="destructive" size="sm" onClick={handleDisable} disabled={isPending}>
          Disable 2FA
        </Button>
      </div>
    );
  }

  if (step === 'setup') {
    return (
      <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-5">
        <p className="text-sm text-muted-foreground">
          Scan this QR code with your authenticator app (Google Authenticator, Authy, etc.), then
          enter the 6-digit code to confirm.
        </p>
        {qrDataUrl && (
          <img
            src={qrDataUrl}
            alt="TOTP QR code"
            className="w-48 h-48 rounded-lg border border-border"
          />
        )}
        {secret && (
          <p className="text-xs text-muted-foreground">
            Manual entry key: <span className="font-mono bg-muted px-1 rounded">{secret}</span>
          </p>
        )}
        <div className="flex items-center gap-3">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            pattern="\d{6}"
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className="w-32 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="6-digit TOTP code"
          />
          <Button onClick={handleVerify} disabled={code.length !== 6 || isPending}>
            Verify and enable
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-4">
      <p className="text-sm text-muted-foreground">
        2FA is not enabled. Enable it to require a time-based one-time code on each login.
      </p>
      <Button onClick={handleSetup} disabled={isPending}>
        Set up 2FA
      </Button>
    </div>
  );
}
