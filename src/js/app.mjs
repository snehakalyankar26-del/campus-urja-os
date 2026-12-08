/**
 * @fileoverview Main UI controller for CampusUrja OS.
 * Orchestrates validated inputs, optimization engine, lazy SVG charts,
 * 30-second Before/After demo mode, and offline PWA ticket queue.
 */

import { DEFAULT_ROOMS, DEFAULT_TARIFF_INR_PER_KWH, ISSUE_CATALOG } from '../data/campusData.mjs';
import { syncTicketWithApi, verifyOptimizationWithApi } from './api.mjs';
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
  applyThemeToDom,
  debounce,
  initViewportObservers,
  populateRoomsDropdown,
  renderDecisionsDom,
  renderTicketsDom,
  translate,
  updateNetworkBadgeDom,
} from './ui.mjs';
import { validateContextInput, validateImpactInput, validateTicketInput } from './validators.mjs';

const ALLOWED_ROOMS = new Set(DEFAULT_ROOMS.map((r) => r.id));
const ALLOWED_ISSUES = new Set(ISSUE_CATALOG.map((i) => i.id));
const DEFAULT_CONTEXT = { ambientTempC: 34, solarCapacityKw: 95, attendancePct: 72 };
const GREEN_CREDIT_PER_ACTION = 15;
const CRORE_DIVISOR = 10_000_000;
const SLIDER_DEBOUNCE_MS = 45;

let state = loadAppState();
let qrCycleIndex = 0;
let latestOptimization = null;
let chartsVisible = false;

/**
 * Looks up a DOM element by its ID.
 * @param {string} id - Element identifier.
 * @returns {HTMLElement | null}
 */
function getEl(id) {
  return document.getElementById(id);
}

/**
 * Renders both SVG charts and data tables once the impact section is near viewport.
 */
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

/**
 * Toggles an optimization recommendation and updates persisted Green Credits.
 * @param {string} id - Decision identifier.
 */
function handleDecisionToggle(id) {
  if (state.appliedIds.includes(id)) {
    state.appliedIds = state.appliedIds.filter((item) => item !== id);
  } else {
    state.appliedIds = [...state.appliedIds, id];
    state.greenCredits += GREEN_CREDIT_PER_ACTION;
  }
  saveAppState(state);
  renderOptimizer();
}

/**
 * Updates the Before/After demo banner text with current locked savings.
 * @param {Object} summary - Optimization summary KPIs.
 */
function updateBeforeAfterStatus(summary) {
  const demoBadge = getEl('beforeAfterStatus');
  if (!demoBadge) return;
  const appliedInr = summary.appliedMonthlyInrSaved;
  demoBadge.textContent =
    appliedInr > 0
      ? `After CampusUrja: ₹${appliedInr.toLocaleString('en-IN')}/mo locked (${state.appliedIds.length} actions active)`
      : `Before CampusUrja: ₹0 saved — ${summary.decisionCount} unaddressed optimizations detected`;
}

/**
 * Reads context sliders, validates bounds, runs optimizer, and updates KPIs/charts.
 */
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

  updateBeforeAfterStatus(result.summary);
  paintChartsIfReady();
  renderDecisionsDom(getEl('decisionsList'), result.decisions, state.lang, handleDecisionToggle);
}

/**
 * Validates Impact Calculator inputs and updates all 6 output metric cards.
 */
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
    `₹${(impact.national100CampusesAnnualInr / CRORE_DIVISOR).toFixed(2)} Cr`;
}

/**
 * Cross-checks client optimization results against the Netlify serverless function.
 */
async function handleVerifyServerless() {
  const statusEl = getEl('apiStatusMsg');
  const btn = getEl('verifyApiBtn');
  if (!statusEl || !btn) return;

  btn.disabled = true;
  statusEl.textContent = 'Verifying with /.netlify/functions/optimize ...';

  const context = {
    ambientTempC: Number(getEl('ambientTempInput').value),
    solarCapacityKw: Number(getEl('solarCapInput').value),
    attendancePct: Number(getEl('attendanceInput').value),
  };
  const response = await verifyOptimizationWithApi(context, state.appliedIds);
  statusEl.textContent = response.ok
    ? `Serverless verified (${response.data.engineVersion}): ₹${response.data.summary.projectedMonthlyInrSaved.toLocaleString('en-IN')}/mo across ${response.data.summary.decisionCount} decisions.`
    : response.errorMessage;
  btn.disabled = false;
}

