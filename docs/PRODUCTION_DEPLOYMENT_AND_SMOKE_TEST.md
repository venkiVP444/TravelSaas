# V4Journey — Production Deployment & Smoke Test Guide

## 1. Prerequisites
- Linux/Windows host with .NET 10 ASP.NET Core Runtime
- PostgreSQL 18 (TLS enabled, automated daily `pg_dump` backups)
- HTTPS-only reverse proxy (Nginx / Caddy / Azure Front Door / Cloudflare)
- Secret manager populated from `.env.production.example`

## 2. Reverse Proxy Configuration (Nginx Example)

```nginx
server {
    listen 443 ssl http2;
    server_name api.v4journey.com;

    ssl_certificate     /etc/ssl/certs/v4journey.crt;
    ssl_certificate_key /etc/ssl/private/v4journey.key;
    ssl_protocols       TLSv1.2 TLSv1.3;

    client_max_body_size 20m;

    location / {
        proxy_pass         http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header   Host $host;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto https;
        proxy_set_header   X-Razorpay-Signature $http_x_razorpay_signature;
        proxy_set_header   X-Razorpay-Event-Id $http_x_razorpay_event_id;
        proxy_request_buffering off;
    }
}
```

> Preserving the raw request body (`proxy_request_buffering off`) and forwarding `X-Razorpay-Signature` is mandatory for Razorpay webhook HMAC-SHA256 verification.

## 3. Build & Publish Commands

```powershell
# Backend Release publish
dotnet publish backend\TravelSaas.Api\TravelSaas.Api.csproj -c Release -o backend\publish

# Frontend production bundle
npm run build --prefix TravelSaasClient
```

## 4. Production Startup Verification Gates

The API intentionally **fails fast at startup** in `Production` if:
- `ConnectionStrings__DefaultConnection` is missing or placeholder
- `Jwt__Secret` is missing, default, or `< 32` chars
- `Cors__AllowedOrigins` is empty or `*`
- `Notifications__EmailProvider` or `Notifications__SmsProvider` is set to `LocalTest`
- `Storage__Provider=S3` and `Storage__S3__Bucket` is empty

## 5. Production Smoke Test Checklist

1. `GET https://api.v4journey.com/health` → `200 OK` (`status: "Healthy"`)
2. `GET https://api.v4journey.com/health/ready` → `200 OK` (`databaseCanConnect: true`, `storageReady: true`)
3. `GET https://api.v4journey.com/api/trips` (anonymous) → `401 Unauthorized`
4. `POST https://api.v4journey.com/api/public/payments/Razorpay/callback` (unsigned) → `401 Unauthorized`
5. Register/Login → create trip → publish → open public slug without auth → submit booking
6. Initiate Razorpay payment → verify signed webhook (`payment.captured`) → confirm booking & seat count
7. Verify invoice & booking confirmation PDF download + signed URL expiry check
8. Trigger sandbox partial & full refund → verify `refund.processed` webhook, ledger, and seat release
9. Verify SMTP email & Twilio SMS delivery statuses in `GET /api/payments/notifications`
10. Check `GET /api/payments/reconciliation` → `webhookEventsFailed == 0`, `refundsFailed == 0`
11. Confirm automated backup runs and isolated restore succeeds per `docs/BACKUP_RESTORE_AND_ROLLBACK.md`
