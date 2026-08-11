# ADR-007 — PWA + Web Push for Approvals (No Native iOS/Android in v1)

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §4 Approvals](../development-plan.md) · [SPRINT_05](../sprints/SPRINT_05.md) · [ADR-004](ADR-004-authjs-email-otp.md) · [onboard-new-user runbook](../runbooks/onboard-new-user.md) |

---

## Context

The CEO needs to approve high-value transactions from his phone without being at a desk:
- Purchase Orders > ₹50,000
- Vendor invoices > ₹2,00,000
- Outbound payments > ₹1,00,000
- Customer credit limit overrides

The approval must arrive as a push notification, show enough context to decide (vendor, amount, purpose), and be actionable with a single tap (approve / reject with optional comment) — without requiring navigation to a browser tab.

The question is whether to build a native iOS/Android app or use the PWA + Web Push stack already implied by the Next.js deployment.

---

## Decision

Deliver the CEO approval interface as a **Progressive Web App (PWA)** with **Web Push notifications (VAPID)** in v1. No native iOS or Android app. The Next.js app includes a service worker, Web App Manifest, and a VAPID-based push subscription flow. Approvals are handled via a PWA screen accessible offline.

---

## Rationale

**Why PWA is sufficient for v1:**

- **iOS PWA Web Push is available since iOS 16.4** (March 2023). Aditya's iPhone running iOS 16.4+ can receive Web Push from a PWA installed to the home screen. This was the last major barrier to PWA push on iOS — it no longer exists.
- **Single codebase**: The Next.js app already runs in the browser; adding a service worker + manifest + VAPID push subscription is approximately 2 days of work. A native app is 4–8 weeks of separate development (React Native or Swift/Kotlin), a separate App Store submission (2–7 days Apple review), and ongoing maintenance of a third deploy target.
- **Approval use case is simple**: The CEO approval screen needs a notification payload (who, what, amount), a context card, and two buttons (Approve / Reject). This is well within PWA capability. It does not require camera, biometrics, or deep OS integration in v1.
- **Install friction is manageable for a single CEO user**: Aditya installs the PWA once via Safari "Add to Home Screen". Subsequent pushes arrive like native notifications. For a 1-user approval flow, App Store distribution overhead is unjustifiable.
- **No App Store dependency**: Native apps require Apple Developer Program ($99/year), review approval (which can take days and be rejected), and App Store guideline compliance. The PWA has none of these constraints.

**Web Push (VAPID) implementation:**
- VAPID keys are generated once at setup and stored as environment secrets — see [secret-rotation runbook](../runbooks/secret-rotation.md).
- Push payloads are encrypted end-to-end per the browser standard; Caropet's server never stores the decrypted payload after dispatch.
- The service worker handles notification display and routes tap events to the correct approval URL, even if the app tab is not open.
- Push subscriptions are stored in `app_notification` (`channel = 'push'`); the endpoint is device-specific and refreshes automatically on re-install.

**Fallback for push delivery failure:**
- If push is not delivered within 2 minutes of the approval event, the system falls back to an email notification via Resend with a magic-link approve/reject URL (Auth.js single-use token, same session validation as [ADR-004](ADR-004-authjs-email-otp.md)).
- This covers offline device, expired VAPID subscription, or iOS battery optimization blocking push.

---

## Consequences

**Positive**
- Zero additional deploy target — PWA runs from the same Vercel deployment as the web app.
- No App Store dependency, no review delays, no $99/year Apple Developer Program for v1.
- iOS 16.4+ Web Push confirmed working for the primary use case.
- Service worker enables offline viewing of the approval queue without connectivity.

**Negative / Risks**
- iOS PWA push requires Aditya to install the PWA via Safari (not Chrome on iOS) and grant notification permission. One-time setup documented in [onboard-new-user runbook](../runbooks/onboard-new-user.md).
- Web Push delivery is best-effort; push services (Apple APNs, Google FCM) do not guarantee delivery timing. Mitigated by the email fallback.
- PWA cannot use Face ID / Touch ID for the approval action in v1 (WebAuthn on PWA is available but adds scope; Phase 4 addition).
- If Caropet adds mobile-heavy use cases requiring camera (delivery confirmation, receipt capture), a native app becomes more justifiable. Revisit at Phase 3 assessment.

---

## Revisit Triggers

- A second approver has an Android device where Web Push does not work reliably in their browser configuration.
- Approval use cases expand to require camera access that PWA camera API handles poorly for the workflow.
- Phase 3 portal users (external clients/vendors) need mobile-native UX to drive adoption at scale.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| React Native (Expo) | Third deploy target; App Store review; 4–8 weeks additional build; no shared component code with Next.js web |
| Native Swift (iOS only) | Same overhead as React Native; excludes Android; no shared code |
| Email-only approvals | No push; CEO must check email proactively; unacceptable latency for time-sensitive POs |
| WhatsApp Business API | Phase 4 option; requires Meta approval process; per-message cost; not suitable as v1 primary channel |
| Telegram / Slack bot | External service dependency for a core workflow; CEO preference is push + email, not messaging apps |
