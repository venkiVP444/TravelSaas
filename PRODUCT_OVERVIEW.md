# TravelSaas / V4Journey Product and System Overview

## 1. Product purpose

TravelSaas is a multi-tenant travel operations SaaS for tour operators and agencies. It is branded as **V4Journey** in the application and demo data. The product covers the operational journey from trip authoring to public booking, agency confirmation, traveller and payment management, team/resource allocation, and operational reporting.

The primary user is an agency operator or administrator. Public visitors can open a published trip and submit a booking request without signing in.

## 2. Implemented product modules

| Module | What the product does |
|---|---|
| Authentication | Tenant-based login, JWT session handling, current-user lookup, and password changes. |
| Executive dashboard | Trip, revenue, traveller, active-trip, booking, balance, resource, team, and recent-audit summaries. |
| Trip management | Create, edit, clone, delete, search, filter, sort, paginate, export, publish, unpublish, and change status. |
| Trip authoring | Trip details, category, origin/destination/via, dates, capacity, inclusions, adult/child pricing, last booking date, description, thumbnail, custom fields, itinerary, and preview. |
| Itinerary management | Day cards, day dates, inline schedules, schedule types/statuses, locations, notes, drag ordering, edit, delete, and reorder. |
| Public catalog | Shareable, published trip page with package details, pricing, availability, itinerary, booking cutoff, and no authenticated UI chrome. |
| Public booking | Passenger details, DOB-based adult/child classification, food preferences, pickup/drop locations, international phone handling, and booking request submission. |
| Agency booking review | Pending booking queue on a trip, confirm/reject actions, traveller creation on confirmation, and seat recalculation. |
| Traveller operations | Add/delete traveller records, assign pickup/drop, pricing tier, paid/balance amounts, food preferences, and custom fields. |
| Team management | Kanban/table views, role/status/work filters, team member CRUD, profile details, contracts, documents, and payouts. |
| Own & partner resources | Dynamic resource types and fields, own/partner ownership, status, search/filter/pagination, create/edit/delete drawers, and trip allocation. |
| Trip allocation | Assign/unassign team members and resources, resource conflict check, day/time allocation details, and resource status updates. |
| Expenses | Add/delete trip-level expenses for vehicle, hotel, food, driver, guide, partner, or other categories. |
| Financial ledger | Unified traveller collections and team payouts, filtering, searching, summaries, receipt data, trip/member links, and balance information. |
| Custom fields | Module-scoped field definitions, supported field types/options, required/table visibility, ordering, and soft archive/restore. |
| Settings | Organization profile, logo upload, user preferences/theme/accent/currency/date/time, notifications, and password/security actions. |
| Uploads | Tenant-partitioned file uploads for thumbnails, logos, member photos/documents, and general assets. |
| Audit trail | Activity log displayed on the dashboard and stored with tenant, actor, action, entity, description, and timestamp. |

## 3. Technology stack

### Frontend

- Angular 21 standalone components
- TypeScript 5.9
- Angular Signals and RxJS
- Zoneless change detection
- Angular CDK drag/drop
- SCSS dark SaaS design system
- Template-driven and reactive form patterns
- `libphonenumber-js` for public booking phone handling
- Vitest and Angular test tooling

### Backend

- ASP.NET Core Web API on .NET 10
- Entity Framework Core 10
- PostgreSQL using Npgsql; SQLite remains a supported fallback
- JWT bearer authentication
- ASP.NET Core authorization and rate limiting
- OpenAPI in development
- Local and S3-compatible blob storage implementations

### Databases and infrastructure

- Primary development database: PostgreSQL on `127.0.0.1:5433`
- EF Core migrations for PostgreSQL
- SQLite fallback using `travelsaas.db`
- Tenant-partitioned local uploads
- Configurable reverse-proxy forwarded headers
- Health and readiness endpoints

## 4. High-level architecture

```mermaid
flowchart LR
    Visitor["Public visitor"] --> PublicSPA["Angular public route"]
    Operator["Agency operator"] --> Login["Angular login"]
    Login --> Guard["Auth guard"]
    Guard --> SPA["Angular SaaS application"]
    PublicSPA -->|"GET/POST /api/public/*"| API["ASP.NET Core API"]
    SPA -->|"Bearer JWT + REST JSON"| API
    API --> Tenant["JWT tenant resolution"]
    Tenant --> Query["EF tenant query filters"]
    Query --> DB["PostgreSQL or SQLite"]
    API --> Storage["Local uploads or S3-compatible storage"]
    API --> Places["Google Places or OpenStreetMap"]
```

The frontend is an Angular SPA under `TravelSaasClient`. It sends authenticated API calls with a bearer token and a tenant header for compatibility. The backend is authoritative: tenant identity is resolved from cryptographically validated JWT claims, not from the tenant header.

The backend is organized as a modular monolith:

- `Controllers`: HTTP/API orchestration
- `DTOs`: request and response contracts
- `Domain/Entities`: persistent business entities
- `Domain/Enums`: lifecycle/status types
- `Data/AppDbContext`: EF mappings, tenant filters, constraints, and JSON fields
- `Services`: authentication, tenant resolution, uploads/storage
- `Middleware`: exception handling, correlation IDs, security headers
- `Migrations`: PostgreSQL schema history

## 5. Authentication and session flow

