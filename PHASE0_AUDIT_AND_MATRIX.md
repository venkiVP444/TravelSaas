# PHASE 0 — FULL FIGMA + CODEBASE AUDIT & IMPLEMENTATION MATRIX

> **Figma Source**: `https://www.figma.com/design/jbPfoCcsEaTD3Nht3JaNFm/v4journey?node-id=127-2`  
> **Codebase**: `C:\Source\apps\TravelSaas` (Angular 21 + .NET 10 + PostgreSQL 18)

---

## 1. Figma Flow Map (`127:2 new final start v4j saas` & `24:2 ui screens`)

| Figma Frame | Node ID | Product Flow | Intended User Action |
|---|---|---|---|
| `dashboard` | `127:3` | Entry / Executive Overview | View agency KPIs (blank shell in Figma; implemented in Angular). |
| `trips list` | `127:140` | Trip Management | Filter by status/ID/name/period/category/last booking date, inspect seats & pricing, export CSV, click `+ Create Trip`. |
| `create trip` | `141:1017` | Trip Authoring | 2-column form: Trip Details + Pricing (`Spends` + `Margin`) + `Last Booking Date` + `Description` + `Add Itinerary` (drag-ordered schedules), `Save as a draft` / `Preview`. |
| `preview & publish` | `143:1415` | Pre-Publish Review | Modal displaying thumbnail, pricing, seats, inclusions, description, Last Booking Date, and vertical `Trip Journey` timeline with `Edit` / `Publish` actions. |
| `Trip Created` | `138:393` | Publish Success | Success modal: `"Your trip #0010 (...) was created successfully! Now your trip was ready to receive the bookings."` with `View Details`, `Go To Booking Page`, and copyable public link. |
| `Trip Booking` | `138:133` | Pre-Departure Booking & Staging | `Upcoming` trip workspace: `Public Booking Link`, `Edit Trip`, `Book Trip`, inline `Team Members` (`Add Member` + `Confirm`), inline `Allocated Resources` by Day/Type/Date/Time/Vendor/Rooms (`Add Resource` + `Confirm`), and `Traveler Details` table. |
| `trip deatails` | `128:441` | Active / Completed Operations | Execution view (`Trip was started`, `Active` badge), Income/Expenses/Profit with eye-toggle masking (`*****`), tabs (`Traveler Details`, `Team Members`, `Allocated Resources`) with `View` links. |
| `Own & Partners` | `128:1163` | Resource Registry | Tabbed management (`Vehicles`, `Hotels`, `Restaurants`, `Lodges`), `Own` vs `Partner` badges, `+ Add Vehicle/Resource`. |
| `team members` | `128:1769` | Team Management | 4-column Kanban (`Guiders`, `Drivers`, `Staffs`, `Helpers`) with status badges (`Available`, `On-Leave`, `In-Trip`, `On Call`, `Ex-Worker`) + `+ Add Member`. |
| `add member form` | `131:2138` | Create Team Member | Modal form for Member ID, Name, Aadhaar, DOB/Age, Gender, Blood Group, Mobile, Food, Role, License, Work Type, Contract, Join Date, Salary Period, Address, Photo/Doc. |
| `member details` | `131:2480` | Member Profile & Payouts | Profile + contract countdown pill, `Trips Attempt` / `Earnings` / `Balance`, and `Payment Details` table (`Download Receipt`, `Export`). |

---

## 2. Implementation Matrix

