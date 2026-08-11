'use client';

import * as React from 'react';

// ── Types ────────────────────────────────────────────────────────────────────

interface DocLine {
  description: string;
  qty: number;
  lineTotal: number;
}
interface DocInfo {
  docNumber: string;
  docType: string;
  customerName: string;
  total: number;
  /** Cumulative amount already paid (from server at page load). */
  paid: number;
  /** Balance due at page load (total - paid). */
  balance: number;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  status: string;
  notes: string | null;
  lines: DocLine[];
}

interface Props {
  docId: string;
  doc: DocInfo;
}

interface RazorpayPaymentResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  razorpay_payment_method?: string;
}

interface RazorpayOptions {
  key: string;
  amount?: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { contact: string; email: string; name: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
  handler: (response: RazorpayPaymentResponse) => Promise<void>;
}

interface RazorpayCheckout {
  open(): void;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
}

type Step = 'login' | 'otp' | 'pay' | 'processing' | 'success' | 'error';

// ── Helpers ──────────────────────────────────────────────────────────────────

const INR = (n: number) =>
  n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

function isEmail(s: string) {
  return s.includes('@');
}

async function loadRazorpayScript(): Promise<void> {
  if ((window as RazorpayWindow).Razorpay) return;
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = reject;
    document.body.appendChild(s);
  });
}

// ── Sub-components ───────────────────────────────────────────────────────────

function Brand() {
  return (
    <div className="text-center py-6">
      <span className="text-2xl font-extrabold tracking-wide text-slate-900">RAPID</span>
      <span className="text-2xl font-extrabold tracking-wide text-emerald-500">CIRCUITRY</span>
      <div className="text-xs text-slate-400 mt-0.5">Electronics &amp; Engineering</div>
    </div>
  );
}

