/**
 * Pure player-name rules for the totem on-screen keyboard.
 * No DOM or Three.js imports so every rule is unit-testable in Node.
 *
 * Behaviour:
 * - Simple touch layout: QWERTY / ASDF (+Ñ) / ZXCV letter rows plus a bottom
 *   row with Limpiar, ESPACIO and BORRAR. No Shift/Caps state, no digits,
 *   no accent row and no confirm key inside the letter grid: LISTO lives on
 *   the action button below.
 * - Letters (A-Z, Ñ), accents (Á É Í Ó Ú Ü), digits 0-9 and single spaces are
 *   accepted by `applyKey`; symbols, emoji and multi-character strings are
 *   rejected.
 * - Case rule: letter keys always type UPPERCASE (`data-key="A"` -> `A`), so a
 *   player types `ANA` directly. `commitName('ANA') === 'ANA'` while
 *   `commitName('ana') === 'Ana'`.
 * - The raw name is capped at 12 characters (`NAME_MAX`); no leading or doubled
 *   spaces are accepted while typing.
 * - `commitName` cleans the raw value (trim, collapse spaces, strip symbols,
 *   limit 12, capitalize the first letter) and falls back to `DEFAULT_NAME`
 *   (`Invitado`) for empty, blank or symbol-only input.
 */
import { cleanPlayerName, GUEST_NAME, PLAYER_NAME_MAX } from '../core/StorageManager.js';

export const DEFAULT_NAME = GUEST_NAME;
export const NAME_MAX = PLAYER_NAME_MAX;

export const KEY_SPACE = ' ';
export const KEY_BACKSPACE = 'backspace';
export const KEY_CLEAR = 'clear';
export const KEY_CONFIRM = 'confirm';

const ALLOWED_CHAR = /^[\p{L}\p{N} ]$/u;
const LETTER_CHAR = /^[\p{L}]$/u;

function key(keyValue, extra = {}) {
  return Object.freeze({ key: keyValue, label: keyValue, ...extra });
}

function letterKey(ch) {
  return key(ch, { label: ch.toLocaleUpperCase('es'), kind: 'letter' });
}

/**
 * Simple QWERTY touch keyboard layout. Each entry is
 * `{ key, label, kind?, wide? }`; `key` is the uppercase letter identity (the
 * DOM `data-key`) passed to `applyKey` and `label` is the visible uppercase text.
 */
export const keyboardRows = Object.freeze([
  Object.freeze([...'QWERTYUIOP'].map(letterKey)),
  Object.freeze([...'ASDFGHJKLÑ'].map(letterKey)),
  Object.freeze([...'ZXCVBNM'].map(letterKey)),
  Object.freeze([
    key(KEY_SPACE, { label: 'ESPACIO', kind: 'space', wide: true }),
    key(KEY_BACKSPACE, { label: 'BORRAR', kind: 'delete', wide: true }),
    key(KEY_CLEAR, { label: 'LIMPIAR', kind: 'clear' }),
  ]),
]);

/** True when `ch` is a single allowed player-name character (letter, digit, space). */
function isAllowedChar(ch) {
  return typeof ch === 'string' && ch.length === 1 && ALLOWED_CHAR.test(ch);
}

/** Drop the last character of the raw name (accents stay intact). */
export function backspace(name) {
  const chars = Array.from(String(name ?? '').normalize('NFC'));
  chars.pop();
  return chars.join('');
}

/**
 * Apply a keyboard key to the raw name and return the next raw name.
 * Letters and accents are always emitted UPPERCASE. Special keys:
 * `'backspace'`, `'clear'`, `'confirm'` (leaves the raw value untouched; the UI
 * commits it through `commitName`).
 */
export function applyKey(name, keyValue) {
  const base = String(name ?? '').normalize('NFC');
  if (keyValue === KEY_BACKSPACE) return backspace(base);
  if (keyValue === KEY_CLEAR) return '';
  if (keyValue === KEY_CONFIRM) return base;
  if (typeof keyValue !== 'string') return base;
  const ch = keyValue.normalize('NFC');
  if (!isAllowedChar(ch)) return base;
  const chars = Array.from(base);
  if (chars.length >= NAME_MAX) return base;
  if (ch === ' ' && (chars.length === 0 || chars[chars.length - 1] === ' ')) return base;
  const out = LETTER_CHAR.test(ch) ? ch.toLocaleUpperCase('es') : ch;
  return base + out;
}

/** Clean the raw name for storage/display; empty or symbol-only input becomes `Invitado`. */
export function commitName(raw) {
  return cleanPlayerName(raw) || DEFAULT_NAME;
}
