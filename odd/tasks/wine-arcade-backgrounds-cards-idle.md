# Wine Arcade — sin protector durante el juego, fondos consistentes y cartas nítidas

Feature: suspender el reset por inactividad/attract mientras se juega; unificar y detallar los fondos (inicio + cinco juegos) con los mismos modelos/estilo (barriles consistentes, guirnaldas más detalladas); sacar el árbol/postes con uvas del fondo de Grape Ninja; bajar el brillo y mejorar la nitidez de las cartas de Sommelier Challenge. Branch: `main`; runner: `npm test` + `npm run build`; evidencia: `scripts/snap.mjs`.

## Specs

S1 — "cuando se esta jugando un juego que no se aparezca el protector de pantalla."
S2 — "Mejora los detalles de los fondos, tanto del fondo de inicio como el fondo del de los juegos. que los elementos sean consistentes y tengan el mismo diseño, ya que veo barriles de distintos tipos etc. y en las guirnaldas que tengan mas detalles"
S3 — "el de cortar fruta saca el arbol con uvas del fondo."
S4 — "El jugo de la memoria las imagenes en las cartas tienen mucho brillo que sean mas nitidas"
S5 — Preservar reglas, puntajes, hooks DOM, contratos exportados, rendimiento por tiers y tests existentes.

## Tasks

T1 — Idle/attract: no resetear a attract durante `playing`/`countdown`/`tutorial` (mantener el reloj fresco para que al volver a menú/resultados tenga ventana completa). Ruta: writer sobre `src/core/GameManager.js`. Commit: `fix(core): keep attract screen off during active play`.
T2 — Texturas de fondos y cartas (`src/objects/textures.js`): barriles pintados de `menuFeriaTexture`/`feriaTexture`/`vineyardTexture` con el mismo diseño que el barril 3D (duelas verticales, 3 arcos oscuros, mismo roble); guirnaldas de mural con más detalle (cables, portalámparas, brillos); `cardBackTexture`/`cardFaceTexture` a 512² más nítidas y con menos brillo. Commit: `feat(textures): unify backdrop barrels, detail garlands and sharpen cards`.
T3 — Menú (`MenuScene.js`, `ui.css`): guirnaldas 3D con más detalle (portalámparas, cable, variación de bombillas) y props consistentes con el resto. Commit: `feat(menu): detail garlands and unify backdrop props`.
T4 — Grape Ninja (`src/games/grape-ninja/index.js`): quitar los postes/árboles con uvas del fondo; guirnaldas con sockets y más detalle; mantener colinas, bokeh, polvo y jugabilidad. Commit: `feat(grape-ninja): remove background grape trees and detail garlands`.
T5 — La Cosecha / Wine Target / Wine Quiz: guirnaldas más detalladas y fondos alineados al estilo común. Commit: `feat(games): detail garlands across harvest, target and quiz`.
T6 — Sommelier (`src/games/sommelier-challenge/index.js`): reducir brillo/glow de las cartas y hacerlas más nítidas; guirnalda con más detalle. Commit: `feat(sommelier): sharpen card faces and tame card glare`.

## Log

L1 (verbatim, 2026-12-19): "cuando se esta jugando un juego que no se aparezca el protector de pantalla. Mejora los detalles de los fondos, tanto del fondo de inicio como el fondo del de los juegos. que los elementos sean consistentes y tengan el mismo diseño, ya que veo barriles de distintos tipos etc. y en las guirnaldas que tengan mas detalles, el de cortar fruta saca el arbol con uvas del fondo. El jugo de la memoria las imagenes en las cartas tienen mucho brillo que sean mas nitidas"

L2 (verified T1–T6, 2026-12-19): `GameManager._checkIdle` now pings and returns during `playing`/`countdown`/`tutorial` (no attract during play; results keeps its full idle window). `textures.js`: shared `paintMuralBarrel` (oak cask, staves, 3 iron hoops, same palette as 3D barrel) replaces mural barrels in feria/vineyard; `paintGarland` (sagging cable, sockets, varied warm cores, glints) applied to murals; `cardFace`/`cardBack` at 512² with crisp strokes and glare removed. Menu/Grape Ninja/La Cosecha/Wine Target/Wine Quiz garlands gained dark socket caps, warm per-instance tints, wires and additive glints; Grape Ninja's four vine posts with attached grape clusters (and their post lanterns) removed from the backdrop; Sommelier cards switched to matte non-reflective materials with anisotropy, lamp/bloom glare lowered. `npm test` 200/200; `npm run build` 63 modules; `snap --only all` 3m, 15 captures, five games `state: playing` with `errorCount: 0`; inspected `menu-hero`, `attract`, `game-grape-ninja`, `game-grape-harvest`, `game-sommelier-challenge`, `game-wine-quiz` (no background grape trees in Grape Ninja, consistent oak barrels, detailed garlands, matte crisp cards).

L3 (verified follow-up, 2026-12-19): La Cosecha background grape plants (`createVinePost` postL/postR behind the barrels) removed; MenuScene's two `createBarrel({ withTop: true })` props switched to the default open `createBarrel()` so every barrel in menu and games is the same shared open oak barrel. `npm test` 200/200; `npm run build` 63 modules; `snap --only grape-harvest,menu` inspected: barrel flanking the basket with no trees/grapes, menu barrels all open/videntical. Commits: `feat(grape-harvest): remove background grape plants around barrels`, `feat(menu): use the shared open barrel everywhere`.
