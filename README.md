# CampusUrja OS — Zero-Hardware Smart Campus Energy & Operations Twin

> **Hack2skill (H2S) — Build Smarter Ecosystems**  
> **Chosen Vertical:** **Campus** (Smart Campus Utilities, Automation & Analytics)

---

## 1. Project Title
**CampusUrja OS** (`campus-urja-os`)

## 2. Chosen Vertical
**Campus** — Student & staff utilities, campus energy automation, lab utilization, and maintenance analytics.

## 3. Problem Identified
Indian engineering and degree campuses—especially Tier-2 and Tier-3 institutions—lose **20% to 30%** of their institutional electricity budget to avoidable operational waste (*Bureau of Energy Efficiency [BEE], Ministry of Power, Govt. of India*). Three daily culprits drive this loss:
1. **Unoccupied Phantom Loads:** Lights, ceiling fans, ACs, and standby lab desktops left powered on in empty lecture halls and labs between timetable slots.
2. **Under-Utilized Parallel Labs:** Two 60-seat computer labs running simultaneously at 40% attendance instead of consolidating safely into one room.
3. **Tariff-Blind Heavy Scheduling:** High-draw workloads (ML/GPU clusters, CNC/welding workshops) scheduled during expensive evening Time-of-Day (ToD) peak tariffs (`₹10.80/kWh`) rather than midday rooftop solar surplus hours (`11:00–15:00 IST`).

Existing commercial smart-campus platforms require **₹15–50 lakh IoT sensor & smart-meter retrofits**, pricing out most Indian colleges.

## 4. Target Audience
- **Campus Facility Managers & Principals:** Need immediate `₹/month` energy reduction with zero hardware capex.
- **Department HODs & Lab Assistants:** Need conflict-free, accessibility-safe classroom/lab consolidation plans.
- **Electricians, HVAC & Plumbing Staff:** Need prioritized maintenance tickets in regional languages (**English, हिन्दी, मराठी**).
- **Students & Eco-Clubs:** Report faults via room QR codes—even in dead Wi-Fi basement labs—and earn Campus Green Credits.

## 5. Proposed Solution
**CampusUrja OS** is a **zero-hardware, offline-first Smart Campus Digital Twin** deployed as a lightweight Progressive Web App (PWA) with a companion Netlify Serverless Function. Instead of expensive IoT sensors, it combines **existing academic timetable occupancy, room equipment profiles, Indian DISCOM Time-of-Day tariffs, ambient weather, and rooftop solar capacity** to automate three core workflows:
1. **Context-Aware Room & Solar Optimizer:** Recommends safe, wheelchair-preserving room merges, flags empty-room phantom loads, shifts heavy lab batches into solar surplus hours, and locks adaptive BEE `25°C` AC setpoints.
2. **Offline-First Trilingual QR Fault Triage:** Students/staff scan or select a room QR code in **EN / हिन्दी / मराठी**, even offline. A rule-based triage engine calculates an Urgency Score (`0–100`), assigns priority (`P1-CRITICAL` to `P4-ROUTINE`), routes the right technician team, estimates `₹/hr` waste, and syncs queued offline tickets when connectivity returns.
3. **Live SVG Analytics & Impact Calculator:** Displays real-time Hourly Demand vs. Solar curves, Block-Wise savings bars, and a Campus/100-Campus National Impact Calculator using the **CEA India grid emission factor (`0.716 kg CO₂/kWh`)**.

## 6. Approach and Logic
- **Thermal Modeling (`computeThermalFactor`):** Scales campus HVAC demand dynamically from `0.35x` (cool morning `<=24°C`) up to `1.28x` (peak summer `>36°C`).
- **Accessibility-Preserving Bin Packing (`findConsolidationDecisions`):** Pairs concurrent rooms of matching `roomType` and `slotId` only when combined effective attendance stays `<= 90%` of host capacity and wheelchair accessibility is preserved.
- **ToD Solar Peak Shifting (`findSolarShiftDecisions`):** Flags heavy evening loads (`17:00–19:00`) when rooftop solar `>= 15 kW`, calculating exact `₹/day` arbitrage between evening peak (`₹10.80/kWh`) and solar surplus (`₹3.20/kWh`).
- **Weighted Fault Triage (`triageFaultTicket`):** Blends safety risk weighted by severity (`safetyWeight * 0.72 * severityMultiplier`, where `low: 0.75`, `medium: 1.0`, `high: 1.35`) plus hourly energy/water waste impact (`energyImpactScore`) to prevent hazardous electrical sparking from sitting behind routine projector faults.

