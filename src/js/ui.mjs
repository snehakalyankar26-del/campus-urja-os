/**
 * @fileoverview Pure UI rendering helpers, theme/network indicators, observers,
 * debounce utility, and localization helpers separated from app.mjs.
 */

import { DEFAULT_ROOMS, ISSUE_CATALOG } from '../data/campusData.mjs';
import { TRANSLATIONS } from '../data/i18n.mjs';

const OBSERVER_ROOT_MARGIN = '200px 0px';

/**
 * Returns a localized string for the given translation key.
 * @param {string} lang - Language code ('en', 'hi', 'mr').
 * @param {string} key - Translation dictionary key.
 * @returns {string}
 */
export function translate(lang, key) {
  return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

/**
 * Debounces rapid slider/input events to avoid layout thrash.
 * @param {Function} fn - Callback to debounce.
 * @param {number} [delayMs] - Delay window in milliseconds.
 * @returns {Function}
 */
export function debounce(fn, delayMs = 60) {
  let timerId = null;
  return (...args) => {
    if (timerId !== null) clearTimeout(timerId);
    timerId = setTimeout(() => {
      timerId = null;
      fn(...args);
    }, delayMs);
  };
}

/**
 * Applies the active theme attribute and updates the theme toggle button state.
 * @param {'dark' | 'light'} theme - Active UI theme.
 */
export function applyThemeToDom(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('themeToggleBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(theme === 'dark'));
  btn.textContent = theme === 'dark' ? '☀ Light' : '🌙 Dark';
}

/**
 * Updates the online/offline PWA badge based on navigator connectivity.
 * @param {string} lang - Active UI language code.
 */
export function updateNetworkBadgeDom(lang) {
  const badge = document.getElementById('networkBadge');
  if (!badge) return;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  badge.textContent = online ? translate(lang, 'statusOnline') : translate(lang, 'statusOffline');
  badge.classList.toggle('badge-online', online);
  badge.classList.toggle('badge-offline', !online);
}

/**
 * Configures IntersectionObservers for scroll reveal animations and lazy chart painting.
 * @param {() => void} onChartsReady - Callback triggered when #impact enters or nears viewport.
 */
export function initViewportObservers(onChartsReady) {
  const revealNodes = document.querySelectorAll('.reveal');
  const impactSection = document.getElementById('impact');

  if (!('IntersectionObserver' in window)) {
    revealNodes.forEach((n) => n.classList.add('is-visible'));
    onChartsReady();
    return;
  }

  const revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    },
    { threshold: 0.05 }
  );
  revealNodes.forEach((n) => revealObserver.observe(n));

  if (!impactSection) {
    onChartsReady();
    return;
  }

  const chartObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      onChartsReady();
      chartObserver.disconnect();
    },
    { rootMargin: OBSERVER_ROOT_MARGIN }
  );
  chartObserver.observe(impactSection);
}

/**
 * Applies language translations and dynamically updates <html lang> for screen readers.
 * @param {string} lang - Active UI language code.
 * @param {Set<string>} allowedIssues - Whitelisted fault issue identifiers.
 */