function InvoiceCard({ doc, currentBalance }: { doc: DocInfo; currentBalance: number }) {
  const typeLabel =
    doc.docType === 'proforma'
      ? 'Proforma Invoice'
      : doc.docType === 'tax_invoice'
        ? 'Tax Invoice'
        : 'Invoice';
  const fullyPaid = currentBalance <= 0.001;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Header */}
      <div className="bg-slate-900 px-6 py-4 flex items-center justify-between">
        <div>
          <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">
            {typeLabel}
          </div>
          <div className="text-white font-mono text-base font-semibold mt-0.5">{doc.docNumber}</div>
        </div>
        <div className="text-right">
          {fullyPaid ? (
            <span className="bg-emerald-500 text-white text-xs font-bold px-3 py-1 rounded-full">
              Paid in Full
            </span>
          ) : doc.paid > 0 ? (
            <span className="bg-amber-400 text-slate-900 text-xs font-bold px-3 py-1 rounded-full">
              Partially Paid
            </span>
          ) : (
            <span className="bg-amber-400 text-slate-900 text-xs font-bold px-3 py-1 rounded-full">
              Payment Due
            </span>
          )}
        </div>
      </div>

      {/* Customer */}
      <div className="px-6 pt-4 pb-2">
        <div className="text-xs text-slate-400 uppercase tracking-wider">Billed to</div>
        <div className="text-slate-900 font-semibold text-sm mt-0.5">{doc.customerName}</div>
      </div>

      {/* Line items */}
      <div className="px-6 pb-2">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-100">
              <th className="text-left py-2 text-xs text-slate-400 font-medium">Description</th>
              <th className="text-right py-2 text-xs text-slate-400 font-medium">Qty</th>
              <th className="text-right py-2 text-xs text-slate-400 font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l) => (
              <tr
                key={`${l.description}-${l.qty}-${l.lineTotal}`}
                className="border-b border-slate-50"
              >
                <td className="py-2 text-slate-700 text-xs">{l.description}</td>
                <td className="py-2 text-right text-slate-500 text-xs">{l.qty}</td>
                <td className="py-2 text-right text-slate-700 text-xs">{INR(l.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="px-6 pb-4 space-y-1">
        {doc.cgst > 0 && (
          <div className="flex justify-between text-xs text-slate-500">
            <span>CGST</span>
            <span>{INR(doc.cgst)}</span>
          </div>
        )}
        {doc.sgst > 0 && (
          <div className="flex justify-between text-xs text-slate-500">
            <span>SGST</span>
            <span>{INR(doc.sgst)}</span>
          </div>
        )}
        {doc.igst > 0 && (
          <div className="flex justify-between text-xs text-slate-500">
            <span>IGST</span>
            <span>{INR(doc.igst)}</span>
          </div>
        )}
        <div className="flex justify-between text-xs text-slate-500 pt-2 border-t border-slate-200">
          <span>Invoice Total</span>
          <span className="font-semibold text-slate-700">{INR(doc.total)}</span>
        </div>
        {doc.paid > 0 && (
          <div className="flex justify-between text-xs text-emerald-600">
            <span>Paid so far</span>
            <span className="font-semibold">- {INR(doc.paid)}</span>
          </div>
        )}
        <div className="flex justify-between items-center pt-1">
          <span className="text-slate-900 font-bold text-sm">Amount Due</span>
          <span
            className={`font-extrabold text-xl ${currentBalance <= 0.001 ? 'text-emerald-600' : 'text-emerald-600'}`}
          >
            {currentBalance <= 0.001 ? 'Paid in Full' : INR(currentBalance)}
          </span>
        </div>
      </div>

      {doc.notes && (
        <div className="px-6 pb-4">
          <div className="bg-slate-50 rounded-lg px-4 py-2.5 text-xs text-slate-500 border-l-2 border-slate-300">
            {doc.notes}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function PaymentPage({ docId, doc }: Props) {
  const initiallyPaidFull = doc.balance <= 0.001;
  const [step, setStep] = React.useState<Step>(initiallyPaidFull ? 'success' : 'login');
  const [identifier, setIdentifier] = React.useState('');
  const [otpVia, setOtpVia] = React.useState<'email' | 'sms'>('email');
  const [otp, setOtp] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  // Mutable balance — updated client-side after a successful payment
  const [currentBalance, setCurrentBalance] = React.useState(doc.balance);
  const [currentPaid, setCurrentPaid] = React.useState(doc.paid);

  // Amount the user wants to pay (defaults to balance due)
  const [payAmount, setPayAmount] = React.useState<string>(
    doc.balance > 0 ? doc.balance.toFixed(2) : '',
  );

  const parsedPayAmount = Number.parseFloat(payAmount);
  const validPayAmount =
    Number.isFinite(parsedPayAmount) &&
    parsedPayAmount > 0 &&
    parsedPayAmount <= currentBalance + 0.001;

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/pay/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), docId }),
      });
      const json = (await res.json()) as { ok: boolean; via?: 'email' | 'sms'; error?: string };
      if (!json.ok) {
        setError(json.error ?? 'Failed to send OTP');
        return;
      }
      setOtpVia(json.via ?? (isEmail(identifier) ? 'email' : 'sms'));
      setStep('otp');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!otp.trim()) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/pay/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), otp: otp.trim(), docId }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        setError(json.error ?? 'Incorrect OTP');
        return;
      }
      setStep('pay');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handlePay() {
    setError('');
    setLoading(true);
    try {
      await loadRazorpayScript();

      // Clamp amount to max balance (server will also clamp, but be friendly client-side)
      const amountToSend = Math.min(Math.max(parsedPayAmount, 0), currentBalance);

      const orderRes = await fetch('/api/pay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId, amount: amountToSend }),
      });
      const order = (await orderRes.json()) as {
        ok: boolean;
        orderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        total?: number;
        paid?: number;
        balance?: number;
        error?: string;
      };
      if (!order.ok || !order.orderId || !order.keyId) {
        setError(order.error ?? 'Failed to create payment order');
        setLoading(false);
        return;
      }

      setStep('processing');

      const rzpOptions = {
        key: order.keyId,
        amount: order.amount,
        currency: order.currency ?? 'INR',
        name: 'Rapid Circuitry',
        description: `Advance Payment — ${doc.docNumber}`,
        order_id: order.orderId,
        prefill: {
          contact: isEmail(identifier) ? '' : identifier,
          email: isEmail(identifier) ? identifier : '',
          name: doc.customerName,
        },
        theme: { color: '#10B981' },
        modal: {
          ondismiss: () => {
            setStep('pay');
            setLoading(false);
          },
        },
        handler: async (response: RazorpayPaymentResponse) => {
          try {
            const verifyRes = await fetch('/api/pay/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                docId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                paymentMethod: response.razorpay_payment_method,
              }),
            });
            const result = (await verifyRes.json()) as { ok: boolean; error?: string };
            if (result.ok) {
              // Update balance client-side: amount paid this time = order amount in paise / 100
              const paidThisTime = (order.amount ?? 0) / 100;
              const newPaid = Math.round((currentPaid + paidThisTime) * 100) / 100;
              const newBalance = Math.max(0, Math.round((doc.total - newPaid) * 100) / 100);
              setCurrentPaid(newPaid);
              setCurrentBalance(newBalance);
              setStep('success');
            } else {
              setError(
                result.error ?? 'Payment could not be verified. Please contact Rapid Circuitry.',
              );
              setStep('error');
            }
          } catch {
            setError(
              'Payment was processed but confirmation failed. Please contact Rapid Circuitry with your payment ID.',
            );
            setStep('error');
          }
        },
      };

      const Razorpay = (window as RazorpayWindow).Razorpay;
      if (!Razorpay) {
        throw new Error('Razorpay checkout failed to load');
      }
      const rzp = new Razorpay(rzpOptions);
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment initialisation failed');
      setLoading(false);
      setStep('pay');
    }
  }

  // ── Success ──────────────────────────────────────────────────────────────
  if (step === 'success') {
    const paidInFull = currentBalance <= 0.001;
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-10 max-w-md w-full text-center">
          <Brand />
          <div className="text-5xl mb-4">{paidInFull ? '🎉' : '✅'}</div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">
            {paidInFull ? 'Thank You!' : 'Payment Received!'}
          </h1>
          <p className="text-slate-500 text-sm leading-relaxed">
            {paidInFull
              ? `${doc.docNumber} is now fully paid. We truly appreciate your business — your tax invoice will be emailed to you shortly. It's been a pleasure working with you!`
              : `Thank you! Your payment for ${doc.docNumber} has been recorded. Amount still due: ${INR(currentBalance)}.`}
          </p>
          {paidInFull && (
            <div className="mt-4 bg-emerald-50 rounded-xl px-4 py-3 text-sm text-emerald-800 font-medium">
              Payment complete — nothing more is due. 🙏
            </div>
          )}
          {!paidInFull && (
            <div className="mt-4 bg-amber-50 rounded-xl px-4 py-3 text-sm text-amber-800 font-medium">
              Remaining balance: {INR(currentBalance)}
            </div>
          )}
          <div className="mt-6 text-xs text-slate-400">
            For queries:{' '}
            <a href="mailto:accounts@rapidcircuitry.com" className="text-emerald-600 underline">
              accounts@rapidcircuitry.com
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 py-8 px-4">
      <div className="max-w-lg mx-auto space-y-4">
        <Brand />
        <InvoiceCard doc={doc} currentBalance={currentBalance} />

        {/* Auth + pay card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          {/* Step: login */}
          {step === 'login' && (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Verify your identity to pay</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Enter the email address or mobile number on file for this invoice. We'll send a
                  one-time code.
                </p>
              </div>
              <div>
                <label
                  htmlFor="identifier"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Email or Mobile Number
                </label>
                <input
                  id="identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setError('');
                  }}
                  placeholder="e.g. john@example.com or 9876543210"
                  autoComplete="email tel"
                  disabled={loading}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent disabled:opacity-50"
                  required
                />
              </div>
              {error && <p className="text-red-600 text-xs">{error}</p>}
              <button
                type="submit"
                disabled={loading || !identifier.trim()}
                className="w-full py-3 px-4 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-colors"
              >
                {loading ? 'Sending…' : 'Send OTP'}
              </button>
            </form>
          )}

          {/* Step: OTP verification */}
          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Enter your OTP</h2>
                <p className="text-sm text-slate-500 mt-1">
                  A 6-digit code was sent to your {otpVia === 'email' ? 'email' : 'mobile'}{' '}
                  <strong className="text-slate-700">{identifier}</strong>.
                </p>
              </div>
              <div>
                <label htmlFor="otp" className="block text-xs font-medium text-slate-600 mb-1">
                  OTP Code
                </label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, ''));
                    setError('');
                  }}
                  placeholder="6-digit code"
                  disabled={loading}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 font-mono tracking-widest placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent disabled:opacity-50"
                  required
                />
              </div>
              {error && <p className="text-red-600 text-xs">{error}</p>}
              <button
                type="submit"
                disabled={loading || otp.length < 6}
                className="w-full py-3 px-4 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-colors"
              >
                {loading ? 'Verifying…' : 'Verify OTP'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('login');
                  setOtp('');
                  setError('');
                }}
                className="w-full text-sm text-slate-400 hover:text-slate-600"
              >
                Use a different contact
              </button>
            </form>
          )}

          {/* Step: pay */}
          {(step === 'pay' || step === 'processing') && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Ready to pay</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Paying as <strong className="text-slate-700">{identifier}</strong>.<br />
                  UPI, cards, net banking &amp; wallets accepted.
                </p>
              </div>

              {/* Balance summary */}
              <div className="bg-slate-50 rounded-xl px-4 py-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-500">
                  <span>Invoice Total</span>
                  <span>{INR(doc.total)}</span>
                </div>
                {currentPaid > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Paid so far</span>
                    <span>- {INR(currentPaid)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>Amount Due</span>
                  <span>{INR(currentBalance)}</span>
                </div>
              </div>

              {/* Amount input */}
              <div>
                <label
                  htmlFor="pay-amount"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Amount to pay now (max {INR(currentBalance)})
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm font-medium">
                    ₹
                  </span>
                  <input
                    id="pay-amount"
                    type="number"
                    min="1"
                    max={currentBalance}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => {
                      setPayAmount(e.target.value);
                      setError('');
                    }}
                    disabled={loading || step === 'processing'}
                    className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent disabled:opacity-50"
                  />
                </div>
                {!validPayAmount && payAmount !== '' && (
                  <p className="text-red-500 text-xs mt-1">
                    Enter an amount between ₹1 and {INR(currentBalance)}.
                  </p>
                )}
              </div>

              {error && <p className="text-red-600 text-xs">{error}</p>}
              <button
                type="button"
                onClick={handlePay}
                disabled={loading || step === 'processing' || !validPayAmount}
                className="w-full py-3.5 px-4 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-colors flex items-center justify-center gap-2"
              >
                {step === 'processing' ? (
                  <>
                    <span className="animate-spin">⟳</span> Processing…
                  </>
                ) : (
                  `Pay ${validPayAmount ? INR(parsedPayAmount) : ''} via Razorpay`
                )}
              </button>
              <p className="text-center text-xs text-slate-400">
                Secured by Razorpay · PCI-DSS compliant
              </p>
            </div>
          )}

          {/* Step: error */}
          {step === 'error' && (
            <div className="space-y-4 text-center">
              <div className="text-4xl">❌</div>
              <h2 className="text-base font-bold text-slate-900">Payment issue</h2>
              {error && <p className="text-red-600 text-sm">{error}</p>}
              <p className="text-slate-500 text-sm">
                Please contact us at{' '}
                <a href="mailto:accounts@rapidcircuitry.com" className="text-emerald-600 underline">
                  accounts@rapidcircuitry.com
                </a>
              </p>
              <button
                type="button"
                onClick={() => {
                  setStep('pay');
                  setError('');
                }}
                className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-sm"
              >
                Try again
              </button>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-slate-400 pb-6">
          This is a secure payment link for {doc.docNumber} · Rapid Circuitry
        </p>
      </div>
    </div>
  );
}