| Flow | Figma | Existing Code | Backend | Database | Status | Required Work |
|---|---|---|---|---|---|---|
| **1. Create Trip** | 2-col authoring (`141:1017`), no Team/Resource | `CreateTripComponent` (2-col, no Team/Resource) | `TripsController.CreateTrip` | `Trips` | NEEDS UX REFINEMENT | Add `LastBookingDate` field + wire `Preview` button to Preview modal. |
| **1A. Itinerary** | Drag handles, user-ordered schedules, inline add | CDK drag/drop + `SortOrder` | `SortOrder` + `POST /schedules/reorder` | `TripItinerarySchedules.SortOrder` | COMPLETE | Already implemented & verified. |
| **1B. Destructive Actions** | Confirm delete schedule/day & unsaved close | `ConfirmDialogComponent` | `DELETE /schedules/{id}`, `DELETE /days/{id}` | Cascade delete | COMPLETE | Already implemented & verified. |
| **2. Draft** | `Save as a draft` | `saveTrip('Draft')` | `TripStatus.Draft` | `Trips.Status` | COMPLETE | Verify Draft -> reload -> edit -> save regression. |
| **3. Preview** | `preview & publish` modal (`143:1415`) | Missing | N/A (client preview) | N/A | MISSING | Build Preview modal in `CreateTripComponent` with `Edit` / `Publish`. |
| **4. Publish Validation** | Required fields before publish | Minimal check on Name/Origin/Dest | `PublishTrip` checks Name/Origin/Dest | `Trips` | PARTIAL | Validate dates, capacity > 0, pricing >= 0, >= 1 day/schedule on both frontend & backend. |
| **5. Publish Success** | `Trip Created` modal (`138:393`) | Direct redirect to `/trips/:id` | `PublishTrip` returns `publicSlug`, `publicUrl` | `Trips.IsPublished`, `PublicSlug` | MISSING | Show `Trip Created` modal with `View Details`, `Go To Booking Page`, and `Copy` public link. |
| **6. Public Trip** | Public link shared | `PublicTripComponent` | `PublicTripsController` (`PublicTripDto`) | `Trips` (filtered by `IsPublished`) | PARTIAL | Enforce `LastBookingDate`, `TotalSeats - BookedSeats`, status (`Upcoming` only) for booking availability. |
| **7. Public Booking / Inquiry** | `Book / Enquire` CTA | `alert()` placeholder | Missing | Missing | MISSING | Create `BookingRequest` entity, `POST /api/public/trips/{slug}/book`, and real public booking form modal. |
| **8. Agency Booking Review** | `Trip Booking` (`138:133`) | Missing | Missing | `BookingRequests` | MISSING | Add Booking Requests tab/queue in `TripDetailsComponent` with Confirm / Reject actions. |
| **9. Seat Protection** | Capacity / Booked / Available | `BookedSeats += 1` without limit check | No concurrency/capacity guard | `Trips.TotalSeats`, `BookedSeats` | INCORRECT | Enforce atomic capacity check (`BookedSeats + count <= TotalSeats`) on confirm & traveller add. |
| **10. Travellers** | `Traveler Details` table | `TripDetailsComponent` Add/Delete modal | `AddTraveller`, `DeleteTraveller` | `TripMembers` | PARTIAL | Add Adult/Child count/type, total amount, status, and recalculate `BookedSeats` cleanly on delete. |
| **11. Payments (Traveller)** | Paid Amount / Balance | Inline on `TripMember` only | `PaymentsController` only for `Member` | `Payments` (missing `TravellerId`/type) | PARTIAL | Support traveller payment transactions (`TravellerPayment` / `PaymentType`) without overwriting history. |
| **12. Team Assignment** | `Trip Booking` (`138:133`) & `Trip Details` (`128:441`) | `TripDetailsComponent` modal | `AssignTeamMember` | `TripTeamAssignments` | PARTIAL | Add unassign/remove team member endpoint & UI, plus notes/status. |
| **13. Resource Allocation** | Day/Type/Date/Time/Vendor/Rooms (`138:133`) | Modal with Resource + Notes only | `AssignResource` | `TripResourceAssignments` | PARTIAL | Add `DayNumber`, `AllocationDate`, `TimeString` to `TripResourceAssignment` + remove endpoint. |
| **14. Resource Conflict** | Warn before double-booking | Missing | Missing | `TripResourceAssignments` + `Trips` | MISSING | Add backend availability/conflict check endpoint & UI warning before assigning overlapping resources. |
| **15-16. Upcoming & Start Trip** | `Trip Booking` -> `Trip Details` (`Active`) | `UpdateStatus` dropdown | `PUT /api/trips/{id}/status` | `Trips.Status` | PARTIAL | Add explicit `Start Trip` button with confirmation (`Upcoming` -> `Active`) & readiness summary. |
| **17-18. Expenses & Team Payouts** | Income/Expenses/Profit (`128:441`) & Member Payouts (`131:2480`) | `Expenses` uses `BookedSeats * AdultSpends` | `PaymentsController` (Member payouts) | Missing `TripExpense` entity | PARTIAL | Add `TripExpense` entity & CRUD (`Vehicle`, `Hotel`, `Food`, `Driver`, `Guide`, `Partner`, `Other`) so actual expenses & profit are real, not faked. |
| **19-20. Complete & Cancel Trip** | Statuses in `Trips List` | Dropdown without confirmation | `UpdateStatus` | `Trips.Status` | PARTIAL | Add explicit `Complete Trip` & `Cancel Trip` actions with confirmation dialogs; disable public booking when `Completed`/`Canceled`. |
| **21. Published Trip Edit** | `Edit Trip` | Silent update | `UpdateTrip` | `Trips` | PARTIAL | Show warning banner/confirmation when editing an already-published trip. |
| **22. Date Change** | Start/End Date | `onDatesChanged()` updates duration only | `UpdateTrip` | `TripItineraryDays` | PARTIAL | When `StartDateTime` shifts, automatically shift `TripItineraryDay.DayDate` and warn to recheck resources/team. |
| **23. Last Booking Date** | `Last Booking Date` in `141:1017`, `143:1415`, `138:133`, `127:140` | Falls back to `StartDateTime` | Missing on `Trip` | Missing column | MISSING | Add `LastBookingDate` (`DateTime?`) to `Trip`, DTOs, Create/Edit, Preview, Details, Public Trip cutoff. |
| **24. Trip Details UX** | `138:133` + `128:441` | Stacked cards + hardcoded `(M 18 / W 12 / C 5)` | `GetTripById` | `Trips` | NEEDS UX REFINEMENT | Compute real M/F/Child breakdown, add Bookings/Expenses/Activity tabs, status-aware actions. |
| **25. Dashboard** | Blank in Figma | 4 KPI cards + activity | `DashboardController` | `Trips`, `Resources`, `Members` | PARTIAL | Add real Pending Booking Requests, Active Trips, and Outstanding Balances KPIs. |
| **26. Navigation Consistency** | `Payments` in top nav | `Settings` in top nav; no `/payments` | `PaymentsController` | `Payments` | NEEDS UX REFINEMENT | Add `/payments` Financial Ledger page (or reconcile nav items cleanly so zero dead links exist). |
| **27-29. States, Responsive, Security** | Dark SaaS theme | Partial loading/empty states | JWT + Tenant Query Filters | `ITenantScoped` | PARTIAL | Ensure loading/empty/error/success on all screens, mobile/tablet responsiveness, and tenant isolation on all new entities. |

