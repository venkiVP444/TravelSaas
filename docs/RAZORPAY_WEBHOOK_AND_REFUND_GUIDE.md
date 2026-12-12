# V4Journey — Razorpay Sandbox, Webhook & Refund Setup Guide

> **Security Rule:** NEVER commit `KeyId`, `KeySecret`, or `WebhookSecret` to Git or expose `KeySecret` / `WebhookSecret` in Angular frontend code.

## 1. Environment Variables

Set these in your server/container secret manager (matching `.env.production.example`):

```env
Payments__Provider=Razorpay
Payments__Razorpay__KeyId=<rzp_test_... or rzp_live_...>
Payments__Razorpay__KeySecret=<RAZORPAY_KEY_SECRET>
Payments__Razorpay__WebhookSecret=<RAZORPAY_WEBHOOK_SECRET>
```

## 2. Payment Endpoints Implemented

| Method & Route | Auth | Purpose |
| --- | --- | --- |
| `POST /api/public/trips/{slug}/payment/initiate` | Public (Rate-limited) | Creates Razorpay Order (`amount` in paise, `currency: INR`, idempotency key) |
| `POST /api/public/trips/{slug}/payment/verify` | Public (Rate-limited) | Verifies Razorpay Checkout signature (`HMAC-SHA256("{order_id}\|{payment_id}", KeySecret)`) |
| `POST /api/public/payments/Razorpay/callback` | Public (Signed Webhook) | Verifies `X-Razorpay-Signature` (`HMAC-SHA256(rawBody, WebhookSecret)`) with raw UTF-8 body |
| `POST /api/payments/bookings/{bookingPaymentId}/refund` | `AgencySettings` | Initiates full/partial refund via Razorpay API; keeps status `Pending` until webhook confirms |
| `GET /api/payments/reconciliation` | `AgencyRead` | Settlement, capture, refund, webhook duplicate/failure summary |
| `GET /api/payments/webhooks` | `AgencySettings` | Tenant-scoped webhook event ledger (no raw PII stored) |
| `GET /api/payments/notifications` | `AgencySettings` | Tenant-scoped email/SMS delivery outbox (recipients masked) |

## 3. Configuring the Public HTTPS Webhook in Razorpay Dashboard

1. Deploy `TravelSaas.Api` behind an **HTTPS-only** reverse proxy (TLS 1.2/1.3) with `ASPNETCORE_ENVIRONMENT=Production`.
2. Ensure reverse proxy preserves the raw request body and passes the `X-Razorpay-Signature` and `X-Razorpay-Event-Id` headers intact.
3. In **Razorpay Dashboard → Settings → Webhooks → Add New Webhook**:
   - **Webhook URL:** `https://<YOUR_API_DOMAIN>/api/public/payments/Razorpay/callback`
   - **Secret:** Generate a strong 32+ character random secret and set it as `Payments__Razorpay__WebhookSecret`.
   - **Active Events:**
     - `payment.captured`
     - `payment.failed`
     - `payment.cancelled`
     - `refund.processed`
     - `refund.failed`
4. Verify health/readiness probes before enabling traffic:
   - `GET https://<YOUR_API_DOMAIN>/health`
   - `GET https://<YOUR_API_DOMAIN>/health/ready`

## 4. Duplicate & Idempotency Guarantees

- **Webhook Deduplication:** Every incoming event is persisted in `PaymentWebhookEvents` with a UNIQUE constraint on `(Provider, EventId)`. Repeated deliveries increment `AttemptCount` and return `200 OK { status: "duplicate" }`.
- **Payment Confirmation Idempotency:** Runs inside a `Serializable` database transaction, validates exact `amount` (paise) and `currency` (`INR`), verifies seat availability, and prevents duplicate `TripMembers` or `Payment` ledger rows.
- **Refund Idempotency:** Every refund initiation has a UNIQUE `(TenantId, IdempotencyKey)` and webhook processing checks `ProviderRefundId` before mutating balances, seats, or ledger rows.
- **Unverified Payments Never Confirm:** Missing or invalid signatures return `401 Unauthorized` and never mutate booking status or seat inventory.

## 5. Monitoring & Alerts

Monitor:
- `GET /api/payments/reconciliation` → alert if:
  - `WebhookEventsFailed > 0`
  - `RefundsFailed > 0`
  - `UnreconciledSeatOrWindowIssues > 0`
- Reverse proxy HTTP `401`/`5xx` spike on `/api/public/payments/Razorpay/callback`.
- `/health/ready` returning `503`.
