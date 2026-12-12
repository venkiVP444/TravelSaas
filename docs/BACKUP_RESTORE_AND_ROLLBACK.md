# V4Journey — PostgreSQL Backup, Restore & Rollback Guide

> **Safety Rule:** NEVER overwrite development or production databases during a restore drill. Always restore into an isolated test database first.

## 1. Automated / Manual Backup (`pg_dump`)

```powershell
# Custom-format compressed backup (PostgreSQL 18)
$pgBin = "C:\Program Files\PostgreSQL\18\bin"
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupFile = "backups\travelsaas_$timestamp.dump"
New-Item -ItemType Directory -Force -Path "backups" | Out-Null
& "$pgBin\pg_dump.exe" -h 127.0.0.1 -p 5433 -U postgres -F c -b -v -f $backupFile travelsaas_dev
```

## 2. Backup Validation (`pg_restore --list`)

```powershell
& "$pgBin\pg_restore.exe" --list $backupFile | Select-Object -First 40
```

Confirm exit code `0` and that core tables (`Tenants`, `Users`, `Trips`, `BookingRequests`, `BookingPayments`, `PaymentWebhookEvents`, `BookingRefunds`, `NotificationOutbox`, `Payments`) are listed.

## 3. Isolated Restore Drill (`travelsaas_restore_test`)

```powershell
& "$pgBin\psql.exe" -h 127.0.0.1 -p 5433 -U postgres -c "DROP DATABASE IF EXISTS travelsaas_restore_test;"
& "$pgBin\psql.exe" -h 127.0.0.1 -p 5433 -U postgres -c "CREATE DATABASE travelsaas_restore_test ENCODING 'UTF8';"
& "$pgBin\pg_restore.exe" -h 127.0.0.1 -p 5433 -U postgres -d travelsaas_restore_test -v $backupFile
```

## 4. Data Integrity Verification Queries

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;

SELECT
  (SELECT COUNT(*) FROM "Tenants") AS tenants,
  (SELECT COUNT(*) FROM "Trips") AS trips,
  (SELECT COUNT(*) FROM "Payments") AS payments,
  (SELECT COUNT(*) FROM "BookingRequests") AS bookings,
  (SELECT COUNT(*) FROM "__EFMigrationsHistory") AS migrations;
```

## 5. Cleanup Test Database (After Verification)

```powershell
& "$pgBin\psql.exe" -h 127.0.0.1 -p 5433 -U postgres -c "DROP DATABASE IF EXISTS travelsaas_restore_test;"
```

## 6. EF Core Migration Rollback & Replay Strategy

1. **Before deploying a new migration:** Take a `pg_dump` backup as in Section 1.
2. **Rollback one migration:**
   ```powershell
   dotnet ef database update <PreviousMigrationName> --project backend\TravelSaas.Api\TravelSaas.Api.csproj
   ```
   Current migration prior to `AddWebhookRefundAndNotificationOutbox` is `20261212100325_AddUserInvitationsAndPasswordReset`.
3. **Replay forward:**
   ```powershell
   dotnet ef database update --project backend\TravelSaas.Api\TravelSaas.Api.csproj
   ```
4. **Application Rollback:** Redeploy previous container/publish artifact from tag/commit (e.g. `59b659b`), verify `/health/ready`, and only roll back schema if the previous binary is incompatible with additive columns/tables.
