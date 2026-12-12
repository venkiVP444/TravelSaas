# V4Journey — Production Configuration Checklist

Copy placeholders from `.env.production.example` into your deployment secret manager (Azure Key Vault / AWS Secrets Manager / Kubernetes Secrets). **Never commit real secrets.**

## Required Environment Variables

- [ ] `ASPNETCORE_ENVIRONMENT=Production`
- [ ] `DatabaseProvider=PostgreSQL`
- [ ] `ConnectionStrings__DefaultConnection` (TLS `SSL Mode=Require`, least-privilege DB user, connection pooling enabled)
- [ ] `Jwt__Secret` (cryptographically random, >= 32 chars — startup fails in Production if default/weak)
- [ ] `Jwt__Issuer` & `Jwt__Audience` (exact HTTPS origins)
- [ ] `Cors__AllowedOrigins` (explicit semicolon-separated HTTPS origins — startup fails in Production if empty or `*`)
- [ ] `SeedDemoData=false` (never seed demo accounts in Production)
- [ ] `Payments__Provider=Razorpay`
- [ ] `Payments__Razorpay__KeyId`
- [ ] `Payments__Razorpay__KeySecret`
- [ ] `Payments__Razorpay__WebhookSecret`
- [ ] `Notifications__EmailProvider=SMTP`
- [ ] `Notifications__SMTP__Host`, `Port` (`587`), `Username`, `Password`, `From`, `EnableSsl=true`
- [ ] `Notifications__SmsProvider=Twilio`
- [ ] `Notifications__Twilio__AccountSid`, `AuthToken`, `From`
- [ ] `Storage__Provider=S3` (requires real S3 SDK implementation & bucket credentials — see note below) or `Storage__Provider=Local` with persistent encrypted volume at `Storage__LocalRootPath`
- [ ] `Storage__SigningSecret` (dedicated secret for signed PDF download URLs; falls back to `Jwt__Secret` if unset)

## Verification Gates Before Go-Live

- [ ] HTTPS-only termination with HSTS and `X-Forwarded-Proto` forwarding configured
- [ ] `/health` and `/health/ready` monitored with uptime alerts
- [ ] Daily automated `pg_dump` backups with periodic isolated restore verification
- [ ] Razorpay live webhook registered and test event verified returning `200 OK`
- [ ] SMTP TLS test email and Twilio test SMS verified with real credentials
- [ ] S3-compatible bucket upload/signed-GET tested if moving beyond persistent Local volume (`S3CompatibleBlobStorageService` currently logs simulated uploads and requires real AWS/MinIO SDK wiring before enabling `Storage__Provider=S3`)
