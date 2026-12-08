import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyLanguageToDom,
  applyThemeToDom,
  initViewportObservers,
  populateRoomsDropdown,
  renderDecisionsDom,
  renderTicketsDom,
  updateNetworkBadgeDom,
} from '../src/js/ui.mjs';

function createMockElement(tagName = 'div') {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();
  const el = {
    tagName: tagName.toUpperCase(),
    children: [],
    value: '',
    textContent: '',
    className: '',
    disabled: false,
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.get(k) ?? null;
    },
    classList: {
      toggle(cls, force) {
        if (force) classes.add(cls);
        else classes.delete(cls);
        return force;
      },
      add(cls) {
        classes.add(cls);
      },
      contains(cls) {
        return classes.has(cls);
      },
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    trigger(type) {
      listeners.get(type)?.();
    },
    appendChild(child) {
      this.children.push(child);
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
  };
  return el;
}

test('ui helpers update theme, language, network badge, and dropdowns', (t) => {
  const origDocument = globalThis.document;
  t.after(() => {
    globalThis.document = origDocument;
  });

  const themeBtn = createMockElement('button');
  const netBadge = createMockElement('span');
  const issueSelect = createMockElement('select');
  const roomSelect = createMockElement('select');
  const i18nNode = createMockElement('span');
  i18nNode.setAttribute('data-i18n', 'brandTitle');
  const langBtn = createMockElement('button');
  langBtn.setAttribute('data-lang', 'hi');

  const elements = new Map([
    ['themeToggleBtn', themeBtn],
    ['networkBadge', netBadge],
    ['issueSelect', issueSelect],
  ]);

  globalThis.document = {
    documentElement: createMockElement('html'),
    getElementById(id) {
      return elements.get(id) ?? null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-i18n]') return [i18nNode];
      if (sel === '[data-lang]') return [langBtn];
      return [];
    },
    createElement(tag) {
      return createMockElement(tag);
    },
  };

  applyThemeToDom('dark');
  assert.equal(globalThis.document.documentElement.getAttribute('data-theme'), 'dark');
  assert.equal(themeBtn.getAttribute('aria-pressed'), 'true');
  applyThemeToDom('light');
  assert.equal(themeBtn.getAttribute('aria-pressed'), 'false');

  updateNetworkBadgeDom('en');
  assert.ok(netBadge.textContent.length > 0);

  applyLanguageToDom('hi', new Set(['ac_empty_room']));
  assert.equal(globalThis.document.documentElement.getAttribute('lang'), 'hi');
  assert.equal(langBtn.getAttribute('aria-pressed'), 'true');
  assert.ok(issueSelect.children.length > 0);

  populateRoomsDropdown(roomSelect);
  assert.ok(roomSelect.children.length >= 8);
});

test('renderDecisionsDom, renderTicketsDom, and initViewportObservers work with fallback DOM', (t) => {
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;
  t.after(() => {
    globalThis.document = origDocument;
    globalThis.window = origWindow;
  });

  globalThis.document = {
    getElementById: () => null,
    querySelectorAll: () => [createMockElement('section')],
    createElement: (tag) => createMockElement(tag),
  };

  const container = createMockElement('div');
  renderDecisionsDom(container, [], 'en', () => {});
  assert.equal(container.children.length, 1);

  let toggledId = null;
  renderDecisionsDom(
    container,
    [
      {
        id: 'PHANTOM-1',
        type: 'phantom_shutdown',
        block: 'CS',
        kwSaved: 5,
        inrSavedPerDay: 90,
        title: 'Shut down',
        rationale: 'Empty',
        applied: false,
      },
      {
        id: 'SOLAR-1',
        type: 'solar_shift',
        block: 'ME',
        kwSaved: 3,
        inrSavedPerDay: 200,
        title: 'Shift',
        rationale: 'Peak',
        applied: true,
      },
    ],
    'en',
    (id) => {
      toggledId = id;
    }
  );
  assert.equal(container.children.length, 2);
  container.children[0].children[3].trigger('click');
  assert.equal(toggledId, 'PHANTOM-1');

  const ticketList = createMockElement('div');
  const syncBtn = createMockElement('button');
  renderTicketsDom(ticketList, syncBtn, [], 'en');
  assert.equal(syncBtn.disabled, true);

  renderTicketsDom(
    ticketList,
    syncBtn,
    [
      {
        token: 'CU-1',
        roomId: 'CS-LAB-201',
        priority: 'P1-CRITICAL',
        slaLabel: '15 mins',
        assignedTeam: 'Electrician',
        wasteInrPerHour: 10,
        creditsEarned: 40,
        syncStatus: 'queued',
        retryCount: 1,
        duplicateCount: 2,
      },
    ],
    'en'
  );
  assert.equal(syncBtn.disabled, false);

  globalThis.window = {};
  let readyCalled = false;
  initViewportObservers(() => {
    readyCalled = true;
  });
  assert.equal(readyCalled, true);
});
