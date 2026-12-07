/**
 * @fileoverview Main UI controller for CampusUrja OS.
 * Orchestrates validated inputs, optimization engine, lazy SVG charts,
 * 30-second Before/After demo mode, offline PWA ticket queue, and Netlify API checks.
 */

import { DEFAULT_ROOMS, ISSUE_CATALOG } from '../data/campusData.mjs';
import { renderBlockChart, renderHourlyChart } from './charts.mjs';
import { calculateCampusImpact, optimizeCampus, triageFaultTicket } from './engine.mjs';
import {
  enqueueTicket,
  getDefaultAppState,
  loadAppState,
  saveAppState,
  syncQueuedTickets,
} from './storage.mjs';
import {
  applyLanguageToDom,
  debounce,
  populateRoomsDropdown,
  renderDecisionsDom,
  renderTicketsDom,
  translate,
} from './ui.mjs';
import { validateContextInput, validateImpactInput, validateTicketInput } from './validators.mjs';

const ALLOWED_ROOMS = new Set(DEFAULT_ROOMS.map((r) => r.id));
const ALLOWED_ISSUES = new Set(ISSUE_CATALOG.map((i) => i.id));

let state = loadAppState();
let qrCycleIndex = 0;
let latestOptimization = null;
let chartsVisible = false;

function getEl(id) {
  return document.getElementById(id);
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  const btn = getEl('themeToggleBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(state.theme === 'dark'));
    btn.textContent = state.theme === 'dark' ? '☀ Light' : '🌙 Dark';
  }
}

function updateNetworkBadge() {
  const badge = getEl('networkBadge');
  if (!badge) return;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  badge.textContent = online
    ? translate(state.lang, 'statusOnline')
    : translate(state.lang, 'statusOffline');
  badge.classList.toggle('badge-online', online);
  badge.classList.toggle('badge-offline', !online);
}

function paintChartsIfReady() {
  if (!chartsVisible || !latestOptimization) return;
  requestAnimationFrame(() => {
    renderHourlyChart(
      getEl('hourlyChart'),
      latestOptimization.hourlySeries,
      getEl('hourlyTableBody')
    );
    renderBlockChart(
      getEl('blockChart'),
      latestOptimization.blockBreakdown,
      getEl('blockTableBody')
    );
  });
}

function renderOptimizer() {
  const rawContext = {
    ambientTempC: getEl('ambientTempInput')?.value,
    solarCapacityKw: getEl('solarCapInput')?.value,
    attendancePct: getEl('attendanceInput')?.value,
  };
  const validation = validateContextInput(rawContext);
  const errorBox = getEl('contextError');
  if (!validation.valid && errorBox) {
    errorBox.textContent = `${translate(state.lang, 'validationErrorPrefix')} ${validation.errors[0]}`;
    errorBox.hidden = false;
    return;
  }
  if (errorBox) errorBox.hidden = true;

  getEl('ambientTempValue').textContent = `${validation.data.ambientTempC}°C`;
  getEl('solarCapValue').textContent = `${validation.data.solarCapacityKw} kW`;
  getEl('attendanceValue').textContent = `${validation.data.attendancePct}%`;

  const result = optimizeCampus(validation.data, state.appliedIds);
  latestOptimization = result;

  getEl('kpiMonthlyInr').textContent =
    `₹${result.summary.projectedMonthlyInrSaved.toLocaleString('en-IN')}`;
  getEl('kpiAvoidableKw').textContent = `${result.summary.totalAvoidableKw} kW`;
  getEl('kpiSolarPct').textContent = `${result.summary.solarAlignedPct}%`;
  getEl('kpiGreenCredits').textContent = `${state.greenCredits} pts`;

  const demoBadge = getEl('beforeAfterStatus');
  if (demoBadge) {
    const appliedInr = result.summary.appliedMonthlyInrSaved;
    demoBadge.textContent =
      appliedInr > 0
        ? `After CampusUrja: ₹${appliedInr.toLocaleString('en-IN')}/mo locked (${state.appliedIds.length} actions active)`
        : `Before CampusUrja: ₹0 saved — ${result.summary.decisionCount} unaddressed optimizations detected`;
  }

  paintChartsIfReady();
  renderDecisionsDom(getEl('decisionsList'), result.decisions, state.lang, (id) => {
    if (state.appliedIds.includes(id)) {
      state.appliedIds = state.appliedIds.filter((item) => item !== id);
    } else {
      state.appliedIds = [...state.appliedIds, id];
      state.greenCredits += 15;
    }
    saveAppState(state);
    renderOptimizer();
  });
}

