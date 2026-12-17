# T10a — Question bank for "El Gran Enólogo — Trivia Vino a Rodríguez"

Leé primero: `odd/tasks/wine-arcade.md` (Specs S7 + T10), `odd/brand/vino-a-rodriguez-research.md`.

## Files (in `src/data/`)
- `questions.json` — the bank (JSON array).
- `questions.test.mjs` — node:test validation reading `questions.json` with `node:fs` + `node:path` (`new URL('./questions.json', import.meta.url)`).

Spanish rioplatense/neutral, voseo in prompts when natural. Banco de preguntas sobre la cultura del vino argentina y general, con identidad Vino a Rodríguez. Al menos **110 preguntas** (mínimo aceptable 105).

## Object shape (exact keys)
`{ "id": 1, "category": "Varietales", "difficulty": 1, "question": "…", "options": ["…","…","…","…"], "answer": 2, "explanation": "…", "visual": "grapes-malbec" }`
- `id`: unique integers 1..N.
- `category`: exactly one of these 11 strings: `"Cultura del vino"`, `"Varietales"`, `"Tipos de uva"`, `"Bodegas"`, `"Regiones vitivinícolas argentinas"`, `"Elaboración del vino"`, `"Gastronomía"`, `"Maridajes"`, `"Aromas"`, `"Historia vitivinícola"`, `"Curiosidades"`. At least 8 questions per category (11 × 10 = 110 works).
- `difficulty`: 1 (fácil), 2 (medio), 3 (difícil). At least 30 of each.
- `options`: exactly 4 distinct, plausible strings. `answer`: integer 0..3 index of the correct option; distribute across all 4 indices (no index > 32% of questions).
- `explanation`: 1–2 sentences explaining the answer.
- `visual` (optional, about 40–50 questions): one model kind from: `grapes-malbec`, `grapes-torrontes`, `grapes-tintas`, `grapes-blancas`, `bottle-tinto`, `bottle-blanco`, `glass-tinto`, `glass-blanco`, `barrel`, `cork`, `label`, `aroma`, `queso`, `chocolate`, `fiambre`, `tabla`, `corkscrew`. Use it when the question is about that object (the trivia shows the 3D object to the player).

## Content rules (from the user's prompt, mandatory)
- Preguntas **verificables**: only facts you are confident about; no invented data about real bodegas or real people. Avoid claiming specific awards/dates/ownership about real wineries. If mentioning a real bodega, keep to widely known public facts (e.g., "¿En qué provincia argentina se encuentra la bodega Colomé?" → Salta; "¿Qué bodega mendocina es reconocida por sus vinos de altura en el Valle de Uco?" keep generic if unsure — prefer omitting uncertain facts).
- Topics: varietales (Malbec, Bonarda, Cabernet Sauvignon, Merlot, Syrah, Torrontés, Chardonnay, Sauvignon Blanc, Pedro Giménez, Criolla, etc.), tipos de uva (tintas vs blancas, uva de mesa vs vinífera, partes de la uva), regiones argentinas (Mendoza, Valle de Uco, Luján de Cuyo, Maipú, San Rafael, Salta/Cafayate, San Juan, La Rioja, Patagonia/Río Negro, Neuquén; también países vecinos si es claro), elaboración (fermentación alcohólica, maloláctica, maceración, prensado, clarificación, sulfitado, vendimia, mosto, vino joven), crianza (barrica, roble francés/americano, crianza vs reserva vs gran reserva — sin inventar legislación dudosa; usar conceptos generales), barricas (225 L bordelesa, tostado, porosidad, micro-oxigenación), maridajes (Malbec con carnes rojas, Torrontés con comidas especiadas, espumosos con frituras, etc.), aromas (primarios/frutales, secundarios/fermentativos, terciarios/de crianza; notas típicas por varietal), gastronomía (picadas, quesos, chocolates, fiambres, tablas), historia (origen del vino, vitivinicultura en Argentina, inmigración, INV, Fiesta Nacional de la Vendimia, evolución del Malbec), cultura y curiosidades (vino por copa, decantación, temperatura de servicio, copas, corchos, Etc.).
- Include 2–4 brand questions (verifiable from public presence): localidad de la vinoteca (General Rodríguez), sus dos vinotecas de origen (Tomo & Obligo y Vino y Psicodrama), nombre de su feria anual (La Feria de la Cultura del Vino), eslogan ("Sabemos de vino porque lo vivimos"), actividades ("12 Vinos, 12 Signos", "Vino al Mercado", "Vino la Morfi", "Vino a Cuento", "Vino & Tarot", Mini Feria de Invierno). Options must be clearly phrased.
- No duplicates/near-duplicates; varied wording; no politics or unsafe content; no `TODO`/`TBD`.

## Validation test (`src/data/questions.test.mjs`)
Assert: valid JSON array length ≥ 105; ids unique sequential; categories all within the 11 and each ≥ 8; each difficulty ≥ 30; options exactly 4 distinct non-empty strings; answer integer 0..3 with distribution no index over 32%; explanation length > 20; normalized question text unique; at least 35 questions have a valid `visual` kind; at least 16 questions mentioning Mendoza/Salta/Cafayate/San Juan/La Rioja/Patagonia/Uco/Torrontés/Malbec; at least 2 brand questions (keywords Rodríguez / Feria); no placeholder strings. Run `node --test src/data/questions.test.mjs`. Do not run npm install/build; edit only the two files above.