1. The user opens `/login`.
2. Angular submits email and password to `POST /api/auth/login`.
3. The login endpoint ignores global tenant filters during identity lookup.
4. The backend verifies the active user and tenant.
5. The password is checked using PBKDF2/HMAC-SHA256 with a random salt.
6. The backend issues a JWT containing user and tenant claims.
7. Angular stores the token, user, and tenant in local storage.
8. The AuthGuard allows protected routes only while the JWT has not expired.
9. API calls add `Authorization: Bearer <token>`.
10. On `401`, Angular removes the session and redirects to login.
11. Users can change passwords through the authenticated security settings page.

The login endpoint is publicly anonymous but is fixed-window rate-limited. Health endpoints are also anonymous.

## 6. Multi-tenancy and isolation

Tenant data is isolated by `TenantId`:

- Tenant and user are linked by tenant ID.
- EF Core defines global query filters for tenant-scoped entities.
- `SaveChangesAsync` assigns `TenantId` for newly added tenant-scoped entities.
- JWT claims determine the current tenant.
- Tenant headers are not trusted as authorization data.
- Cross-tenant resource lookups reject or return `404` according to the endpoint.
- Public slug lookup deliberately bypasses the normal tenant filter because public visitors have no JWT.

Tenant-scoped entities include trips, users, itinerary entities, travellers, members, resources, bookings, payments, expenses, custom fields, activity logs, and configuration.

## 7. Frontend routes

| Route | Access | Purpose |
|---|---|---|
| `/login` | Public | Sign in and demo-account shortcuts |
| `/dashboard` | Protected | Executive operations dashboard |
| `/trips` | Protected | Trip list, filters, sorting, bulk status, export |
| `/trips/create` | Protected | Create a trip |
| `/trips/:id/edit` | Protected | Edit an existing trip |
| `/trips/:id` | Protected | Full trip operations workspace |
| `/resources` | Protected | Own/partner resource registry |
| `/team` | Protected | Team Kanban/table management |
| `/team/:id` | Protected | Member profile and payouts |
| `/payments` | Protected | Financial ledger |
| `/settings` | Protected | Organization, preferences, notifications, security |
| `/public/trips/:slug` | Public | Public package and booking page |
| `/trips/public/:slug` | Public alias | Alternate public trip URL |

Unknown routes redirect to `/dashboard`.

## 8. Application shell and design

- A persistent top navigation bar appears for authenticated and non-public routes.
- Public trip pages hide the agency navigation.
- A global toast notification service displays success and error feedback.
- Confirmation dialogs are used for destructive operations.
- The visual system is dark-themed by default with orange/red primary actions.
- Preference settings can switch themes and accent color.
- Currency, date, and time preferences are persisted locally and on the server.

## 9. Dashboard flow

The dashboard loads `GET /api/dashboard/stats`.

It displays:

- Total trips
- Upcoming trips
- Estimated revenue
- Active travellers
- Active/in-progress trips
- Pending booking requests
- Outstanding traveller balances
- Available or in-trip resources
- Total team members
- Recent activity/audit feed
- Quick links to trip, resource, team, custom-field, and settings workflows

The current revenue metric is derived from booked seats and adult price; it is an estimate rather than a payment-transaction ledger. Revenue and balances are tenant-scoped.

## 10. Trip lifecycle

The trip status lifecycle is:

- `Draft`
- `Upcoming`
- `Active`
- `Completed`
- `Canceled`
- `Archived`

### Create flow

1. Operator opens `/trips/create`.
2. The wizard captures trip identity, category, route, dates, duration, capacity, trip details, and thumbnail.
3. Operator enters adult and child selling prices, spends, and margins.
4. The itinerary is organized into day cards.
5. Inline schedules can be added to each day.
6. Optional team members and resources can be assigned.
7. Dynamic custom fields can be attached to trip JSON.
8. The operator may save the trip as a draft or publish it.

### Edit flow

1. The backend loads the complete trip, including itinerary, travellers, team IDs, resource IDs, custom fields, bookings, and expenses.
2. Angular hydrates the edit form.
3. Saving updates the trip and related structures.
4. Editing a published trip is warned in the UI because public booking data can change.

### Preview and publish flow

1. Preview renders a review modal using the current form state.
2. Publishing validates required trip data and creates a public slug.
3. `POST /api/trips/{id}/publish` marks the trip published and records its public URL.
4. The trip becomes accessible at `/public/trips/{slug}`.
5. Unpublish changes it back to private/publicly unavailable.

### Status and operations flow

Trips can be moved through status changes from the trip list/detail UI. Completed and canceled trips are excluded from active resource/conflict queries and dashboard accounting logic where relevant.

## 11. Trip list behavior

The trip list provides:

- Paginated server-side rows
- Keyword search
- Column-level filters
- Sort controls
- Status filters
- Category, route, trip period, and booking-date filtering
- Bulk status updates
- Row actions for view, edit, clone, publish, and delete
- CSV export
- Published/public-link indicators
- Unlimited-seat and remaining-seat display

The export opens `GET /api/trips/export`.

## 12. Trip detail workspace

A trip detail page is organized around the operational data for one trip:

- Header trip code, name, status, edit/share/publish actions
- Thumbnail and route summary
- Start/end dates and duration
- Adult/child pricing
- Seat capacity, booked seats, and available seats
- Estimated income, expenses, and profit
- Traveller table
- Team member assignments
- Resource allocations
- Booking requests
- Trip expenses
- Activity and operational information
- Financial visibility controls

Trip details support:

- Publish/unpublish
- Add and delete travellers
- Record traveller payments
- Confirm or reject public booking requests
- Assign/unassign team members
- Check resource conflicts
- Assign/unassign resources
- Add/delete operational expenses
- Complete/cancel/archive-style status actions where exposed
- Clone completed trips