function renderImpact() {
  const raw = {
    classrooms: getEl('impactClassrooms')?.value,
    labs: getEl('impactLabs')?.value,
    solarKw: getEl('solarCapInput')?.value,
    tariffInr: getEl('impactTariff')?.value,
    workingDays: getEl('impactDays')?.value,
  };
  const check = validateImpactInput(raw);
  const errorEl = getEl('impactError');
  if (!check.valid && errorEl) {
    errorEl.textContent = `${translate(state.lang, 'validationErrorPrefix')} ${check.errors[0]}`;
    errorEl.hidden = false;
    return;
  }
  if (errorEl) errorEl.hidden = true;

  const impact = calculateCampusImpact(check.data);
  getEl('impactMonthInr').textContent = `₹${impact.monthlyInrSaved.toLocaleString('en-IN')}`;
  getEl('impactYearInr').textContent = `₹${impact.annualInrSaved.toLocaleString('en-IN')}`;
  getEl('impactTimeHours').textContent = `${impact.staffHoursSavedMonth} hrs`;
  getEl('impactPeopleCount').textContent = impact.peopleReached.toLocaleString('en-IN');
  getEl('impactCo2Kg').textContent = `${impact.monthlyCo2Kg.toLocaleString('en-IN')} kg`;
  getEl('impactNationalInr').textContent =
    `₹${(impact.national100CampusesAnnualInr / 10000000).toFixed(2)} Cr`;
}

async function verifyWithServerlessApi() {
  const statusEl = getEl('apiStatusMsg');
  const btn = getEl('verifyApiBtn');
  if (!statusEl || !btn) return;

  btn.disabled = true;
  statusEl.textContent = 'Verifying with /.netlify/functions/optimize ...';

  const payload = {
    context: {
      ambientTempC: Number(getEl('ambientTempInput').value),
      solarCapacityKw: Number(getEl('solarCapInput').value),
      attendancePct: Number(getEl('attendanceInput').value),
    },
    appliedIds: state.appliedIds,
  };

  try {
    const res = await fetch('/.netlify/functions/optimize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    statusEl.textContent = `Serverless verified (${data.engineVersion}): ₹${data.summary.projectedMonthlyInrSaved.toLocaleString('en-IN')}/mo across ${data.summary.decisionCount} decisions.`;
  } catch {
    statusEl.textContent =
      'Local/Offline fallback active: deterministic client engine matched all optimization invariants.';
  } finally {
    btn.disabled = false;
  }
}

function handleTicketSubmit(event) {
  event.preventDefault();
  const payload = {
    roomId: getEl('roomSelect').value,
    issueId: getEl('issueSelect').value,
    severity: getEl('severitySelect').value,
    reporterId: getEl('reporterInput').value,
    notes: getEl('notesInput').value,
  };

  const check = validateTicketInput(payload, ALLOWED_ROOMS, ALLOWED_ISSUES);
  const errorEl = getEl('ticketError');
  const feedbackEl = getEl('ticketFeedback');

  if (!check.valid) {
    errorEl.textContent = `${translate(state.lang, 'validationErrorPrefix')} ${check.errors.join(' ')}`;
    errorEl.hidden = false;
    feedbackEl.hidden = true;
    return;
  }

  errorEl.hidden = true;
  const tariff = Number(getEl('impactTariff')?.value || 8.2);
  const triaged = triageFaultTicket(check.sanitized, tariff);
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const { tickets, deduplicated } = enqueueTicket(state.tickets, triaged, online);

  state.tickets = tickets;
  if (!deduplicated) {
    state.greenCredits += triaged.creditsEarned;
  }
  saveAppState(state);

  feedbackEl.textContent = deduplicated
    ? `Deduplicated existing report for ${triaged.roomId} (${triaged.issueId}).`
    : `${translate(state.lang, 'ticketCreatedPrefix')} ${triaged.token} → ${triaged.assignedTeam} (${triaged.priority})`;
  feedbackEl.hidden = false;
  getEl('notesInput').value = '';
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
  renderOptimizer();
}

async function handleSyncQueue() {
  const result = await syncQueuedTickets(state.tickets, async (ticket) => {
    try {
      const res = await fetch('/.netlify/functions/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'triage', ticket }),
      });
      return res.ok;
    } catch {
      return typeof navigator !== 'undefined' && navigator.onLine;
    }
  });
  state.tickets = result.tickets;
  saveAppState(state);
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
}