## 7. Technology Stack
- **Tech & UI:** Indigo (`#3730A3`) & Saffron (`#F59E0B`) WCAG AA design system, Dark/Light mode, `Inter`/`Poppins` typography, responsive 8px grid, trilingual `EN / हिन्दी / मराठी`, PWA (`manifest.webmanifest` + `sw.js`), Netlify Functions (`netlify/functions/optimize.mjs`), and `_redirects` API routing.
- **Offline PWA:** Web App Manifest (`manifest.webmanifest`) + Cache-First Service Worker (`sw.js`) + `localStorage` outbox queue.
- **Backend / Serverless:** Netlify Functions (`netlify/functions/optimize.mjs`, Node.js ESM) sharing the pure optimization & validation modules.
- **Testing:** Native Node.js Test Runner (`node --test`) — zero `node_modules` required.
- **Security:** Strict CSP headers (`netlify.toml`), input clamping, HTML escaping, zero paid APIs, zero secrets.

## 8. How It Works (Main Features & Usage)
1. Adjust **Ambient Temp**, **Rooftop Solar (kW)**, and **Attendance Factor (%)** to observe instant recalculation of KPIs, SVG charts, and optimization cards.
2. Click **Apply Plan** on any recommendation to lock in savings and earn Campus Green Credits, or click **Verify via Serverless API** to cross-check against `/.netlify/functions/optimize`.
3. Switch languages (**EN / हिन्दी / मराठी**) or themes (**Dark / Light**) in the top bar.
4. Use **Simulate QR Scan** and submit a fault ticket (works offline too!) to observe automated `P1–P4` routing and SLA assignment.
5. Configure your institution's rooms, labs, and tariff in the **Impact Calculator** to forecast annual `₹` and `CO₂` savings.

## 9. Deployment Instructions (Running Locally & Live)
### Local Setup & Tests
```bash
git clone <your-public-repo-url>
cd campus-urja
npm test
npm run dev
```
Open `http://localhost:3000` (or the printed local URL) in your browser.

### Deploy on Netlify
1. Push the single `main` branch to a public GitHub repository (`< 10 MB`).
2. Import the repository in **Netlify** (`Add new site` -> `Import an existing project`).
3. Set **Build command** to *(empty)* and **Publish directory** to `.` (automatically read from `netlify.toml`).
4. Deploy and test the live URL + `/.netlify/functions/optimize`.

## 10. Assumptions and Limitations
- **Assumptions:** Baseline loads model a typical 50-room Indian engineering campus with Maharashtra DISCOM-inspired ToD tariff bands and CEA's `0.716 kg CO₂/kWh` emission factor.
- **Limitations:** Because CampusUrja OS is intentionally zero-hardware, power readings are deterministic physics estimates derived from room equipment ratings and timetable occupancy rather than live sub-meter telemetry (though the modular `optimizeCampus` API can ingest real smart-meter JSON payloads in future phases).

## 11. Live Application Link
- **Live URL:** https://campus-urja-os.netlify.app
- **Participation Mode:** Individual submission (Hack2skill Build Smarter Ecosystems)

## 12. Verifiable Citations
1. **Bureau of Energy Efficiency (BEE), Ministry of Power, Govt. of India** — 20–30% energy savings potential in Indian institutional/educational buildings via operational efficiency and automation.
2. **AICTE Clean & Smart Campus Guidelines** — Framework encouraging per-capita energy, water, and digital sustainability metrics across Indian technical institutions.
3. **Central Electricity Authority (CEA), Govt. of India** — `0.716 kg CO₂/kWh` national grid baseline emission factor.
4. **India Skills Report 2025 (Wheebox / CII / AICTE / AIU) & AISHE (Ministry of Education)** — Maharashtra & Pune highlighted among India's premier technical education and talent ecosystems.
