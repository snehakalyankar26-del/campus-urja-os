# CampusUrja OS — Pitch, Deck & 8 Judge Q&As

## One-Line Value Proposition & Tagline

- **Tagline:** _Zero-Hardware Smart Campus Twin for India._
- **One-Line Value Prop:** CampusUrja OS cuts campus electricity waste 20–30% without IoT hardware by turning academic timetables, DISCOM Time-of-Day tariffs, and solar curves into automated lab merges, peak shifts, and offline EN/HI/MR QR fault triage.

---

## 60-Second Pitch Script

> "Namaste judges. Every year, Tier-2 and Tier-3 Indian engineering campuses lose 20% to 30% of their electricity budget—nearly ₹12 to ₹25 lakh per campus—to phantom loads: empty classrooms with ACs running, two half-empty labs running in parallel, and heavy CNC or GPU jobs scheduled during ₹10.80/kWh evening peak tariffs instead of afternoon rooftop solar hours.
>
> Existing smart-campus dashboards demand ₹20 lakh in IoT smart meters. Tier-2 colleges simply cannot afford that.
>
> Meet **CampusUrja OS**—a zero-hardware, offline-first smart campus twin built specifically for Indian colleges. Without installing a single sensor, our deterministic engine fuses timetable occupancy, MSEDCL Time-of-Day tariffs, ambient weather, and rooftop solar curves to make three real-time decisions: safe, wheelchair-preserving lab merges; solar-window heavy load shifting; and trilingual English/Hindi/Marathi QR fault triage that works even in basement dead-Wi-Fi zones via PWA offline sync.
>
> Click 'After CampusUrja' on our live app and you immediately see the before-and-after kW drop, ₹49,900+ monthly savings, and 4.3 tonnes of CO₂ avoided—100% unit-tested, axe-core verified with zero accessibility violations, and live on Netlify. Thank you!"

---

## 5-Slide Deck Outline

1. **Slide 1 — The ₹20L Problem**: BEE 20–30% institutional energy waste + why ₹15–50L IoT hardware blocks Tier-2/3 colleges.
2. **Slide 2 — Zero-Hardware Twin**: Timetable + DISCOM ToD Tariff + Solar Curve + Trilingual Offline PWA architecture.
3. **Slide 3 — 30-Second Live Demo**: Before/After toggle → Lab Merge & Solar Shift decisions → SVG + Data Tables → Offline EN/HI/MR QR Triage.
4. **Slide 4 — Engineering & Security**: Hardened Netlify API (`16 KB` cap, rate limit, CORS, strict CSP), ESLint/Prettier, `>95%` test coverage, `0` axe-core violations.
5. **Slide 5 — Impact, Pilot & SaaS Model**: Worked `₹` & `kg CO₂` formula (CEA `0.716`), 4-week NMIET Pune pilot plan, and Freemium `₹4,999/mo` Pro tier.

---

## 8 Likely Judge Questions & Strong Answers

1. **Q: Without IoT sensors, how do you detect wasted power in real time?**
   _A:_ Every college already maintains timetables, batch sizes, and rated AC/PC loads. Fusing those with attendance ratios and crowd-verified QR reports captures ~80% of smart-meter value at ₹0 capex.
2. **Q: Won't merging two labs cause overcrowding or hurt disabled students?**
   _A:_ `findConsolidationDecisions` enforces a hard `<= 90%` seating ceiling and forbids merging a wheelchair-accessible room into a non-accessible room (`!donor.wheelchairAccess || host.wheelchairAccess`).
3. **Q: Why build an offline PWA and Hindi/Marathi UI?**
   _A:_ Basement workshops have dead Wi-Fi, and campus electricians/floor staff read Marathi or Hindi. Offline queueing with deduplication and retry prevents dropped P1 electrical hazard alerts.
4. **Q: How is the serverless API protected against spam or injection?**
   _A:_ `netlify/functions/optimize.mjs` enforces a `16 KB` payload cap (`413`), per-IP `60 req/min` rate limit (`429`), strict CORS allowlist (`403`), regex whitelisting, and HTML escaping.
5. **Q: How do you prevent duplicate QR reports from spamming technicians?**
   _A:_ `enqueueTicket` in `src/js/storage.mjs` deduplicates identical `roomId + issueId` reports within a 10-minute window and tracks `duplicateCount` instead of creating noise.
6. **Q: Where do your rupee and CO₂ numbers come from?**
   _A:_ BEE India (20–30% commercial/institutional savings potential), MSEDCL-modeled ToD tariffs (`₹3.20` solar vs `₹10.80/kWh` peak), and CEA India CO₂ Baseline v19.0 (`0.716 kg CO₂/kWh`).
7. **Q: How will you run a real campus pilot?**
   _A:_ 4-week pilot at NMIET Pune: QR stickers on 50 rooms, daily lab merge advisories, and end-of-month comparison against the MSEDCL utility bill (target `>= 18%` kWh cut).
8. **Q: What is the business model if the core app is free?**
   _A:_ Core twin and QR triage remain free for rural/aided colleges; private universities pay `₹4,999/month` for ERP timetable sync, DISCOM bill OCR, and automated NAAC/AICTE green audit reports.
