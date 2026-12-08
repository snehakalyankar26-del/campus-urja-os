# CampusUrja OS Architecture

## 1. System Overview

CampusUrja OS is an offline-first, zero-hardware decision-support application built with static ES Modules (`index.html` + `src/`) and a companion Netlify Serverless Function (`netlify/functions/optimize.mjs`). Both client and serverless execution share the exact same pure decision engine (`src/js/engine.mjs`) and input validation layer (`src/js/validators.mjs`), guaranteeing deterministic parity even when a campus user loses cellular or Wi-Fi connectivity.

## 2. Layered Separation of Concerns

```text
+-------------------------------------------------------------------+
| Presentation Layer (index.html, styles.css, app.mjs, ui, charts)  |
| - Trilingual UI (EN/HI/MR), WCAG AA Dark/Light, SVG + Data Tables |
+---------------------------------+---------------------------------+
                                  | Validated State & Actions
+---------------------------------v---------------------------------+
| Domain & Validation Layer (engine, triage, impact, validators)    |
| - Room Merge Bin-Packing | MSEDCL ToD Solar Shift | Fault Triage  |
+---------------------------------+---------------------------------+
                                  |
        +-------------------------+-------------------------+
        |                                                   |
+-------v-------------------------+   +---------------------v-------+
| Offline PWA & Queue             |   | Serverless Verification       |
| sw.js + storage.mjs + api.mjs   |   | netlify/functions/optimize  |
| Dedupe + Retry Outbox Queue     |   | 16KB + RateLimit + CORS API |
+---------------------------------+   +-----------------------------+
```

## 3. Core Decision Logic

1. **Thermal & Occupancy Modeling**:
   - Ambient temperature scales HVAC compressor load using `computeThermalFactor(ambientTempC)`.
   - Empty rooms (`effectivePresent === 0`) still consume phantom load (`0.75 * baseLoadKw + 0.85 * acLoadKw * thermalFactor`), immediately triggering a `phantom_shutdown` alert.
2. **Accessibility-Preserving Room Consolidation**:
   - Concurrent rooms of matching `roomType` and `slotId` are paired if combined headcount `<= 90%` of host room capacity AND wheelchair accessibility is never downgraded (`!donor.wheelchairAccess || host.wheelchairAccess`).
3. **DISCOM Time-of-Day (ToD) Solar Shifting**:
   - Heavy loads (`ML Training Cluster`, `CNC & Welding Shop`) scheduled during evening peak ToD (`17:00–19:00`, `₹10.80/kWh`) are flagged to shift into the rooftop solar surplus window (`11:00–15:00`, `₹3.20/kWh`) whenever rooftop solar `>= 15 kW`.
4. **QR Fault Triage Scoring**:
   - `urgencyScore = min(100, round(safetyWeight * 0.72 * severityMultiplier + energyImpactScore))`
   - Routes tickets to `P1-CRITICAL (15 mins)` through `P4-ROUTINE (24 hrs)` with hourly `₹/hr` waste telemetry.
