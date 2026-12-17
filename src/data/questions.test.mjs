import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const QUESTIONS_URL = new URL('./questions.json', import.meta.url);

const CATEGORIES = [
  'Cultura del vino',
  'Varietales',
  'Tipos de uva',
  'Bodegas',
  'Regiones vitivinícolas argentinas',
  'Elaboración del vino',
  'Gastronomía',
  'Maridajes',
  'Aromas',
  'Historia vitivinícola',
  'Curiosidades',
];

const VISUAL_KINDS = [
  'grapes-malbec',
  'grapes-torrontes',
  'grapes-tintas',
  'grapes-blancas',
  'bottle-tinto',
  'bottle-blanco',
  'glass-tinto',
  'glass-blanco',
  'barrel',
  'cork',
  'label',
  'aroma',
  'queso',
  'chocolate',
  'fiambre',
  'tabla',
  'corkscrew',
];

const REGION_KEYWORDS = [
  'mendoza',
  'salta',
  'cafayate',
  'san juan',
  'la rioja',
  'patagonia',
  'uco',
  'torrontes',
  'malbec',
];

const PLACEHOLDER_RE = /\b(todo|tbd|fixme|lorem ipsum|placeholder|xxx|pendiente)\b/i;

function normalize(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const bank = JSON.parse(readFileSync(QUESTIONS_URL, 'utf8'));

test('el banco es un array JSON con al menos 105 preguntas', () => {
  assert.ok(Array.isArray(bank), 'questions.json debe contener un array');
  assert.ok(bank.length >= 105, `se esperaban al menos 105 preguntas, hay ${bank.length}`);
});

test('los ids son enteros únicos y secuenciales desde 1', () => {
  const ids = bank.map((q) => q.id);
  ids.forEach((id, i) => {
    assert.ok(Number.isInteger(id), `id no entero en la posición ${i}: ${JSON.stringify(id)}`);
    assert.equal(id, i + 1, `id fuera de secuencia en la posición ${i}: ${id}`);
  });
  assert.equal(new Set(ids).size, ids.length, 'hay ids duplicados');
});

test('cada pregunta usa exactamente las claves esperadas', () => {
  const allowed = new Set([
    'id',
    'category',
    'difficulty',
    'question',
    'options',
    'answer',
    'explanation',
    'visual',
  ]);
  for (const q of bank) {
    for (const key of Object.keys(q)) {
      assert.ok(allowed.has(key), `pregunta ${q.id}: clave inesperada "${key}"`);
    }
    assert.ok(q.visual === undefined || typeof q.visual === 'string', `pregunta ${q.id}: visual inválido`);
  }
});

test('las categorías son las 11 permitidas y cada una tiene al menos 8 preguntas', () => {
  const counts = new Map(CATEGORIES.map((c) => [c, 0]));
  for (const q of bank) {
    assert.ok(
      CATEGORIES.includes(q.category),
      `pregunta ${q.id}: categoría desconocida "${q.category}"`,
    );
    counts.set(q.category, counts.get(q.category) + 1);
  }
  for (const [category, count] of counts) {
    assert.ok(count >= 8, `categoría "${category}" tiene ${count} preguntas (mínimo 8)`);
  }
});

test('los tres niveles de dificultad tienen al menos 30 preguntas cada uno', () => {
  const counts = new Map([
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  for (const q of bank) {
    assert.ok(
      q.difficulty === 1 || q.difficulty === 2 || q.difficulty === 3,
      `pregunta ${q.id}: dificultad inválida ${JSON.stringify(q.difficulty)}`,
    );
    counts.set(q.difficulty, counts.get(q.difficulty) + 1);
  }
  for (const [difficulty, count] of counts) {
    assert.ok(count >= 30, `dificultad ${difficulty} tiene ${count} preguntas (mínimo 30)`);
  }
});

test('cada pregunta tiene 4 opciones distintas y no vacías', () => {
  for (const q of bank) {
    assert.ok(Array.isArray(q.options), `pregunta ${q.id}: options debe ser un array`);
    assert.equal(q.options.length, 4, `pregunta ${q.id}: debe tener 4 opciones`);
    for (const option of q.options) {
      assert.equal(typeof option, 'string', `pregunta ${q.id}: opción no textual`);
      assert.ok(option.trim().length > 0, `pregunta ${q.id}: opción vacía`);
    }
    const normalized = q.options.map((o) => normalize(o));
    assert.equal(
      new Set(normalized).size,
      4,
      `pregunta ${q.id}: opciones repetidas ${JSON.stringify(q.options)}`,
    );
  }
});

test('answer es un índice 0..3 y su distribución no supera el 32% por índice', () => {
  const counts = [0, 0, 0, 0];
  for (const q of bank) {
    assert.ok(Number.isInteger(q.answer), `pregunta ${q.id}: answer no es entero`);
    assert.ok(q.answer >= 0 && q.answer <= 3, `pregunta ${q.id}: answer fuera de rango (${q.answer})`);
    counts[q.answer] += 1;
  }
  const limit = bank.length * 0.32;
  counts.forEach((count, index) => {
    assert.ok(
      count <= limit,
      `índice de respuesta ${index} aparece ${count} veces (máximo ${Math.floor(limit)})`,
    );
  });
});

test('la explicación es una oración útil y el enunciado no es vacío', () => {
  for (const q of bank) {
    assert.equal(typeof q.question, 'string', `pregunta ${q.id}: enunciado no textual`);
    assert.ok(q.question.trim().length >= 10, `pregunta ${q.id}: enunciado demasiado corto`);
    assert.equal(typeof q.explanation, 'string', `pregunta ${q.id}: explicación no textual`);
    assert.ok(
      q.explanation.trim().length > 20,
      `pregunta ${q.id}: explicación demasiado corta (${q.explanation.length} caracteres)`,
    );
  }
});

test('los enunciados normalizados son únicos', () => {
  const seen = new Map();
  for (const q of bank) {
    const key = normalize(q.question);
    if (seen.has(key)) {
      assert.fail(`pregunta ${q.id} repite el enunciado de la pregunta ${seen.get(key)}: "${q.question}"`);
    }
    seen.set(key, q.id);
  }
});

test('al menos 35 preguntas tienen un visual válido', () => {
  const withVisual = bank.filter((q) => q.visual !== undefined);
  for (const q of withVisual) {
    assert.ok(
      VISUAL_KINDS.includes(q.visual),
      `pregunta ${q.id}: visual desconocido "${q.visual}"`,
    );
  }
  assert.ok(
    withVisual.length >= 35,
    `solo ${withVisual.length} preguntas tienen visual (mínimo 35)`,
  );
});

test('al menos 16 preguntas mencionan regiones o varietales argentinos', () => {
  const hits = bank.filter((q) => {
    const text = normalize(`${q.question} ${q.options.join(' ')} ${q.explanation}`);
    return REGION_KEYWORDS.some((keyword) => text.includes(keyword));
  });
  assert.ok(
    hits.length >= 16,
    `solo ${hits.length} preguntas mencionan regiones o varietales argentinos (mínimo 16)`,
  );
});

test('hay al menos 2 preguntas de marca (Rodríguez / Feria)', () => {
  const brand = bank.filter((q) => {
    const text = normalize(`${q.question} ${q.options.join(' ')} ${q.explanation}`);
    return text.includes('rodriguez') || text.includes('feria');
  });
  assert.ok(brand.length >= 2, `solo ${brand.length} preguntas de marca (mínimo 2)`);
});

test('no hay textos placeholder ni TODO/TBD', () => {
  const blob = JSON.stringify(bank);
  const match = blob.match(PLACEHOLDER_RE);
  assert.equal(match, null, `se encontró texto placeholder: ${match ? match[0] : ''}`);
});