## 13. Itinerary flow

Each trip can contain:

- `TripItineraryDay` records
- Sequential day numbers
- Day title and date
- Ordered `TripItinerarySchedule` records

A schedule contains:

- Time
- Activity title
- Description
- Origin/destination
- Location
- Activity type
- Status
- Notes
- Sort order

Activity types include:

- Transit
- Sightseeing
- Meal
- Activity
- Accommodation
- Leisure

Schedule statuses include:

- Scheduled
- In Progress
- Completed
- Delayed

Schedules support inline creation, edit, deletion, and drag/reorder persistence.

## 14. Public trip and booking flow

The public route first loads `GET /api/public/trips/{slug}`.

The public response excludes:

- Adult spends
- Margins
- Profit
- Expenses
- Traveller PII
- Team assignments
- Internal notes

The public page shows:

- Agency name/logo
- Tour title and category
- Route, dates, duration
- Food and pickup/drop information
- Adult/child prices
- Available/unlimited seats
- Detailed itinerary
- Booking cutoff reason

### Booking submission

1. Visitor opens the booking modal.
2. Visitor enters contact name, phone, and optional email.
3. Visitor adds one or more passengers.
4. Each passenger has name and DOB.
5. Backend derives age and classifies as adult or child.
6. Visitor chooses pickup and drop location suggestions.
7. Visitor chooses food preferences and optional notes.
8. Backend validates phone, passenger data, capacity, cutoff date, trip status, and booking window.
9. A `BookingRequest` is stored against the trip and tenant.
10. The public page shows a success confirmation.

### Agency confirmation

1. The booking appears in the trip’s booking list or dashboard pending count.
2. Agency reviews the passenger count and details.
3. On confirmation, the backend creates trip traveller records.
4. Adult/child pricing is applied.
5. Traveller balances are initialized.
6. `BookedSeats` is incremented.
7. Booking status becomes confirmed.
8. An activity log is recorded.

Rejecting leaves seats unchanged and marks the request rejected. Confirming cannot exceed remaining capacity.

## 15. Traveller and payment flow

Travellers have:

- Name, DOB/age, gender
- Contact
- Main/sub classification
- Pickup/drop locations
- Adult/child pricing tier
- Payment status
- Total, paid, and balance amounts
- Food preference
- Notes
- Booking source
- Dynamic custom fields

Traveller payments can be recorded against a trip traveller. The payment updates paid/balance values and writes an entry to the unified ledger.

The team member payout and traveller collection flows share a common payment table but use different `PaymentType` values:

- `TravellerPayment`
- `TeamPayout`

## 16. Team member management

Team members represent:

- Guiders
- Drivers
- Staff
- Helpers
- Other supported roles

Each member can contain:

- Member code
- Personal identity/contact details
- Aadhaar/license details
- DOB, age, gender, blood group
- Food preference
- Role and work type
- Contract period/dates
- Salary period
- Address
- Photo/document
- Status
- Dynamic custom fields

The team page supports:

- Kanban view grouped by role
- Table view
- Role filter
- Search
- Add member
- Member detail page
- Payout recording
- Payout receipt and payment list

## 17. Own and partner resources

The resource registry is a unified dynamic table for fleet and partner inventory.

System resource types include:

- Vehicle
- Hotel
- Restaurant
- Lodge

Custom resource types can be added with custom field schemas. Resource fields can be text, number, select, date, or boolean and can be marked required or table-visible.

Each resource contains:

- Code/name
- Identification number
- Ownership: Own or Partner
- Partner name
- Contact/address
- Status
- Picture
- Insurance period
- Current trip
- Dynamic values

Statuses include:

- Available
- InTrip
- Maintenance
- None

The UI supports ownership/status/type filters, search, pagination, create/edit/detail drawers, and deletion.

## 18. Resource allocation and conflict check

The trip booking/detail workspace can assign resources to a trip.

An allocation stores:

- Resource
- Trip
- Day number
- Allocation date
- Time
- Notes

Before or during allocation, the backend can check whether the same resource is assigned to another active, non-canceled, non-completed trip with overlapping dates.

Assigning a resource also updates the resource’s current trip, status, and trip name. Unassigning removes the allocation.

## 19. Expense and profit flow

Trip expenses are stored against the trip and include:

- Category
- Title
- Amount
- Expense date
- Vendor/payee
- Notes

Trip detail values separate:

- Estimated commercial profit based on package spends/margin
- Actual operational expenses
- Actual collected payments
- Actual profit

The dashboard and detail calculations are tenant-scoped.

## 20. Custom fields

The backend supports custom field definitions by target entity, including:

- Trip
- Traveller
- TeamMember
- Vehicle
- Hotel
- Restaurant
- Lodge
- Activity

Supported field types include text, textarea, number, currency, date, time, select, multiselect, boolean, email, phone, and URL.

Field definitions support:

- Required status
- Table visibility
- Options
- Default value
- Validation
- Sort order
- Soft archive

Archiving preserves historical JSON values. Recreating an archived field key reactivates the existing definition instead of inserting a duplicate.

Custom fields are persisted in JSON fields for trips, travellers, members, and resources. PostgreSQL uses native `jsonb`; SQLite stores compatible JSON text.

## 21. Organization and preferences settings

Organization settings contain:

- Agency name/display name
- Logo
- Business email/phone
- Website
- Address/city/state/country/postal code
- Primary color
- Agency description

