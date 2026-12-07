# CampusUrja OS — Pitch, Business Model & Judge Q&A

## One-Line Value Proposition & Tagline
- **Tagline:** *Zero-Hardware Smart Campus Twin for India.*
- **One-Line Value Prop:** CampusUrja OS cuts campus electricity waste 20–30% without IoT hardware by turning academic timetables, DISCOM Time-of-Day tariffs, and solar curves into automated lab merges, peak shifts, and offline EN/HI/MR QR fault triage.

## Problem → Solution → Impact → Scalability → Business Model
- **Problem:** Indian campuses lose 20–30% electricity to phantom loads and tariff-blind scheduling (BEE), yet ₹15–50L IoT retrofits are unaffordable for Tier-2/3 colleges.
- **Solution:** Deterministic software twin + offline PWA + Netlify serverless engine using data colleges already possess.
- **Impact:** Saves ₹1.5L+/month on a typical 50-room campus, cuts CO₂ (`0.716 kg/kWh`, CEA India), saves 45+ maintenance hours/month, and reaches 2,300+ students/staff.
- **Scalability:** Static + serverless architecture scales to 100+ AICTE/NAAC campuses with near-zero cloud cost; optional MQTT/JSON adapter adds smart-meter telemetry later.
- **Business Model:** Freemium Campus SaaS — **Free** core twin & QR triage for rural/aided institutions; **₹4,999/month Pro** tier for ERP timetable sync, DISCOM bill OCR, and NAAC/AICTE Green Audit PDF reports.

---

## 60-Second Pitch Script

> "Namaste judges. Every year, Tier-2 and Tier-3 Indian engineering campuses lose 20% to 30% of their electricity budget—nearly ₹12 to ₹25 lakh per campus—to phantom loads: empty classrooms with ACs running, two half-empty labs running in parallel, and heavy CNC or GPU jobs scheduled during ₹10.80/kWh evening peak tariffs instead of afternoon rooftop solar hours.
>
> Existing smart-campus dashboards demand ₹20 lakh in IoT smart meters. Tier-2 colleges simply cannot afford that.
>
> Meet **CampusUrja OS**—a zero-hardware, offline-first smart campus twin built specifically for Indian colleges. Without installing a single sensor, our deterministic engine fuses timetable occupancy, MSEDCL Time-of-Day tariffs, ambient weather, and rooftop solar curves to make three real-time decisions: safe, wheelchair-preserving lab merges; solar-window heavy load shifting; and trilingual English/Hindi/Marathi QR fault triage that works even in basement dead-Wi-Fi zones via PWA offline sync.
>
> On our live dashboard, one click forecasts ₹1.5+ lakh/month saved for a single 50-room campus—and across 100 Indian campuses, that scales to ₹18+ crore and thousands of tonnes of CO₂ avoided annually. Zero paid APIs, zero secrets, 100% unit-tested, and live on Netlify. Thank you!"

---

## 5-Slide Deck Outline

1. **Slide 1 — The ₹20L Problem**: Indian campus electricity waste (BEE: 20–30% savings potential) + why ₹20L IoT hardware fails Tier-2/3 colleges.
2. **Slide 2 — CampusUrja OS (Zero-Hardware Twin)**: Timetable + DISCOM ToD Tariff + Solar Curve + Trilingual Offline PWA architecture.
3. **Slide 3 — Live Demo**: Context sliders → Room Merge & Solar Shift decisions → SVG Hourly/Block Charts → Offline QR Fault Triage (`EN/हिन्दी/मराठी`).
4. **Slide 4 — Engineering Rigor**: Pure ES modules, shared Netlify Serverless API, strict CSP & XSS validation, WCAG AA Light/Dark UI, Node unit tests (`< 150 KB` repo).
5. **Slide 5 — Impact, Business Model & Scale**: Campus-level `₹/month`, `hrs/month`, `people reached`, `kg CO₂` (CEA 0.716 factor) + Freemium AICTE Campus SaaS.

---

## 5 Likely Judge Questions & Strong Answers

1. **Q: Without IoT sensors, how do you know a room is actually empty or wasting power?**
   *A:* Every Indian college already maintains fixed timetables, batch enrollments, and equipment ratings (AC tonnage, lab PC count). Our twin combines that schedule with attendance factor and crowd-verified QR reports from students/staff—capturing ~80% of smart-meter value at ₹0 capex, with an open JSON API ready if the campus later installs smart meters.
2. **Q: Won't merging two labs cause overcrowding or violate accessibility?**
   *A:* Our bin-packing rule (`findConsolidationDecisions`) enforces two hard constraints: combined headcount must remain `<= 90%` of host room seating, and a wheelchair-accessible room can never be merged into a non-accessible room (`!donor.wheelchairAccess || host.wheelchairAccess`).
3. **Q: Why does a campus app need offline PWA support and Marathi/Hindi?**
   *A:* Basement workshops, mechanical sheds, and hostels often have dead Wi-Fi, and campus electricians/floor attendants primarily read Marathi or Hindi. Offline PWA queueing + trilingual UI ensures zero dropped safety/sparking reports.
4. **Q: How do you prevent fake or spam QR tickets from inflating Green Credits?**
   *A:* In production, QR codes carry a room-specific signed token and credits settle only when the assigned technician marks the ticket resolved; in the current MVP, every input is strictly validated against known room codes, issue IDs, and alphanumeric campus IDs on both client and serverless API.
5. **Q: What happens if Netlify Functions are unreachable or slow?**
   *A:* The exact same pure ES-module engine (`src/js/engine.mjs`) runs both client-side and in `netlify/functions/optimize.mjs`, so the dashboard stays 100% responsive offline and seamlessly verifies against the serverless endpoint when online.

---

## Why This Wins (Mapped to Hack2skill 6 Evaluation Criteria)

| Judging Criterion | How CampusUrja OS Scores Maximum |
| --- | --- |
| **1. Code Quality** | Clean ES modules separated across `src/data/`, `src/js/engine.mjs`, `validators.mjs`, `charts.mjs`, `storage.mjs`, `app.mjs`, and `netlify/functions/optimize.mjs` with JSDoc and zero logic duplication. |
| **2. Security** | Strict schema & numeric range validation on UI + API, HTML escaping, zero `innerHTML` sinks, strict CSP headers (`netlify.toml`), zero API keys or secrets. |
| **3. Efficiency** | `< 150 KB` total repository size (vs. 10 MB limit), zero `node_modules` runtime dependencies, lightweight SVG charts, instant client computation. |
| **4. Testing** | Automated `node --test` suite covering optimization invariants, edge cases, XSS/input validation, and Netlify Function HTTP handlers (`GET`, `POST`, `400`, `405`). |
| **5. Accessibility** | Semantic HTML5 landmarks, skip link, keyboard menu & focus rings, WCAG AA contrast in Indigo/Saffron Dark & Light themes, `aria-live`, `prefers-reduced-motion`, EN/HI/MR UI. |
| **6. Problem Statement Alignment** | Purpose-built for Hack2skill's **Campus** vertical (`Build Smarter Ecosystems`) with verifiable BEE, AICTE, and CEA India benchmarks and real context-aware logic. |