export function applyLanguageToDom(lang, allowedIssues) {
  document.documentElement.setAttribute('lang', lang);

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key) node.textContent = translate(lang, key);
  });

  const issueSelect = document.getElementById('issueSelect');
  if (issueSelect) {
    const current = issueSelect.value;
    issueSelect.replaceChildren();
    for (const item of ISSUE_CATALOG) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = translate(lang, item.labelKey);
      issueSelect.appendChild(opt);
    }
    if (allowedIssues.has(current)) issueSelect.value = current;
  }

  document.querySelectorAll('[data-lang]').forEach((btn) => {
    const isActive = btn.getAttribute('data-lang') === lang;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
}

/**
 * Populates room QR selector dropdown.
 * @param {HTMLSelectElement | null} select - Room dropdown element.
 */
export function populateRoomsDropdown(select) {
  if (!select) return;
  select.replaceChildren();
  for (const room of DEFAULT_ROOMS) {
    const opt = document.createElement('option');
    opt.value = room.id;
    opt.textContent = `${room.id} · ${room.name}`;
    select.appendChild(opt);
  }
}

/**
 * Renders optimization decision cards with accessible buttons.
 * @param {HTMLElement | null} container - Decisions container element.
 * @param {Array<Object>} decisions - Ranked optimization decisions.
 * @param {string} lang - Active UI language code.
 * @param {(id: string) => void} onToggleDecision - Toggle callback.
 */
export function renderDecisionsDom(container, decisions, lang, onToggleDecision) {
  if (!container) return;
  container.replaceChildren();

  if (decisions.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted-text';
    p.textContent = translate(lang, 'emptyDecisions');
    container.appendChild(p);
    return;
  }

  for (const d of decisions) {
    const card = document.createElement('article');
    card.className = 'decision-card';

    const header = document.createElement('div');
    header.className = 'decision-header';

    const badge = document.createElement('span');
    badge.className = `pill pill-${d.type}`;
    badge.textContent = `${d.block} · -${d.kwSaved} kW`;

    const savings = document.createElement('span');
    savings.className = 'decision-savings';
    savings.textContent = `₹${d.inrSavedPerDay}/day`;
    header.append(badge, savings);

    const title = document.createElement('h4');
    title.textContent = d.title;

    const desc = document.createElement('p');
    desc.textContent = d.rationale;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = d.applied ? 'btn btn-applied' : 'btn btn-secondary';
    btn.setAttribute('aria-pressed', String(d.applied));
    btn.textContent = d.applied
      ? `✓ ${translate(lang, 'appliedBadge')}`
      : translate(lang, 'applyAction');
    btn.addEventListener('click', () => onToggleDecision(d.id));

    card.append(header, title, desc, btn);
    container.appendChild(card);
  }
}

/**
 * Renders triaged QR maintenance tickets safely via textContent.
 * @param {HTMLElement | null} list - Tickets list element.
 * @param {HTMLButtonElement | null} syncBtn - Offline queue sync button.
 * @param {Array<Object>} tickets - Triaged fault tickets.
 * @param {string} lang - Active UI language code.
 */
export function renderTicketsDom(list, syncBtn, tickets, lang) {
  if (!list) return;
  list.replaceChildren();

  const pendingCount = tickets.filter((item) => item.syncStatus === 'queued').length;
  if (syncBtn) {
    syncBtn.textContent = `${translate(lang, 'btnSyncQueue')} (${pendingCount})`;
    syncBtn.disabled = pendingCount === 0;
  }

  if (tickets.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted-text';
    empty.textContent = 'No faults logged yet. Click "Simulate QR Scan" to test instant triage.';
    list.appendChild(empty);
    return;
  }

  for (const ticket of tickets.slice(0, 6)) {
    const card = document.createElement('article');
    card.className = 'ticket-card';

    const top = document.createElement('div');
    top.className = 'ticket-top';

    const token = document.createElement('strong');
    token.textContent = `${ticket.token} · ${ticket.roomId}`;

    const prio = document.createElement('span');
    prio.className = `pill prio-${ticket.priority.slice(0, 2).toLowerCase()}`;
    prio.textContent = `${ticket.priority} · SLA ${ticket.slaLabel}`;
    top.append(token, prio);

    const meta = document.createElement('p');
    const retryNote = ticket.retryCount > 0 ? ` · retries: ${ticket.retryCount}` : '';
    const dupNote = ticket.duplicateCount > 1 ? ` · merged x${ticket.duplicateCount}` : '';
    meta.textContent = `${ticket.assignedTeam} · Waste ₹${ticket.wasteInrPerHour}/hr · +${ticket.creditsEarned} pts (${ticket.syncStatus}${retryNote}${dupNote})`;

    card.append(top, meta);
    list.appendChild(card);
  }
}