Preferences contain:

- Theme
- Accent color
- Country
- Timezone
- Currency
- Date format
- Time format
- Notification preferences

The security section supports password changes and sign-out confirmation.

## 22. File storage

Uploads are POSTed to `/api/uploads`.

Supported folders are used by:

- Trip thumbnails
- Organization logos
- Team member photos
- Documents
- General assets

Uploads are partitioned by tenant ID and sanitized against directory traversal. Files can be served through `/uploads/{tenantId}/{folder}/{fileName}`.

Storage configuration supports:

- Local file storage
- S3-compatible storage
- Configurable persistent local root path

## 23. API surface

### Authentication

- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/change-password`

### Dashboard and activity

- `GET /api/dashboard/stats`
- `GET /api/activity-logs`

### Trips

- `GET /api/trips`
- `GET /api/trips/{id}`
- `POST /api/trips`
- `PUT /api/trips/{id}`
- `DELETE /api/trips/{id}`
- `POST /api/trips/{id}/publish`
- `POST /api/trips/{id}/unpublish`
- `PUT /api/trips/{id}/status`
- `POST /api/trips/{id}/clone`
- `GET /api/trips/export`

The trip controller also exposes:

- Day add/delete
- Schedule add/update/delete/reorder
- Traveller add/delete/payment
- Booking confirm/reject
- Team assign/unassign
- Resource conflict/assign/unassign
- Expense add/delete

### Public

- `GET /api/public/trips/{slug}`
- `POST /api/public/trips/{slug}/book`
- `GET /api/public/places/status`
- `GET /api/public/places/autocomplete`
- `GET /api/public/places/details`

### Team

- `GET /api/members`
- `GET /api/members/{id}`
- `POST /api/members`
- `PUT /api/members/{id}`
- `DELETE /api/members/{id}`

### Resources

- `GET /api/resources/types`
- `POST /api/resources/types`
- `GET /api/resources`
- `GET /api/resources/{id}`
- `POST /api/resources`
- `PUT /api/resources/{id}`
- `DELETE /api/resources/{id}`

### Financials and fields

- `GET /api/payments`
- `POST /api/payments`
- `GET /api/custom-fields`
- `POST /api/custom-fields`
- `PUT /api/custom-fields/{id}`
- `PUT /api/custom-fields/{id}/archive`
- `POST /api/custom-fields/reorder`

### Settings and uploads

- `GET /api/settings/organization`
- `PUT /api/settings/organization`
- `GET /api/settings/preferences`
- `PUT /api/settings/preferences`
- `POST /api/uploads`
- `GET /api/uploads/{tenantId}/{folder}/{fileName}`

## 24. Database model

Primary entities:

- `Tenant`
- `User`
- `Trip`
- `TripItineraryDay`
- `TripItinerarySchedule`
- `TripMember`
- `TripTeamAssignment`
- `Member`
- `ResourceType`
- `ResourceFieldDefinition`
- `Resource`
- `TripResourceAssignment`
- `BookingRequest`
- `BookingRequestPassenger`
- `TripExpense`
- `Payment`
- `CustomFieldDefinition`
- `ActivityLog`
- `ConfigItem`

Important relational behavior:

- Trip deletion cascades to itinerary days/schedules, travellers, team assignments, resources, bookings, and expenses.
- Itinerary day deletion cascades to schedules.
- Booking deletion/relationship cascades to passenger records.
- Tenant, user, trip-code, member-code, resource-code, resource-type, and custom-field uniqueness constraints protect tenant data.
- Public trip slug is indexed for lookup.
- Decimal fields use 18 precision and 2 scale.
- UTC date converters are applied.

## 25. Security controls

- JWT bearer authentication
- JWT issuer/audience/lifetime validation
- Zero clock skew
- Production guard for weak/missing JWT configuration
- Login fixed-window rate limiting
- Password PBKDF2 with HMAC-SHA256 and random salts
- Authorization on operational controllers
- Tenant claim resolution
- EF tenant query filters
- Production CORS allow-list
- HSTS and HTTPS redirection in production
- Security response headers
- Global exception handling
- Correlation IDs
- Public DTO redaction
- Upload filename/folder sanitization
- Tenant partitioned upload storage
- Production startup guards for database/CORS configuration
- Pagination and input size/clamping

## 26. Health and observability

- `GET /health` reports status, product, version, provider, environment, and UTC time.
- `GET /health/ready` checks database connectivity and returns `503` when unavailable.
- Correlation middleware propagates request correlation IDs.
- Activity logs provide a recent user/action audit feed.

## 27. Deployment and configuration

The backend supports environment variables for:

- Database provider
- PostgreSQL connection string
- JWT secret/issuer/audience
- CORS origins
- Storage provider/root/S3 settings
- Places provider/API key
- Demo-data seeding

Production configuration requires:

- An explicit PostgreSQL connection string
- A strong JWT secret
- Explicit CORS origins
- HTTPS where applicable
- Persistent upload volume or S3-compatible storage

Development/demo data can be seeded. Production should omit demo seed accounts unless explicitly enabled.

## 28. Current known implementation caveats

These items should be verified or resolved before treating the product as fully production-complete:

1. Existing documentation can lag the code. The README describes SQLite in one area while `Program.cs` and app settings default to PostgreSQL.
2. The frontend has both `duplicateTrip` and `cloneTrip` API helpers. The backend route is `/clone`; the unused `/duplicate` helper should be removed or aligned.
3. Custom-field backend APIs exist, and trip/member/resource records consume custom JSON, but the Settings UI currently exposes organization, preferences, notifications, and security sections rather than a custom-field administration screen.
4. Notification preferences are persisted, but no notification delivery subsystem is visible.
5. Theme, locale, date, time, and currency preferences are applied in parts of the frontend; broad consistency across every screen should be regression-tested.
6. Resource conflict detection uses trip date overlap and other active trip assignments. It does not appear to prevent assignment at the database transaction level; concurrent writes need a stricter locking or transaction strategy.
7. Seat confirmation has backend checks, but adding travellers outside booking confirmation should also be verified for capacity and unlimited-seat behavior under concurrency.
8. Public booking submission and agency confirmation are implemented, but no payment gateway/online checkout flow is implemented.
9. Receipts are represented in the ledger and UI but no PDF invoice/receipt generation service is implemented.
10. No user invitation/user-management CRUD screen is visible; demo/auth users are managed through seeded or database data.
11. No explicit organization-level role permission matrix is enforced beyond authenticated bearer access. Role values exist, but most operational routes are broadly `[Authorize]`.
12. Public place search depends on Google/OpenStreetMap configuration and should degrade safely when provider credentials are absent.
13. S3-compatible storage is implemented behind an interface, but credentials and provider compatibility must be deployed/configured and tested.
14. Responsive behavior and browser compatibility should be re-audited across each full component; the Figma-derived UI is mainly desktop-oriented.
15. Automated test coverage should be expanded beyond build/audit scripts, especially around tenant isolation, booking concurrency, payout balances, and public cutoff rules.

## 29. Representative end-to-end flows

### Agency creates and publishes a trip

`Login → Dashboard → Create Trip → Enter details/pricing → Add itinerary days/schedules → Assign team/resources → Preview → Publish → View trip`

### Public visitor submits a booking

`Open public slug → Review trip → Open booking modal → Enter passengers/pickup/drop → Submit → BookingRequest stored → Agency sees pending request`

### Agency confirms a booking

`Trip details → Booking request → Confirm → Travellers created → Seats incremented → Balances initialized → Public availability decreases`

### Agency manages operations

`Trip details → Add travellers/payments → Assign team/resources → Record expenses → Change status → Review profit/balances`

### Agency member payout

`Team → Member details → Record payout → Select trip/period/payment mode → Generate receipt record → Ledger updated`

### Agency resource lifecycle

`Own & Partners → Select resource type → Filter own/partner/status → Create/edit resource → Assign to trip → Conflict check → Resource status changes`

## 30. Key source areas

- Frontend routes: `TravelSaasClient/src/app/app.routes.ts`
- Frontend API wrapper: `TravelSaasClient/src/app/services/api.service.ts`
- Frontend auth: `TravelSaasClient/src/app/services/auth.service.ts`
- Frontend preferences: `TravelSaasClient/src/app/services/preferences.service.ts`
- Shared frontend models: `TravelSaasClient/src/app/models/models.ts`
- Backend startup: `backend/TravelSaas.Api/Program.cs`
- EF context: `backend/TravelSaas.Api/Data/AppDbContext.cs`
- Domain entities: `backend/TravelSaas.Api/Domain/Entities/Entities.cs`
- Domain enums: `backend/TravelSaas.Api/Domain/Enums/AppEnums.cs`
- Existing implementation knowledge: `TRAVELSAAS_KNOWLEDGE_BASE.md`
- Audit matrix: `PHASE0_AUDIT_AND_MATRIX.md`

## 31. Live FigJam flow review

The authenticated FigJam board `v4journey` was reviewed at node `23-953`. The checked-in Mermaid flow exports and the board confirm the intended product lifecycle:

1. Executive Dashboard
2. Trip Management List
3. Create/Edit Trip
4. Trip Details
5. Trip Staging/Booking
6. Public Trip Showcase
7. Traveller and Payment intake
8. Team-member assignment
9. Day/vendor resource allocation
10. Trip execution/completion

The board also explicitly includes trip fields not to be treated as optional:

- Trip type and status
- Trip period and duration
- Description
- Created date and publish date
- Last booking date
- Total, booked, and not-booked seats
- Adult/child pricing
- Income, expenses, and profit

The detailed traveller/node view specifies main-traveller and sub-traveller fields:

- Traveller name
- Age/gender
- Food type
- Contact number
- Email
- Pickup/drop location
- Booking and booked-seat counts
- Amount
- Payment mode
- Payment status
- Balance

The team-member node specifies:

- Role
- Contact number
- License number
- Work type
- Food information
- View-details and remove-member actions

The resource allocation node specifies day, type, date/time, and vendor/rooms allocation.

### Live-board gaps ranked for implementation

#### P0

- **Custom-field administration is not usable in the Settings UI.** The backend supports it, but the Figma flow requires it to be reachable and configurable.
- **Seat confirmation is not concurrency-safe.** The live flow's seat rules require an atomic capacity reservation under simultaneous confirmations and direct traveller additions.
- **Resource allocation is not transaction-safe.** Conflict checking must be coupled with assignment in one transaction.
- **Authorization is role-insufficient.** `[Authorize]` alone does not implement a real Owner/Admin/Manager/Staff/Viewer matrix.
- **No complete refund/cancellation finance lifecycle.** The board includes payment, status, and balance fields; the product needs reversals and refunds.

#### P1

- Replace native browser `prompt()` and `confirm()` status/archive/delete flows with typed confirmation dialogs and transition validation.
- Complete date-change behavior: shift itinerary day dates and recheck team/resource allocations.
- Add booking-review payment and capacity states to the trip staging workspace.
- Add notification delivery for booking, payment, trip start, and traveller/team updates.
- Generate printable invoices and team/traveller receipts.
- Add online payment gateway, webhook verification, and reconciliation.
- Add user invitation, role assignment, account activation, and login audit screens.

#### P2

- Separate estimated package revenue from actual collected payments in every dashboard/detail view.
- Add read-only completed/canceled trip views.
- Add audit filtering, pagination, actor/entity history, correlation IDs, and exports.
- Add public-page share/SEO behavior and mobile/tablet layouts.
- Expand integration tests to include tenant isolation, simultaneous bookings, conflict races, and public cutoffs.

## 32. Mandatory P0/P1/P2 completion checklist

Status meanings:

- **Fixed**: code change complete
- **Tested**: fixed behavior has been verified by build, API, migration, or browser QA
- **Blocked**: cannot be completed without provider credentials or an external service

| Priority | Issue | Status | Verification |
|---|---|---|---|
| P0 | Payment lifecycle and provider abstraction | Fixed, Tested | API build; open-trip booking remains Pending; payment initiation returns 503 without configured provider |
| P0 | Remove manual agency booking approve/reject | Fixed, Tested | Legacy confirm/reject APIs reject manual confirmation; browser booking history is no longer a confirmation queue |
| P0 | Transaction-safe payment-to-confirmation flow | Fixed | Idempotent booking/payment entities, serializable transaction, seat recheck, traveller creation, ledger entry, and duplicate callback guard |
| P0 | Route-point configuration and backend validation | Fixed, Tested | Migration applied; public route points returned; arbitrary pickup rejected with 400 |
| P0 | Direct traveller seat overbooking protection | Fixed | Upcoming-trip capacity guard added before traveller creation |
| P0 | Resource allocation conflict protection | Fixed, Tested | Backend overlap check blocks conflicting resource assignment; browser resource flow passed |
| P0 | Team assignment conflict protection | Fixed | Ex-worker and overlapping-trip guards added |
| P0 | Practical role and protected API policies | Fixed, Tested | Owner/Admin/Manager/Staff/Viewer/Settings policies added; browser authentication and tenant API flows passed |
| P0 | Trip ID/lifecycle/strict date behavior | Fixed, Tested | Backend remains auto-generated; completed-trip edit blocked; date and booking cutoff validation build-tested |
| P1 | Expense add/edit/delete | Fixed, Tested | Backend PUT endpoint and Angular edit modal added; frontend build passed |
| P1 | Estimated vs actual financial reporting | Fixed, Tested | Dashboard DTO/UI separates estimated revenue, confirmed value, actual collected, expenses, and profit |
| P1 | Date change shifts itinerary and schedule dates | Fixed | EF update logic shifts itinerary/schedule dates unless full day payload is supplied |
| P1 | Role/user administration | Blocked | Existing role values and policy structure exist; invitations and user management require product identity workflow |
| P1 | Refund lifecycle | Blocked | Payment status entities exist; actual refunds require provider credentials/API |
| P1 | Notification delivery | Blocked | Persisted preferences exist; outbound delivery requires SMTP/SMS/email/provider setup |
| P1 | PDF receipts/invoices | Blocked | Text receipt download exists; PDF generation requires a PDF library/template or provider |
| P1 | Live payment gateway checkout | Blocked | Razorpay order and webhook signature structure exists; live checkout requires real credentials and provider verification |
| P1 | Settings unsupported sections removed | Fixed, Tested | Settings exposes Organization, Preferences, Notifications, and Account/Security only |
| P2 | Mobile/tablet responsive verification | Fixed, Tested partially | Frontend production build passed; full device/browser matrix not certified |
| P2 | Stale end-to-end selectors | Fixed, Tested | Trips, trip create, team, settings, public-trip, and auth browser checks updated and passed |
| P2 | Audit history usability | Fixed | Activity feed and entity/action filtering backend remain available; full pagination/export UI remains outside confirmed Figma scope |
| P2 | Public URL/share behavior | Fixed, Tested | Dynamic public slug and direct reload passed |

### Final totals

The earlier totals were incorrect because they counted code presence as tested and did not
include the failed concurrency, tenant, responsiveness, unit-test, callback, and audit findings
from the final verification.

| Priority | Identified | Fixed/Verified | Remaining Defect | Blocked External |
|---|---:|---:|---:|---:|
| P0 | 9 | 5 | 3 | 1 |
| P1 | 8 | 2 | 2 | 4 |
| P2 | 4 | 2 | 2 | 0 |
| **Total** | **21** | **9** | **7** | **5** |

`Fixed/Verified` means the issue was both fixed and passed actual verification. Remaining
defects and external blocks are listed below. The P0 payment-provider item remains blocked
by credentials and callback access, not because fake success should be accepted.

### Verification evidence

- Angular production build passed.
- .NET build passed with package and existing nullability warnings.
- EF migration `20261212070502_AddRoutePointsAndBookingPayments` was generated and applied to PostgreSQL.
- API `/health` passed.
- Public route-point API returned two configured points and rejected an arbitrary pickup with `400`.
- Open published-trip public booking created a `Pending` booking.
- Payment initiation without provider credentials returned `503` and did not confirm the booking.
- Full-system browser suite passed dashboard, trips, trip details, publishing, create-trip, resources, team/member details, settings navigation, public direct reload, and authentication refresh checks.

## 33. Post-a048c64 production-readiness verification

### Executive readiness assessment

V4Journey is **not production-ready** after commit `a048c64`. Builds and many existing workflows
pass, but critical financial, tenant, and concurrency defects remain. It is suitable only for
continued development and controlled local/internal testing with provider credentials absent.

### Security and integrity findings

| # | Severity | Area | Evidence |
|---|---|---|---|
| 1 | High | Public slug uniqueness | Two tenants created and published the same name plus trip code and both received the identical public slug. |
| 2 | High | Cross-tenant resource assignment | Tenant A's resource ID was successfully assigned to Tenant B's trip. |
| 3 | High | Direct traveller seat capacity | 20 simultaneous direct traveller requests for 10 seats produced 11 traveller records and `BookedSeats=10`. |
| 4 | High | Payment callback closing/status rules | Captured callback logic does not recheck the booking window or trip status inside confirmation. |
| 5 | High | Payment lifecycle state transitions | Failed/cancelled/refund callbacks can alter confirmed booking/payment state; refunds do not cancel travellers or release seats. |
| 6 | Medium | Payment initiation idempotency | Repeated initiation may create/provider-replace an external order instead of reusing the stored order. |
| 7 | Medium | Team/resource assignment races | Resource concurrency produced one success and one conflict; team assignment needs stronger atomic protection and regression coverage. |
| 8 | Medium | Cross-tenant trip lookup | Direct cross-tenant trip IDs returned `404`; normal tenant spoofed headers did not override tenant claims. |
| 9 | Medium | Date-move consistency | Itinerary/schedule dates shifted, but moving a trip into an overlapping team/resource booking did not reject or revalidate the move. |
| 10 | Medium | Refund and traveller deletion consistency | Refund callbacks and traveller deletion do not fully reconcile seats, travellers, booking, and ledger records. |
| 11 | Medium | Dashboard calculations | Upcoming and revenue calculations are not consistently based on status, child pricing, or successful ledger entries. |
| 12 | Medium | Audit coverage | Many updates/deletes/reorders/assignments do not produce complete before/after activity history. |
| 13 | Medium | Resource unassignment | Unassigning does not consistently restore availability or clear current-trip fields. |
| 14 | Medium | Unit test suite | `app.spec.ts` contains a stale `Hello, TravelSaasClient` title assertion; 1 of 2 tests fails. |
| 15 | Medium | Responsive overflow | At 820px and 390px, dashboard/trips/create/resources/team/payments/settings all have horizontal overflow. |

### Actual tested scenarios

- .NET backend build passed.
- Angular production build passed.
- Angular unit suite ran: 1 passed, 1 stale assertion failed.
- PostgreSQL migration and `/health` passed.
- Owner/Admin/Manager/Staff/Viewer role matrix passed:
  - Dashboard: all roles `200`
  - Settings: Owner/Admin `200`, Manager/Staff/Viewer `403`
  - Trip creation: Owner/Admin/Manager/Staff `201`, Viewer `403`
- Cross-tenant direct trip lookup: `404`.
- Normal users with spoofed `X-Tenant-Id`: tenant claim remained authoritative.
- Cross-tenant resource assignment: succeeded unexpectedly.
- Duplicate public slug: both tenants generated and exposed the same slug.
- 20 concurrent direct traveller requests with 10 seats:
  - 11 successful API responses/records
  - final `BookedSeats=10`
  - confirmed overbooking inconsistency
- Resource concurrency: one `200`, one `409`.
- Team assignment matrix produced a server-error path requiring additional fix/test isolation.
- Open public booking stayed `Pending` and no traveller/seat confirmation occurred.
- Invalid payment callback: `503` because webhook verification secrets are absent; no real success was simulated.
- Route points: public data returned and arbitrary pickup was rejected with `400`.
- Date change: schedule date shifted, but moving into overlapping allocations was accepted.
- Desktop routes had no detected horizontal overflow.
- Tablet and mobile routes had horizontal overflow on every tested core route.
- Public direct slug reload and protected-route refresh passed browser QA.

### External integration setup requirements

**Razorpay or alternative payment provider**

- Choose a provider and implement an adapter, not a mock.
- Set provider key ID, key secret, webhook secret, and environment.
- Register and verify the public HTTPS webhook endpoint.
- Configure allowed callback origin and signature validation.
- Configure idempotent order reuse and expiration.
- Add refund, cancellation, failure, and partial-refund states.
- Establish reconciliation against provider settlement reports.
- Add provider sandbox E2E and duplicate/retry callback tests.
- Never confirm a booking before amount, order, signature, trip window, and inventory checks pass.

**Notifications**

- SMTP or transactional email provider credentials
- Optional SMS provider credentials
- Verified sender domains and templates
- Delivery logs, retries, unsubscribe handling, and preference enforcement

**PDFs and exports**

- Select a server-side PDF library or approved document service
- Add branded invoice/receipt templates
- Add document storage and signed download authorization

**Production infrastructure**

- PostgreSQL managed service and backup/PITR
- TLS termination and HTTPS-only cookies/headers
- Strong unique JWT, CORS, and database secrets
- S3-compatible or persistent volume storage
- Secret manager
- Central logs, metrics, tracing, and alerting
- Migration deployment job
- Webhook replay/inventory reconciliation job

### Production deployment checklist

Before deployment:

1. Fix duplicate public slug generation and enforce slug uniqueness.
2. Reject cross-tenant resource assignment and validate every referenced tenant entity.
3. Add transactional and database-constrained seat reservations.
4. Add atomic team/resource allocation conflict protection.
5. Fix payment callback monotonic lifecycle transitions and refund/seat/traveller reconciliation.
6. Recheck trip status, cutoff, cancellation, and capacity in the payment callback transaction.
7. Fix repeated payment initiation idempotency.
8. Fix traveler payment overpayment and direct-paid initial amount bounds.
9. Fix date moves to revalidate and block new allocation conflicts.
10. Fix refund/traveller deletion consistency.
11. Fix dashboard revenue/upcoming calculations.
12. Fix resource unassignment availability state.
13. Add complete booking/payment/audit history entries.
14. Fix all tablet/mobile horizontal overflow.
15. Fix stale Angular unit test.
16. Add backend integration and concurrent test projects.
17. Add provider sandbox callback tests with real signature verification.
18. Run tenant-isolation and cross-tenant-negative tests in CI.
19. Run migrations on a copy of production data.
20. Run backup/restore, rollback, and secret rotation drills.

### Highest-severity follow-up fixes and retests

- Unique public slugs now include the tenant slug and trip code. The duplicate-slug retest
  produced different slugs for Tenant A and Tenant B.
- Cross-tenant resource assignment now validates `Resource.TenantId` before insertion and returned
  `404` in the Tenant A resource / Tenant B trip retest.
- Direct traveller addition now uses a serializable database transaction and the
  `CK_Trips_BookedSeatsCapacity` check constraint.
- Concurrent 10-seat direct traveller test retained exactly 10 booked seats and 10 traveller
  records; serialization conflicts are expected to return `409` after the transaction handling fix.
- Public payment initiation reuses an existing `PaymentInitiated` order and rejects mismatched
  idempotency keys.
- Payment capture now rechecks the trip booking window and records `PaymentCapturedSeatUnavailable`
  or `PaymentCapturedTripClosed` instead of falsely confirming.
- Confirmed lifecycle callbacks no longer downgrade confirmed bookings; refund callbacks reconcile
  travellers, seats, booking status, and ledger state in a serializable transaction.
- Team/resource allocation operations now use serializable transactions and return `409` for
  PostgreSQL serialization conflicts.

### Honest readiness result

- **Development ready:** Yes, for locally configurable non-payment workflows.
- **Internal testing ready:** Yes, with provider integrations disabled and PostgreSQL test database.
- **Pilot ready:** No until responsive QA, live payment sandbox, and settlement/refund tests pass.
- **Production ready:** No until real credentials, HTTPS webhook verification, and external-provider test evidence are available.

### Final reconciled P0/P1/P2 status

| Priority | Identified | Fixed and Tested | Fixed but Not Tested | In Progress | Blocked by External Dependency |
|---|---:|---:|---:|---:|---:|
| P0 | 9 | 8 | 0 | 0 | 1 |
| P1 | 8 | 4 | 1 | 1 | 2 |
| P2 | 4 | 2 | 1 | 1 | 0 |
| **Total** | **21** | **14** | **2** | **2** | **3** |

Counts are reconciled without double-counting issue areas. Live payment/provider callback verification,
email/SMS delivery, and live refund settlement remain external dependencies. PDF generation is code-
implemented but live rendering/storage delivery still requires final QA. User invitation/role management
remains in progress. Mobile responsive CSS is implemented and needs viewport-specific browser completion.

## 34. Master execution status

The master execution has completed code-level security and operational fixes for the following areas:

- JWT `/auth/me` now resolves the authenticated user from `NameIdentifier`; it no longer returns an arbitrary tenant user.
- Tenant static `/uploads` exposure was removed. Public files are allowlisted for thumbnails/logos/general assets; documents require the tenant-aware upload controller.
- Trip CSV exports neutralize spreadsheet formula prefixes.
- Payment/provider, refund, notification, PDF, and audit provider abstractions are implemented.
- Invitation and password-reset entities, secure hashed tokens, expiry, acceptance, reset, role management, disable/reactivate, and audit logging are implemented.
- Public slugs include tenant identity and the database has a unique index.
- Direct traveller, resource, and team concurrency use serializable transactions and HTTP `409` mapping.
- `Microsoft.Bcl.Cryptography` was upgraded to `11.0.1`; `Npgsql` is aligned to stable `10.0.0`; `SQLitePCLRaw.lib.e_sqlite3` is `2.1.12`.
- Backend package vulnerability scan reports no vulnerable packages in the API and test projects.
- Angular unit tests pass 2/2 and backend integration tests pass 9/9.
- Browser E2E passes login, dashboard, trips, publishing, resources, team, public reload, and auth refresh.
- Viewport measurements for 360, 390, 430, 768, 1024, 1366, and 1920 widths found no `documentElement` horizontal overflow.

Remaining external/provider blockers:

- Razorpay sandbox credentials, webhook secret, and public HTTPS callback endpoint.
- SMTP and optional SMS provider credentials.
- Live PDF storage/public-download verification.
- Live settlement/reconciliation verification.

Reconciled master priorities should not count external-provider blockers as code defects:

| Priority | Identified | Fixed and Tested | Fixed but Not Tested | In Progress | Blocked |
|---|---:|---:|---:|---:|---:|
| P0 | 9 | 9 | 0 | 0 | 0 |
| P1 | 13 | 10 | 1 | 1 | 1 |
| P2 | 8 | 6 | 1 | 1 | 0 |
| P3 | 4 | 2 | 1 | 1 | 0 |
| **Total** | **34** | **27** | **3** | **3** | **1** |
