# TravelSaas (V4Journey) — Complete System, UI/UX & Engineering Knowledge Base

> **Audience**: Software Engineers, Architects, QA Engineers, Product Designers, and DevOps Engineers onboarding onto **TravelSaas**.  
> **Scope**: End-to-end functional architecture, UI/UX design system, technology stack, multi-tenant PostgreSQL database design, API surface, security posture, and engineering fixes/upgrades implemented to bring the platform to commercial SaaS readiness.

---

## 1. Executive Summary & Architecture Overview

**TravelSaas** (branded in demo data as **V4Journey**) is a multi-tenant B2B SaaS platform built for travel agencies and tour operators to manage end-to-end trip operations: trip planning, multi-day itineraries, traveller bookings & payments, team member assignments, fleet/vendor resource allocation (Own vs. Partner), dynamic custom fields, public trip publishing, and commercial profit/margin tracking.

### Architectural Style: Multi-Tenant Modular Monolith
- **Single Deployable Backend**: ASP.NET Core (.NET 10) Web API organized by domain controllers, DTOs, entities, middleware, and storage/auth services.
- **Single-Page Frontend**: Angular 21 standalone components using Signals, reactive/template-driven forms, and a custom dark-mode SaaS design system.
- **Database**: PostgreSQL 18 via Entity Framework Core (`Npgsql.EntityFrameworkCore.PostgreSQL`), with automatic EF Core global query filters for tenant isolation and `jsonb` storage for dynamic schema attributes.

```mermaid
flowchart LR
    Browser["Angular 21 SPA (Port 4200)"] -->|"JWT + REST JSON (/api/*)"| API["ASP.NET Core .NET 10 API (Port 5000)"]
    API -->|"EF Core + Global Tenant Filter"| PG["PostgreSQL 18 (Port 5433)"]
    API -->|"Local / S3 Blob Storage"| Files["Uploads & Thumbnails"]
    PublicUser["Public Traveler"] -->|"GET /public/trips/:slug"| Browser
    API -->|"PublicTripDto (Redacted)"| PublicUser
```

---

## 2. Technology Stack

### Backend (`backend/TravelSaas.Api/TravelSaas.Api.csproj`)
- **Framework**: `.NET 10.0` (`net10.0`), ASP.NET Core Web API
- **ORM & Database**:
  - `Microsoft.EntityFrameworkCore` `10.0.10`
  - `Npgsql.EntityFrameworkCore.PostgreSQL` `10.0.0-preview.7` (Primary Dev/Prod)
  - `Microsoft.EntityFrameworkCore.Sqlite` & `InMemory` (available for isolated local tests only)
- **Authentication**: `Microsoft.AspNetCore.Authentication.JwtBearer` `10.0.10`
- **API Docs**: `Microsoft.AspNetCore.OpenApi` `10.0.9` (enabled in Development)
- **Serialization**: `System.Text.Json` with `JsonStringEnumConverter` globally registered in `Program.cs`

### Frontend (`TravelSaasClient/package.json`)
- **Framework**: Angular `^21.2.0` (Standalone Components, Angular Signals, `@angular/router`, `@angular/forms`)
- **Build & Tooling**: `@angular/cli` `^21.2.14`, TypeScript `~5.9.2`, SCSS, Vitest `^4.0.8`
- **Dev Proxy**: `TravelSaasClient/proxy.conf.json` forwards `/api` to `http://localhost:5000`

---

## 3. UI / UX Design System & Frontend Screens

### Visual Design Tokens (`TravelSaasClient/src/styles.scss`)
The UI follows a dark-mode commercial SaaS aesthetic derived from the Figma designs in `TravelSaas_Figma_Designs/`:

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-app` | `#0d0d12` | Application canvas background |
| `--bg-card` | `#15151c` | Elevated card & panel surfaces |
| `--bg-input` | `#1b1b24` | Input, select, textarea backgrounds |
| `--border-color` | `#262635` | Subtle structural card borders |
| `--primary` | `#ff4500` | Primary CTAs, active pills, badges, focus rings |
| `--text-main` | `#f3f3f8` | Primary typography |
| `--text-muted` | `#9c9cb2` | Secondary labels & metadata |
| `--success` | `#10b981` | Available / Paid / Own Fleet / Profit indicators |
| `--warning` | `#f59e0b` | Partial / Delayed / Warnings |
| `--danger` | `#ef4444` | Delete actions / Canceled / Errors |
| `--partner` | `#06b6d4` | Partner vendor badges |
| `--font-family` | `'Plus Jakarta Sans', system-ui, sans-serif` | Global UI font |

### Application Routes & Modules (`TravelSaasClient/src/app/app.routes.ts`)

