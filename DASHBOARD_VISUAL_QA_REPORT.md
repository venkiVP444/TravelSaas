# V4Journey — Executive Dashboard & Trip Details Visual QA Report

Generated: 2026-12-12  
Viewports Verified: `360px`, `390px`, `430px`, `768px`, `1024px`, `1366px`, `1920px`  
Visual QA Script Result: **77/77 route/viewport checks, `0` overflows, `0` console errors**

## 1. Executive Dashboard (`/dashboard`) — Before vs After

| Issue | Before | After |
| --- | --- | --- |
| Secondary metric rupee values colliding with card titles | `.stat-number` had a fixed `width: 54px; height: 54px;` box, causing `₹218,600`, `₹23,000`, `₹7,000` to overflow into titles | Replaced with a vertical card layout: top row (icon badge + title + right-aligned `→` arrow), full-width tabular value row, and muted caption |
| Narrow uneven secondary grid columns | `repeat(auto-fit, minmax(240px, 1fr))` squeezed cards unevenly | `repeat(3, minmax(0, 1fr))` on desktop, `2` cols at `<= 1024px`, `1` col at `<= 640px`, equal row height (`height: 100%`, `min-width: 0`) |
| Primary KPI card alignment | Slightly uneven padding/footer wrapping; non-clickable Revenue card showed pointer cursor | `repeat(4, minmax(0, 1fr))` -> `2` -> `1`, consistent padding, `margin-top: auto` bottom-aligned footer, `cursor: pointer` only on clickable cards |
| Mobile header (`360px`) | Tight horizontal spacing | Stacks cleanly at `<= 640px` with full-width padding polish |

### Inspected Screenshots
- `dashboard_1366.png`: Verified crisp 4-col Primary KPI row (`20`, `36`, `₹147,400`, `15`) and 3-col Operational Metrics row (`8`, `1`, `₹218,600`, `₹23,000`, `₹7,000`, `3`, `4`) with zero overlap.
- `dashboard_360.png`: Verified single-column cards, usable scrollable navbar, zero horizontal overflow.

## 2. Trip Details (`/trips/:id`) — Overview Tab

- Added **Overview** as the **1st / default** tab on the left:
  1. `Overview`
  2. `Booking History`
  3. `Traveller Details`
  4. `Team Members`
  5. `Allocated Resources`
  6. `Expenses`
- Moved all 14 existing summary & financial items (`Pickup and Drop`, `Created Date`, `Publish Date`, `Last Booking Date`, `Total Seats`, `Booked`, `Not Booked`, `Booked Travelers`, `Food Info`, `Price /Adult`, `Price /Child`, `Income`, `Expenses`, `Profit`) inside `Overview` with **zero duplication outside Overview**.
- Made `.tab-bar` horizontally scrollable on tablet/mobile (`overflow-x: auto; white-space: nowrap;`).
- Visually inspected `trip-details_1366.png` — confirmed all 6 tabs in exact order, `Overview` active by default with orange underline, and clean summary layout.

## 3. Build & Verification Results
- `npm run build --prefix TravelSaasClient`: **PASS** (`0` errors, `dist/travel-saas-client`)
- `node responsive-qa-audit.js`: **PASS** (`77/77` checks, `0` overflows, `0` console errors)
- Visually inspected: `dashboard_1366.png`, `dashboard_360.png`, `trip-details_1366.png`, `trips_360.png`.
