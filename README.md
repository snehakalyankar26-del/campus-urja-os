# CampusUrja OS — Zero-Hardware Smart Campus Twin (India)

[![CI Gate](https://github.com/snehakalyankar26-del/campus-urja-os/actions/workflows/ci.yml/badge.svg)](https://github.com/snehakalyankar26-del/campus-urja-os/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-3730A3.svg)](./LICENSE)
[![Live on Netlify](https://img.shields.io/badge/Live-Netlify-16A34A.svg)](https://campus-urja-os.netlify.app/)

> **Hack2skill (H2S) — Build Smarter Ecosystems** · **Chosen Vertical:** **Campus**  
> **Live App:** https://campus-urja-os.netlify.app/ · **Repo:** https://github.com/snehakalyankar26-del/campus-urja-os

---

## 1. Problem Identified & Feature-to-Problem Mapping

Indian campuses lose **20% to 30%** of institutional electricity to avoidable operational waste ([BEE India, 2023](https://beeindia.gov.in)), while commercial IoT sub-metering retrofits cost **₹15–50 lakh**—pricing out Tier-2/3 colleges pursuing [AICTE Clean & Smart Campus (2019)](https://www.aicte-india.org/initiatives/clean-smart-campus-award) targets.

| Campus Pain Point                       | Verifiable Impact                                                                                                                      | CampusUrja OS Feature                                                                 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Empty halls & standby lab PCs           | 20–30% institutional waste ([BEE, 2023](https://beeindia.gov.in))                                                                      | `findConsolidationDecisions`: phantom shutdown & `<=90%` accessible room merges       |
| Heavy GPU/CNC runs in evening ToD peak  | `₹10.80/kWh` peak vs `₹3.20/kWh` solar + `0.716 kg CO2/kWh` ([CEA v19.0, 2023](https://cea.nic.in/cdm-co2-baseline-database/?lang=en)) | `findSolarShiftDecisions`: shifts heavy batches into `11:00–15:00` solar surplus      |
| Dead Wi-Fi basements & language barrier | Delayed electrical/water fault response                                                                                                | Offline PWA (`sw.js`, `storage.mjs`) + `EN / हिन्दी / मराठी` QR triage (`P1–P4`)       |
| Lack of zero-capex ROI visibility       | Administrators lack auditable numbers                                                                                                  | Live SVG charts + accessible tables + Impact Calculator (`₹`, `hrs`, `people`, `CO2`) |

---

## 2. System Architecture (Mermaid)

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

See [docs/architecture.md](./docs/architecture.md), [docs/threat-model.md](./docs/threat-model.md), and [docs/accessibility-report.md](./docs/accessibility-report.md) for detailed design and verification evidence.

---

## 3. Worked Numerical Example (Rupees & kg CO₂)

For a typical **50-room Indian engineering campus** (`36` classrooms, `14` labs, `95 kW` rooftop solar, `₹8.20/kWh` tariff, `24` working days/month):

1. **Daily Energy Saved:** `(36 × 2.1) + (14 × 9.4) + (min(95 × 1.4, 14 × 12) × 0.35) = 75.6 + 131.6 + 46.55 = 253.75 kWh/day`
2. **Monthly Energy Saved:** `253.75 × 24 = 6,090 kWh/month`
3. **Monthly Cost Saved:** `6,090 × ₹8.20 = ₹49,938/month` (**`₹5,99,256/year`**)
4. **Monthly CO₂ Avoided:** `6,090 × 0.716 kg CO2/kWh = 4,360 kg CO2/month` ([CEA v19.0, 2023](https://cea.nic.in/cdm-co2-baseline-database/?lang=en))
5. **People & Time Impact:** `(36 × 52) + (14 × 35) = 2,362 students & staff reached`; `Math.round((36 + 14 × 1.5) × 0.85) = 48 staff hrs/month` saved.

---

## 4. 30-Second Judge Before / After Demo

1. Open https://campus-urja-os.netlify.app/ and scroll to **Live Demo**.
2. Click **Before CampusUrja** → shows `₹0/mo` locked with `6` unaddressed optimization alerts.
3. Click **After CampusUrja (Apply All)** → locks all room merges, phantom shutdowns, solar peak shifts, and `25°C` BEE HVAC setpoint in one click, updating the KPI strip, hourly solar curve, and block-wise bars live.

---

## 5. Methodology, Assumptions, Pilot Plan & Business Model

- **Assumptions & Limitations:** Uses rated classroom/lab power profiles, MSEDCL-modeled ToD tariff bands, and timetable occupancy rather than physical sub-meters (eliminating ₹15–50L capex). Future Phase 3 adds an optional MQTT/JSON smart-meter bridge.
- **4-Week Campus Pilot Plan (NMIET Pune):** Week 1 timetable & QR sticker onboarding (50 rooms) → Week 2–3 daily lab merge & offline fault routing → Week 4 MSEDCL bill delta audit (**Success KPIs:** `>= 18%` monthly kWh reduction, `< 1 hr` P1/P2 fault SLA, `>= 60%` student/staff QR adoption).
- **Business Model:** **Free** core PWA + QR triage for rural/aided institutions; **₹4,999/month Pro** tier for ERP timetable sync, DISCOM bill OCR, and NAAC/AICTE Green Audit PDF exports.

---

## 6. Local Setup, Quality Gates & Deployment

```bash
git clone https://github.com/snehakalyankar26-del/campus-urja-os.git
cd campus-urja-os
npm install
npm run lint
npm run format:check
npm test
npm run build
npm run test:e2e
```

- **Netlify Build Command:** `npm run build`
- **Netlify Publish Directory:** `dist`
- **Netlify Functions Directory:** `netlify/functions`

---

## 7. Project Scorecard & Governance

- [SECURITY.md](./SECURITY.md) · [Threat Model](./docs/threat-model.md) · [Accessibility Report](./docs/accessibility-report.md) · [Pitch & 8 Judge Q&As](./docs/presentation-pitch.md) · [CONTRIBUTING.md](./CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) · [CHANGELOG.md](./CHANGELOG.md) · [MIT License](./LICENSE)