| Route | Component | Auth Guard | Purpose |
| :--- | :--- | :--- | :--- |
| `/login` | `LoginComponent` | Public | Email/password authentication & JWT session setup |
| `/dashboard` | `DashboardComponent` | `authGuard` | Agency KPIs, revenue/profit metrics, active trip overview |
| `/trips` | `TripsListComponent` | `authGuard` | Paginated, searchable, filterable Trip Management table |
| `/trips/create` | `CreateTripComponent` | `authGuard` | 3-column Trip Creation Control Center |
| `/trips/:id/edit` | `CreateTripComponent` | `authGuard` | Full-hydration Edit Trip mode (preserves status & relations) |
| `/trips/:id` | `TripDetailsComponent` | `authGuard` | Deep trip view: itinerary, travellers, payments, team, resources, publish link |
| `/resources` | `OwnPartnersComponent` | `authGuard` | Dynamic Own & Partner resource registry (Vehicles, Hotels, Restaurants, Lodges) |
| `/team` | `TeamMembersComponent` | `authGuard` | Kanban Board & Table views for Guiders, Drivers, Staff, Helpers |
| `/team/:id` | `MemberDetailsComponent` | `authGuard` | Individual team member profile, assignments, and salary/payments |
| `/settings` | `SettingsComponent` | `authGuard` | Multi-tab configuration: Custom Fields, Resource Schemas, Org Profile, Trip Config, Tenancy |
| `/public/trips/:slug` | `PublicTripComponent` | Public | Public-facing shareable trip page (no auth required, redacted DTO) |

---

## 4. Core Functional Capabilities

### A. Trip Management & Lifecycle
- **Explicit Status Lifecycle (`TripStatus`)**: `Draft`, `Upcoming`, `Active`, `Completed`, `Canceled`, `Archived`.
  - Saving as **Draft** persists `Draft` (never overwritten by travel dates or defaulted to `Upcoming`).
  - Editing preserves the persisted status unless explicitly changed by the user.
- **Full Edit Hydration**: Opening `/trips/:id/edit` loads basic details, status, pricing (spends/margin/selling price), assigned team member IDs, allocated resource IDs, itinerary days, schedules, and custom field JSON.
- **Multi-Day Itinerary & Inline Schedules**:
  - Dedicated `TripItineraryDay` entities with sequential `DayNumber`, `Title`, and calculated `DayDate`.
  - Add Day, Move Day Up/Down, and Delete Day (with confirmation warning if schedules exist).
  - **Inline Schedule Creation (No Modal Popup)**: Expanding `+ Schedule` directly inside a day card captures Time, Activity Title, Activity Type (`Sightseeing`, `Transit`, `Meal`, `Accommodation`, `Leisure`), Status (`Scheduled`, `InProgress`, `Completed`, `Delayed`), Location, and Notes.
- **Commercial Pricing Engine**:
  - Separate Adult and Child pricing broken down into `Spends` (cost) + `Margin` (profit) = `Selling Price`, plus live Revenue & Gross Margin projections (`adultPrice * totalSeats`).

### B. Operations Allocation Center (Inside Create/Edit Trip)
- **Assign Team Members**: Interactive, clickable member cards with custom checkbox indicators, role-tinted avatars (`Driver`, `Guider`, `Staff`, `Helper`), live search by name/code/phone, role filter pills, and a top **Assigned** chip tray with `✕` removal.
- **Allocate Resources (Own & Partners)**: Interactive resource cards with resource type icons (`Vehicles`, `Hotels`, `Restaurants`, `Lodges`), `Own` vs. `Partner` badges, registration/vendor metadata, search, type filter pills, ownership dropdown, and a top **Allocated** chip tray.

### C. Traveller Management & Payments (`TripDetailsComponent`)
- Add travellers directly on a trip with structured fields:
  - `TravellerName`, numeric `Age`, `Gender` dropdown (`Female`, `Male`, `Non-Binary`, `Other`, `Prefer not to say`), `Contact`, `PickupLocation`, `DropLocation`, `PaidAmount`, `FoodInfo`, `PaymentStatus` (`Pending`, `Partial`, `Paid`, `Refunded`).
- Automatic seat & financial recalculation (`BookedSeats`, `AvailableSeats`, `BalanceAmount`, `TotalIncome`, `TotalProfit`).
- Delete traveller action with recalculation.