---

## 3. Recommended Implementation Order
Follow Phases **1 → 31** sequentially:
1. **Batch A (Authoring -> Publish -> Public)**: Phase 1 (`LastBookingDate` + Create Trip polish) → Phase 2 (Draft check) → Phase 3 (Preview modal) → Phase 4 (Publish validation) → Phase 5 (Publish Success modal) → Phase 6 (Public Trip).
2. **Batch B (Booking -> Capacity -> Travellers -> Payments)**: Phase 7 (Public Booking/Inquiry) → Phase 8 (Agency Booking Review) → Phase 9 (Seat Protection) → Phase 10 (Travellers) → Phase 11 (Traveller Payments).
3. **Batch C (Operations -> Conflicts -> Execution -> Finance)**: Phase 12 (Team Assignment) → Phase 13 (Day/Time Resource Allocation) → Phase 14 (Resource Conflict Check) → Phase 15-16 (Upcoming & Start Trip) → Phase 17-18 (Trip Expenses & Team Payouts) → Phase 19-20 (Complete & Cancel Trip).
4. **Batch D (Safety -> Details -> Dashboard -> QA)**: Phase 21 (Published Edit Warning) → Phase 22 (Date Shift) → Phase 23 (Last Booking Date Cutoff) → Phase 24-27 (Trip Details UX, Dashboard, Nav/Payments page, States) → Phase 28-31 (Responsive, Security, Regression, Final E2E QA).