/**
 * Validates and submits a QR fault report to the offline-first queue.
 * @param {SubmitEvent} event - Form submission event.
 */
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
  const tariff = Number(getEl('impactTariff')?.value || DEFAULT_TARIFF_INR_PER_KWH);
  const triaged = triageFaultTicket(check.sanitized, tariff);
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const { tickets, deduplicated } = enqueueTicket(state.tickets, triaged, online);

  state.tickets = tickets;
  if (!deduplicated) state.greenCredits += triaged.creditsEarned;
  saveAppState(state);

  feedbackEl.textContent = deduplicated
    ? `Deduplicated existing report for ${triaged.roomId} (${triaged.issueId}).`
    : `${translate(state.lang, 'ticketCreatedPrefix')} ${triaged.token} → ${triaged.assignedTeam} (${triaged.priority})`;
  feedbackEl.hidden = false;
  getEl('notesInput').value = '';
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
  renderOptimizer();
}

/**
 * Attempts to flush queued offline fault tickets to the serverless endpoint.
 */
async function handleSyncQueue() {
  const result = await syncQueuedTickets(state.tickets, syncTicketWithApi);
  state.tickets = result.tickets;
  saveAppState(state);
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
}

/**
 * Applies either unoptimized ('before') or full optimization ('after') demo preset.
 * @param {'before' | 'after'} mode - Preset identifier.
 */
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
    const minCredits =
      getDefaultAppState().greenCredits + state.appliedIds.length * GREEN_CREDIT_PER_ACTION;
    state.greenCredits = Math.max(state.greenCredits, minCredits);
  }
  saveAppState(state);
  renderOptimizer();
}

/**
 * Resets sliders, tickets, and applied decisions back to initial baseline values.
 */
function resetDemoState() {
  state = { ...getDefaultAppState(), lang: state.lang, theme: state.theme };
  saveAppState(state);
  getEl('ambientTempInput').value = DEFAULT_CONTEXT.ambientTempC;
  getEl('solarCapInput').value = DEFAULT_CONTEXT.solarCapacityKw;
  getEl('attendanceInput').value = DEFAULT_CONTEXT.attendancePct;
  getEl('apiStatusMsg').textContent = 'Demo state reset to baseline.';
  renderOptimizer();
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
  renderImpact();
}

/**
 * Binds mobile navigation drawer, language switcher, and theme toggle handlers.
 */
function bindNavAndPreferences() {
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
      updateNetworkBadgeDom(state.lang);
      renderOptimizer();
      renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
    });
  });

  getEl('themeToggleBtn')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveAppState(state);
    applyThemeToDom(state.theme);
  });
}

/**
 * Binds context sliders, action buttons, QR triage form, and connectivity listeners.
 */
function bindControlsAndForms() {
  const debouncedOptimizerUpdate = debounce(() => {
    renderOptimizer();
    renderImpact();
  }, SLIDER_DEBOUNCE_MS);
  ['ambientTempInput', 'solarCapInput', 'attendanceInput'].forEach((id) => {
    getEl(id)?.addEventListener('input', debouncedOptimizerUpdate);
  });

  const debouncedImpact = debounce(renderImpact, SLIDER_DEBOUNCE_MS);
  ['impactClassrooms', 'impactLabs', 'impactTariff', 'impactDays'].forEach((id) => {
    getEl(id)?.addEventListener('input', debouncedImpact);
  });

  getEl('recomputeBtn')?.addEventListener('click', renderOptimizer);
  getEl('verifyApiBtn')?.addEventListener('click', handleVerifyServerless);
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
  window.addEventListener('online', () => updateNetworkBadgeDom(state.lang));
  window.addEventListener('offline', () => updateNetworkBadgeDom(state.lang));
}

/**
 * Bootstraps the CampusUrja OS frontend application and registers the PWA worker.
 */
function init() {
  populateRoomsDropdown(getEl('roomSelect'));
  applyThemeToDom(state.theme);
  applyLanguageToDom(state.lang, ALLOWED_ISSUES);
  updateNetworkBadgeDom(state.lang);
  bindNavAndPreferences();
  bindControlsAndForms();
  initViewportObservers(() => {
    chartsVisible = true;
    paintChartsIfReady();
  });
  renderOptimizer();
  renderTicketsDom(getEl('ticketList'), getEl('syncQueueBtn'), state.tickets, state.lang);
  renderImpact();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration skipped:', err);
    });
  }
}

init();