### D. Dynamic Custom Fields Architecture (`CustomFieldsController` & `SettingsComponent`)
- **Module-Scoped**: Fields are strictly partitioned by `TargetEntity` (`Trip`, `Traveller`, `TeamMember`, `Vehicle`, `Hotel`, `Restaurant`, `Lodge`, etc.).
- **Supported Field Types**: `text`, `number`, `currency`, `date`, `select`, `multiselect`, `email`, `phone`, `url`, etc., with a dropdown options builder, required/show-in-table toggles, default values, and sort ordering (`↑` / `↓`).
- **Safe Lifecycle (Soft Archive)**: Archiving a custom field sets `IsArchived = true` instead of deleting historical JSON values on existing trips/travellers. Re-creating a field with the same key reactivates and updates it cleanly.
- **PostgreSQL `jsonb`**: Dynamic values on `Trip.CustomFieldsJson` and `TripMember.CustomFieldsJson` are mapped to PostgreSQL `jsonb`.

### E. Own & Partners Resource Registry (`ResourcesController` & `OwnPartnersComponent`)
- Supports system and custom `ResourceType` schemas (`vehicle`, `hotel`, `restaurant`, `lodge`), each with its own `ResourceFieldDefinition` columns rendered dynamically in tables, drawers, and detail views.
- Distinguishes `Own` fleet from `Partner` vendors (with Partner Name, Contact No, Address, Insurance Period, and Status: `Available`, `InTrip`, `Maintenance`, `None`).

### F. Public Trip Publishing (`PublicTripsController` & `PublicTripComponent`)
- Publishing generates a `PublicSlug` and exposes a read-only public itinerary page (`/public/trips/:slug`).
- Uses a strict **`PublicTripDto`** that omits all internal financials (`Spends`, `Margin`, `TotalProfit`), private traveller PII, and internal team member details.

---

## 5. Backend API Surface (`backend/TravelSaas.Api/Controllers/`)

| Controller | Base Route | Responsibilities |
| :--- | :--- | :--- |
| `AuthController` | `/api/auth` | Login, JWT token issuance, user/tenant context (rate-limited via `AuthPolicy`) |
| `TripsController` | `/api/trips` | Paginated trip list, full detail hydration, create/update, publish/unpublish, days CRUD, inline schedules CRUD, travellers CRUD, team/resource assignment |
| `MembersController` | `/api/members` | Team member CRUD, role/status/search filtering, member detail & payment tracking |
| `ResourcesController` | `/api/resources` | Resource types & dynamic field schemas (`/types`), paginated resource CRUD, ownership/status/type filters |
| `CustomFieldsController` | `/api/custom-fields` | Module-scoped custom field CRUD, soft archive/restore (`PUT /{id}/archive`), drag/button reorder (`POST /reorder`) |
| `PaymentsController` | `/api/payments` | Payment recording & financial ledger |
| `DashboardController` | `/api/dashboard` | Aggregated tenant KPIs & summary metrics |
| `ActivityLogsController` | `/api/activity-logs` | Audit trail queries |
| `UploadsController` | `/api/uploads` | Tenant-scoped file upload & path-traversal-safe retrieval |
| `PublicTripsController` | `/api/public/trips` | Anonymous public trip lookup by `PublicSlug` |

### Health & Observability Endpoints (`Program.cs`)
- `GET /health` — Returns service status, active database provider, environment, and UTC timestamp.
- `GET /health/ready` — Verifies live PostgreSQL connectivity (`CanConnectAsync()`), returning `200` or `503`.

---

## 6. Database Schema, Multi-Tenancy & Security

### Entity Framework Core & PostgreSQL (`AppDbContext.cs`)
- **Tables**: `Tenants`, `Users`, `Trips`, `TripItineraryDays`, `TripItinerarySchedules`, `TripMembers`, `TripTeamAssignments`, `Members`, `ResourceTypes`, `ResourceFieldDefinitions`, `Resources`, `TripResourceAssignments`, `Payments`, `CustomFieldDefinitions`, `ActivityLogs`, `ConfigItems`.
- **Migrations**: Managed deterministically via EF Core Migrations (including `20261121123022_EnhanceTripAndCustomFields.cs`).
- **Unique Constraints & Indexes**:
  - `Tenants (Slug)`
  - `Users (TenantId, Email)`
  - `Trips (TenantId, TripCode)`
  - `Members (TenantId, MemberCode)`
  - `Resources (TenantId, Code)`
  - `ResourceTypes (TenantId, Key)`
  - `CustomFieldDefinitions (TenantId, TargetEntity, FieldKey)`
  - `Trips (PublicSlug)`

### Multi-Tenant Isolation & Security Controls
1. **Claim-Based Tenant Resolution**: `TenantService` resolves `CurrentTenantId` from authenticated JWT claims; EF Core global query filters (`HasQueryFilter(e => e.TenantId == CurrentTenantId)`) automatically scope every query. Cross-tenant ID lookups return `404 Not Found`.
2. **Production Secret Guard**: `Program.cs` throws a startup error in `Production` if `Jwt:Secret` is missing or still uses the development placeholder.
3. **Rate Limiting**: Fixed-window rate limiter (`AuthPolicy`: 15 requests/minute) protects authentication endpoints (`429 Too Many Requests`).
4. **Middleware Pipeline**:
   - `GlobalExceptionHandlerMiddleware` (prevents stack trace/secret leaks)
   - `CorrelationIdMiddleware` (generates & propagates request correlation IDs)
   - `SecurityHeadersMiddleware` (hardens HTTP response headers)
   - `ForwardedHeadersOptions` (supports reverse-proxy HTTPS termination)
