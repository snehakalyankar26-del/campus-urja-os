/**
 * @fileoverview Safe offline-first storage and queue manager for CampusUrja OS.
 * Falls back cleanly to in-memory storage when localStorage is unavailable.
 */

const STORAGE_KEY = 'campus_urja_state_v1';

const memoryFallback = new Map();

function readRaw() {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/security errors and use fallback
  }
  return memoryFallback.get(STORAGE_KEY) ?? null;
}

function writeRaw(serialized) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, serialized);
      return;
    }
  } catch {
    // Ignore storage quota/security errors and use fallback
  }
  memoryFallback.set(STORAGE_KEY, serialized);
}

/**
 * Loads persisted application state safely.
 * @returns {{ lang: string, theme: string, appliedIds: string[], tickets: Array<Object>, greenCredits: number }}
 */
export function loadAppState() {
  const defaults = {
    lang: 'en',
    theme: 'dark',
    appliedIds: [],
    tickets: [],
    greenCredits: 120,
  };
  const raw = readRaw();
  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw);
    return {
      lang: ['en', 'hi', 'mr'].includes(parsed.lang) ? parsed.lang : 'en',
      theme: ['dark', 'light'].includes(parsed.theme) ? parsed.theme : 'dark',
      appliedIds: Array.isArray(parsed.appliedIds) ? parsed.appliedIds.slice(0, 50) : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets.slice(0, 40) : [],
      greenCredits: Number.isFinite(Number(parsed.greenCredits)) ? Number(parsed.greenCredits) : 120,
    };
  } catch {
    return defaults;
  }
}

/**
 * Saves application state safely.
 * @param {Object} state
 */
export function saveAppState(state) {
  writeRaw(JSON.stringify(state));
}
