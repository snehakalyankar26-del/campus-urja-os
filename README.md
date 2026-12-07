# CampusUrja OS — Zero-Hardware Smart Campus Twin (India)

[![CI Gate](https://github.com/snehakalyankar26-del/campus-urja-os/actions/workflows/ci.yml/badge.svg)](https://github.com/snehakalyankar26-del/campus-urja-os/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-3730A3.svg)](./LICENSE)
[![Live on Netlify](https://img.shields.io/badge/Live-Netlify-16A34A.svg)](https://campus-urja-os.netlify.app/)

> **Hack2skill (H2S) — Build Smarter Ecosystems** · **Individual Submission**  
> **Live Application Link:** https://campus-urja-os.netlify.app/  
> **Public Repository:** https://github.com/snehakalyankar26-del/campus-urja-os

---

## 1. Project Title

**CampusUrja OS** (`campus-urja-os`)

## 2. Chosen Vertical

**Campus** — Student & staff utilities, campus energy automation, lab utilization, and maintenance analytics.

## 3. Problem Identified

Indian engineering and degree campuses lose **20% to 30%** of institutional electricity to avoidable operational waste ([BEE India, 2023](https://beeindia.gov.in)):

1. **Unoccupied Phantom Loads:** Lights, fans, ACs, and standby lab PCs left running in empty halls between timetable slots.
2. **Under-Utilized Parallel Labs:** Concurrent half-empty computer labs running independently instead of safely consolidating.
3. **Tariff-Blind Heavy Scheduling:** High-draw workloads (ML/GPU clusters, CNC/welding workshops) running during evening Time-of-Day peak tariffs (`₹10.80/kWh`) instead of midday rooftop solar surplus (`11:00–15:00 IST`).

Existing commercial smart-campus platforms demand **₹15–50 lakh IoT sub-metering hardware**, pricing out Tier-2 and Tier-3 campuses pursuing [AICTE Clean & Smart Campus (2019)](https://www.aicte-india.org/initiatives/clean-smart-campus-award) goals.

## 4. Target Audience

- **Campus Facility Managers & Principals:** Need immediate `₹/month` bill reduction with zero hardware capex.
- **Department HODs & Lab Assistants:** Need conflict-free, wheelchair-accessible room consolidation plans.
- **Electricians, HVAC & Plumbing Staff:** Need prioritized maintenance tickets in regional languages (**English, हिन्दी, मराठी**).
- **Students & Eco-Clubs:** Report faults via room QR codes—even in dead Wi-Fi basement labs—and earn Campus Green Credits.

## 5. Proposed Solution

**CampusUrja OS** is a **zero-hardware, offline-first Smart Campus Digital Twin** built as a static Progressive Web App (PWA) with a hardened Netlify Serverless Function. It turns data every college already owns (timetables, room equipment ratings, Indian DISCOM Time-of-Day tariffs, weather, and rooftop solar capacity) into real-time decisions.

| Campus Pain Point                   | Verifiable Benchmark                                                                                                               | CampusUrja OS Feature                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Empty rooms & standby PCs           | 20–30% waste ([BEE, 2023](https://beeindia.gov.in))                                                                                | Phantom shutdowns & `<=90%` accessible room merges                              |
| Evening peak heavy labs             | `₹10.80` peak vs `₹3.20/kWh` solar + `0.716 kg CO2/kWh` ([CEA v19.0, 2023](https://cea.nic.in/cdm-co2-baseline-database/?lang=en)) | Solar peak shifting (`17:00` → `13:00` surplus)                                 |
| Dead Wi-Fi basements & language gap | Delayed electrical/water fault resolution                                                                                          | Offline PWA (`sw.js`, `storage.mjs`) + `EN / हिन्दी / मराठी` QR triage (`P1–P4`) |
| Lack of zero-capex ROI proof        | Administrators lack auditable figures                                                                                              | SVG charts + data tables + Impact Calculator (`₹`, `hrs`, `people`, `CO2`)      |

## 6. Approach and Logic (Workflows, Decision-Making & Rules)

```mermaid
flowchart LR
  U["Campus User (EN / HI / MR)"] --> UI["Static PWA UI (dist/ + sw.js)"]
  UI --> VAL["Validators (validators.mjs)"]
  VAL --> ENG["Pure Decision Engine (engine.mjs)"]
  UI --> QUEUE["Offline Outbox Queue (storage.mjs)"]
  QUEUE -->|"Online Sync"| API["Netlify Function (/api/optimize)"]
  API --> SEC["16KB Cap + Rate Limit + CORS"]
  SEC --> VAL
```

- **Thermal Scaling (`computeThermalFactor`):** Scales HVAC load from `0.35x` (`<=24°C`) up to `1.28x` (`>36°C`).
- **Accessibility-Preserving Bin Packing (`findConsolidationDecisions`):** Pairs concurrent rooms of matching `roomType` and `slotId` only when combined effective attendance is `<= 90%` of host capacity and wheelchair accessibility is preserved.
- **ToD Solar Peak Shifting (`findSolarShiftDecisions`):** Flags evening heavy loads (`17:00–19:00`) when rooftop solar `>= 15 kW`, calculating exact `₹/day` arbitrage.
- **Weighted Fault Triage (`triageFaultTicket`):** Computes `urgencyScore` (`0–100`) from `safetyWeight * 0.72 * severityMultiplier + energyImpactScore`, assigning `P1-CRITICAL (15 mins)` to `P4-ROUTINE (24 hrs)` with 10-minute duplicate suppression and retry tracking (`storage.mjs`).

### Worked Numerical Example (`₹` and `kg CO₂`)

For `36` classrooms, `14` labs, `95 kW` solar, `₹8.20/kWh`, `24` working days/month:

1. `Daily kWh Saved = (36 × 2.1) + (14 × 9.4) + (min(95 × 1.4, 14 × 12) × 0.35) = 253.75 kWh/day`
2. `Monthly Energy Saved = 253.75 × 24 = 6,090 kWh/month`
3. `Monthly Cost Saved = 6,090 × ₹8.20 = ₹49,938/month` (**`₹5,99,256/year`**)
4. `Monthly CO₂ Avoided = 6,090 × 0.716 = 4,360 kg CO₂/month` ([CEA v19.0, 2023](https://cea.nic.in/cdm-co2-baseline-database/?lang=en))
5. `People & Time Impact = 2,362 students/staff reached` and `48 staff hours/month saved`

## 7. Technology Stack

- **Frontend:** Semantic HTML5, CSS3 (Indigo `#3730A3` & Saffron `#F59E0B` WCAG 2.2 AA Dark/Light system), Vanilla JS ES Modules, zero-dependency SVG charts + paired HTML data tables, trilingual `EN / हिन्दी / मराठी` UI.
- **Offline PWA:** `manifest.webmanifest`, Stale-While-Revalidate `sw.js` with `offline.html` fallback, and deduplicating `localStorage` outbox queue (`storage.mjs`).
- **Build & Backend:** `esbuild` bundler/minifier (`scripts/build.mjs`) + Netlify Serverless Function (`netlify/functions/optimize.mjs`, Node 20+ ESM) with `16 KB` payload limit, `60/min` rate limiter, and strict CORS/CSP headers.
- **Quality & Testing:** ESLint (complexity `<=12`, depth `<=3`), Prettier, `node --test` (`>=85%` line coverage gate), Playwright E2E + `axe-core`, and GitHub Actions CI + Lighthouse CI.

## 8. How It Works (Main Features & Usage)

1. **30-Second Judge Before/After Demo:** In **Live Demo**, click **Before CampusUrja** (`₹0/mo` saved) and then **After CampusUrja (Apply All)** to watch KPIs, decisions, and charts update instantaneously.
2. **Live Context Tuning:** Adjust **Ambient Temp**, **Rooftop Solar (kW)**, and **Attendance Factor (%)**, or click **Verify via Serverless API** to cross-check `/api/optimize`.
3. **Offline QR Fault Triage:** Switch language (`EN / हिन्दी / मराठी`), click **Simulate QR Scan**, submit a fault (works offline too), and sync queued tickets.
4. **Impact Calculator:** Customize classrooms, labs, tariff, and working days to forecast campus and 100-campus national impact.

## 9. Deployment Instructions (Running Locally & Live)

```bash
git clone https://github.com/snehakalyankar26-del/campus-urja-os.git
cd campus-urja-os
npm install
npm run lint
npm run format:check
npm test
npm run build
npm run test:e2e
npm run dev
```

- **Netlify Deployment:** Build command `npm run build` · Publish directory `dist` · Functions directory `netlify/functions`.

## 10. Assumptions and Limitations

- **Assumptions:** Uses rated classroom/lab power profiles, MSEDCL-modeled ToD tariff bands, and CEA's `0.716 kg CO₂/kWh` factor.
- **Limitations:** Designed as zero-hardware software, power figures are deterministic physics estimates rather than live sub-meter readings. Future Phase 3 adds an optional MQTT/JSON smart-meter adapter.
- **Pilot & Business Model:** 4-week NMIET Pune pilot (`>=18%` MSEDCL bill kWh reduction target); **Free** core twin for rural/aided colleges, **₹4,999/month Pro** tier for ERP sync & NAAC/AICTE green audit PDFs.

## 11. Live Application Link & Governance

- **Live URL:** https://campus-urja-os.netlify.app/
- **Documentation & Governance:** [SECURITY.md](./SECURITY.md) · [Threat Model](./docs/threat-model.md) · [Accessibility Report](./docs/accessibility-report.md) · [Architecture](./docs/architecture.md) · [Pitch & 8 Judge Q&As](./docs/presentation-pitch.md) · [CONTRIBUTING.md](./CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) · [CHANGELOG.md](./CHANGELOG.md) · [MIT License](./LICENSE)