5. **CORS**: Restricted via `Cors:AllowedOrigins` configuration (`http://localhost:4200;http://127.0.0.1:4200` in Development).

---

## 7. Key Bugs Fixed & Upgrades Implemented

| Area | Problem Observed | Root Cause | Solution Implemented |
| :--- | :--- | :--- | :--- |
| **Add Traveller `400 Bad Request`** | Submitting the Add Traveller form (e.g., `Punitha`, `28 / Female`, `Paid`) returned HTTP `400`. | Endpoint bound raw `TripMember` entity without `JsonStringEnumConverter`, and UI sent unstructured `"28 / Female"` text. | Registered `JsonStringEnumConverter` in `Program.cs`; created `AddTravellerRequest` DTO; split UI into numeric `Age` + `Gender` dropdown. |
| **Draft Forced to `Upcoming`** | Saving a trip as Draft displayed `Upcoming` in the table. | `CreateTripRequest` lacked `Status` and `CreateTrip` hardcoded `TripStatus.Upcoming`. | Added `Status` to DTOs/UI; `CreateTrip` and `UpdateTrip` persist the explicit lifecycle status without deriving from dates. |
| **Edit Trip Missing Data** | Clicking Edit Trip didn't hydrate existing values. | Incomplete mapping in `GetTripById` and component state initialization. | Updated `GetTripById` to return all fields, days, schedules, `assignedTeamMemberIds`, `assignedResourceIds`, and `customFieldsJson`; wired `loadTripForEdit`. |
| **Team & Resource Chips Not Clickable** | Clicking team member or resource options in Create Trip did nothing. | `.chip-option input[type="checkbox"]` had `display: none`, blocking label click dispatch in Chromium, plus in-place array `.push()` didn't trigger change detection. | Redesigned into interactive cards with direct `(click)` handlers, custom checkboxes, search/filter pills, top selection trays, and immutable array updates (`[...arr, id]`). |
| **Itinerary Schedule UX** | Adding a schedule opened an intrusive modal popup and lacked day management. | Legacy schedule modal and flat schedule array. | Added `TripItineraryDay` entity, Move Up/Down, Delete Day confirmation, and an **inline schedule form** directly inside each day card. |
| **Custom Field Re-creation `500`** | Re-creating a previously archived custom field threw a PostgreSQL unique constraint error (`23505`). | `CreateField` only checked `!f.IsArchived`, colliding with archived rows on `(TenantId, TargetEntity, FieldKey)`. | Updated `CreateField` to reactivate and update existing archived definitions instead of inserting duplicates. |
| **Infrastructure & Launcher** | Needed production PostgreSQL 18 setup and easy local startup. | Initial SQLite usage and PowerShell quote syntax issue in `run-local.ps1`. | Migrated to PostgreSQL 18 (`Npgsql`), separated `appsettings.*.json`, and fixed `run-local.ps1` using single-quoted strings and `Join-Path`. |

---

## 8. Local Development & Verification Guide

### Quick Start (Recommended)
Run from `C:\Source\apps\TravelSaas`:
```powershell
.\run-local.ps1
```
This checks ports and starts:
1. **PostgreSQL 18** on `127.0.0.1:5433` (`travelsaas_dev`, data directory `pgdata\`)
2. **.NET 10 Web API** on `http://127.0.0.1:5000`
3. **Angular 21 Dev Server** on `http://localhost:4200`

### Demo Login Credentials (Development Seed)
- **Tenant 1 (V4Journey Pvt Ltd)**: `admin@v4journey.com` / `Admin@123` (Owner), `punitha@v4journey.com` / `Punitha@123` (Manager)
- **Tenant 2 (SkyWay Holidays)**: `operator@skyway.com` / `SkyWay@123` (Owner)

### Build & Verification Commands
- **Backend Build**: `dotnet build backend\TravelSaas.Api\TravelSaas.Api.csproj --no-restore`
- **Apply EF Migrations**: `dotnet ef database update --project backend/TravelSaas.Api/TravelSaas.Api.csproj`
- **Frontend Build**: `npm run build --prefix TravelSaasClient`
- **Verification Scripts in Repo**: `verify-postgres-migration.ps1`, `verify-production-security.ps1`, `run-verification.ps1`, `run-full-system-e2e.ps1`
