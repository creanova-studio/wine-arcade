import test from 'node:test';
import assert from 'node:assert/strict';
import * as playerName from './playerName.js';
import {
  DEFAULT_NAME,
  NAME_MAX,
  KEY_SPACE,
  KEY_BACKSPACE,
  KEY_CLEAR,
  KEY_CONFIRM,
  keyboardRows,
  applyKey,
  backspace,
  commitName,
} from './playerName.js';

const findKey = (keyValue) => keyboardRows.flat().find((k) => k.key === keyValue);

test('playerName: guest default and 12-character limit', () => {
  assert.equal(DEFAULT_NAME, 'Invitado');
  assert.equal(NAME_MAX, 12);
});

test('playerName: shift/caps state and label helpers are removed', () => {
  for (const name of ['KEY_SHIFT', 'KEYBOARD_INITIAL_STATE', 'pressKey', 'keyLabel']) {
    assert.equal(name in playerName, false, name + ' must not be exported');
  }
});

test('keyboardRows: simple 3-letter-row QWERTY touch keyboard plus space/borrar/limpiar', () => {
  const rows = keyboardRows.map((row) => row.map((k) => k.key));
  assert.deepEqual(rows[0], [...'QWERTYUIOP'], 'QWERTY row of 10');
  assert.deepEqual(rows[1], [...'ASDFGHJKLÑ'], 'ASDF row of 10 with Ñ');
  assert.deepEqual(rows[2], [...'ZXCVBNM'], 'ZXCV row of 7');
  assert.equal(rows.length, 4, '3 letter rows + bottom control row');

  const flat = keyboardRows.flat();
  const keys = flat.map((k) => k.key);
  for (const ch of 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ') {
    assert.equal(keys.filter((k) => k === ch).length, 1, `letter ${ch} appears once`);
  }
  for (const ch of '0123456789') assert.equal(keys.includes(ch), false, `digit ${ch} removed`);
  for (const ch of 'ÁÉÍÓÚÜ') assert.equal(keys.includes(ch), false, `accent ${ch} removed`);
  assert.equal(keys.includes('shift'), false, 'shift key removed');
  assert.equal(keys.includes(KEY_CONFIRM), false, 'confirm lives on the action button below');

  assert.ok(keys.includes(KEY_SPACE), 'space key');
  assert.ok(keys.includes(KEY_BACKSPACE), 'delete key');
  assert.ok(keys.includes(KEY_CLEAR), 'clear key kept as a small control');

  for (const k of flat) {
    assert.equal(typeof k.key, 'string');
    assert.ok(k.label && typeof k.label === 'string');
    assert.equal('shift' in k, false);
  }
  for (const ch of 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ') {
    const entry = findKey(ch);
    assert.equal(entry.kind, 'letter');
    assert.equal(entry.label, ch, 'letters render uppercase');
  }

  const space = findKey(KEY_SPACE);
  assert.equal(space.kind, 'space');
  assert.equal(space.label, 'ESPACIO');
  assert.ok(space.wide);
  const del = findKey(KEY_BACKSPACE);
  assert.equal(del.kind, 'delete');
  assert.equal(del.label, 'BORRAR');
  assert.ok(del.wide);
  assert.equal(findKey(KEY_CLEAR).kind, 'clear');
  assert.equal(findKey(KEY_CLEAR).label, 'LIMPIAR');

  const bottom = rows[rows.length - 1];
  for (const k of [KEY_SPACE, KEY_BACKSPACE, KEY_CLEAR]) {
    assert.ok(bottom.includes(k), `bottom row contains ${JSON.stringify(k)}`);
  }
});

test('applyKey: types uppercase letters, allowed digits/accents and a single space', () => {
  assert.equal(applyKey('', 'A'), 'A');
  assert.equal(applyKey('A', 'N'), 'AN');
  assert.equal(applyKey('AN', 'A'), 'ANA');
  assert.equal(applyKey('', 'a'), 'A');
  assert.equal(applyKey('Ana', 'ñ'), 'AnaÑ');
  assert.equal(applyKey('Ana', 'Ñ'), 'AnaÑ');
  assert.equal(applyKey('', 'É'), 'É');
  assert.equal(applyKey('', 'Á'), 'Á');
  assert.equal(applyKey('A', '7'), 'A7');
  assert.equal(applyKey('Ana', ' '), 'Ana ');
  assert.equal(applyKey('Ana ', 'M'), 'Ana M');
  assert.equal(applyKey(null, 'A'), 'A');
  // no leading space and no doubled spaces
  assert.equal(applyKey('', ' '), '');
  assert.equal(applyKey('ANA ', ' '), 'ANA ');
  // symbols and multi-character input are rejected
  for (const bad of ['!', '@', '#', '$', '%', '.', '-', "'", '/', '\\', '😀', 'AB', '']) {
    assert.equal(applyKey('ANA', bad), 'ANA', `reject ${JSON.stringify(bad)}`);
  }
});

test('applyKey: enforces the 12-character limit (letters, digits and accents)', () => {
  let name = '';
  for (const ch of 'abcdefghijklmn') name = applyKey(name, ch.toUpperCase());
  assert.equal(name, 'ABCDEFGHIJKL');
  assert.equal(name.length, NAME_MAX);
  assert.equal(applyKey(name, 'M'), name);

  // Accented characters count as one character each.
  let acc = '';
  for (let i = 0; i < 12; i++) acc = applyKey(acc, 'Á');
  assert.equal(acc, 'Á'.repeat(12));
  assert.equal(Array.from(acc).length, 12);
  assert.equal(applyKey(acc, 'B'), acc);
});

test('applyKey special keys and backspace keep accents intact', () => {
  assert.equal(applyKey('ANA', 'backspace'), 'AN');
  assert.equal(applyKey('ANAÉ', 'backspace'), 'ANA');
  assert.equal(applyKey('ANA', 'clear'), '');
  assert.equal(applyKey('ANA', 'confirm'), 'ANA');
  assert.equal(backspace(''), '');
  assert.equal(backspace(null), '');
  assert.equal(backspace('Ana'), 'An');
  assert.equal(backspace('ANAÉ'), 'ANA');
});

test('applyKey: deterministic and never mutates the raw input', () => {
  const raw = 'ANA';
  assert.equal(applyKey(raw, 'M'), 'ANAM');
  assert.equal(applyKey(raw, 'M'), 'ANAM');
  assert.equal(raw, 'ANA');
});

test('commitName: cleans input and defaults empty/blank/symbol-only to Invitado', () => {
  assert.equal(commitName(''), 'Invitado');
  assert.equal(commitName('   '), 'Invitado');
  assert.equal(commitName(null), 'Invitado');
  assert.equal(commitName('!!!'), 'Invitado');
  assert.equal(commitName('ana'), 'Ana');
  assert.equal(commitName('ANA'), 'ANA');
  assert.equal(commitName('  ana   maría  '), 'Ana maría');
  assert.equal(commitName('ABCDEFGHIJKLMN'), 'ABCDEFGHIJKL');
  assert.equal(commitName('Ana!@#'), 'Ana');
});