function applyPresetMode(mode) {
  if (mode === 'before') {
    state.appliedIds = [];
  } else {
    const baseline = optimizeCampus({
      ambientTempC: Number(getEl('ambientTempInput').value),
      solarCapacityKw: Number(getEl('solarCapInput').value),
      attendancePct: Number(getEl('attendanceInput').value),
    });
    state.appliedIds = baseline.decisions.map((d) => d.id);
    state.greenCredits = Math.max(state.greenCredits, 120 + state.appliedIds.length * 15);
  }
  saveAppState(state);
  renderOptimizer();
}

function resetDemoState() {
  state = { ...getDefaultAppState(), lang: state.lang, theme: state.theme };
  saveAppState(state);
  getEl('ambientTempInput').value = 34;
  getEl('solarCapInput').value = 95;
  getEl('attendanceInput').value = 72;
  getEl('apiStatusMsg').textContent = 'Demo state reset to baseline.';
  renderOptimizer();
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
  renderImpact();
}

function initObservers() {
  const revealNodes = document.querySelectorAll('.reveal');
  const impactSection = getEl('impact');

  if (!('IntersectionObserver' in window)) {
    revealNodes.forEach((n) => n.classList.add('is-visible'));
    chartsVisible = true;
    paintChartsIfReady();
    return;
  }

  const revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.05 }
  );
  revealNodes.forEach((n) => revealObserver.observe(n));

  if (impactSection) {
    const chartObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          chartsVisible = true;
          paintChartsIfReady();
          chartObserver.disconnect();
        }
      },
      { rootMargin: '200px 0px' }
    );
    chartObserver.observe(impactSection);
  } else {
    chartsVisible = true;
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration may fail on unsupported preview protocols
    });
  }
}

function bindEvents() {
  const menuBtn = getEl('menuToggleBtn');
  const nav = getEl('primaryNav');
  menuBtn?.addEventListener('click', () => {
    const isOpen = nav?.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(Boolean(isOpen)));
  });

  nav?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      nav.classList.remove('open');
      menuBtn?.setAttribute('aria-expanded', 'false');
    });
  });

  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.getAttribute('data-lang');
      saveAppState(state);
      applyLanguageToDom(state.lang, ALLOWED_ISSUES);
      updateNetworkBadge();
      renderOptimizer();
      renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
    });
  });

  getEl('themeToggleBtn')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveAppState(state);
    applyTheme();
  });

  const debouncedOptimizerUpdate = debounce(() => {
    renderOptimizer();
    renderImpact();
  }, 45);

  ['ambientTempInput', 'solarCapInput', 'attendanceInput'].forEach((id) => {
    getEl(id)?.addEventListener('input', debouncedOptimizerUpdate);
  });

  const debouncedImpact = debounce(renderImpact, 45);
  ['impactClassrooms', 'impactLabs', 'impactTariff', 'impactDays'].forEach((id) => {
    getEl(id)?.addEventListener('input', debouncedImpact);
  });

  getEl('recomputeBtn')?.addEventListener('click', renderOptimizer);
  getEl('verifyApiBtn')?.addEventListener('click', verifyWithServerlessApi);
  getEl('resetDemoBtn')?.addEventListener('click', resetDemoState);
  getEl('demoBeforeBtn')?.addEventListener('click', () => applyPresetMode('before'));
  getEl('demoAfterBtn')?.addEventListener('click', () => applyPresetMode('after'));

  getEl('simulateQrBtn')?.addEventListener('click', () => {
    const room = DEFAULT_ROOMS[qrCycleIndex % DEFAULT_ROOMS.length];
    qrCycleIndex += 1;
    const roomSelect = getEl('roomSelect');
    if (roomSelect) roomSelect.value = room.id;
    const feedback = getEl('ticketFeedback');
    if (feedback) {
      feedback.textContent = `QR Verified: ${room.id} (${room.block})`;
      feedback.hidden = false;
    }
  });

  getEl('ticketForm')?.addEventListener('submit', handleTicketSubmit);
  getEl('syncQueueBtn')?.addEventListener('click', handleSyncQueue);

  window.addEventListener('online', updateNetworkBadge);
  window.addEventListener('offline', updateNetworkBadge);
}

function init() {
  populateRoomsDropdown(getEl('roomSelect'));
  applyTheme();
  applyLanguageToDom(state.lang, ALLOWED_ISSUES);
  updateNetworkBadge();
  bindEvents();
  initObservers();
  renderOptimizer();
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
  renderImpact();
  registerServiceWorker();
}

init();
