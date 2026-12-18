/* =========================================================================
   BLAST ROYALE — DIVISOR DO SCRIPT.JS EM MÓDULOS
   -------------------------------------------------------------------------
   Divide o monólito em 6 arquivos por fronteiras de SEÇÃO (marcadores
   "N. NOME" no topo do arquivo), preservando bytes e ordem de avaliação —
   scripts clássicos compartilham o escopo global, então a ordem de carga
   em index.html mantém exatamente o comportamento atual.

   Saída: js/core.js, js/state.js, js/arena.js, js/hud.js, js/lobby.js,
          js/loop.js   (nesta ordem em index.html)
   Rodar: node tools/split-script.js
   ========================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'script.js');
const OUT_DIR = path.join(ROOT, 'js');

// Cada módulo começa no comentário de seção imediatamente acima do título.
// (O bloco de comentário tem 3 linhas: "/* ====", "   5.0 TÍTULO", "   ==== */".)
const BOUNDARIES = [
  { file: 'core.js',  title: '   1. LOCALIZATION' },
  { file: 'state.js', title: '   5.0 GAME STATE' },
  { file: 'arena.js', title: '   6. DOM REFERENCES' },
  { file: 'hud.js',   title: '   13. HUD' },
  { file: 'lobby.js', title: '   15. LOBBY UI' },
  { file: 'loop.js',  title: '   16. MAIN UPDATE LOOP' }
];

const raw = fs.readFileSync(SRC, 'utf8');
const lines = raw.split('\n');

// Localiza o índice (0-based) do início do bloco de comentário de cada título.
const cutIndexes = BOUNDARIES.map(b => {
  const matches = [];
  lines.forEach((line, i) => {
    if (line.startsWith(b.title)) matches.push(i);
  });
  if (matches.length !== 1) {
    throw new Error(`Marcador "${b.title}" encontrado ${matches.length}x (esperado 1)`);
  }
  return matches[0] - 1; // linha do "/* ====..."
});

// O primeiro módulo começa no byte 0 (preâmbulo + LOCALIZATION juntos).
cutIndexes[0] = 0;
for (let i = 1; i < cutIndexes.length; i++) {
  if (cutIndexes[i] <= cutIndexes[i - 1]) throw new Error('Marcadores fora de ordem: ' + BOUNDARIES[i].file);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
let written = 0;
for (let i = 0; i < BOUNDARIES.length; i++) {
  const start = cutIndexes[i];
  const end = i + 1 < cutIndexes.length ? cutIndexes[i + 1] : lines.length;
  // O '\n' que separava as seções no monólito pertence ao fim do chunk atual
  // (assim a concatenação dos módulos reconstrói o arquivo byte a byte).
  const chunk = lines.slice(start, end).join('\n') + (i + 1 < cutIndexes.length ? '\n' : '');
  const outPath = path.join(OUT_DIR, BOUNDARIES[i].file);
  fs.writeFileSync(outPath, chunk);
  written++;
  console.log(BOUNDARIES[i].file.padEnd(10), (end - start) + ' linhas', Math.round(chunk.length / 1024) + 'KB');
}
console.log('\nOK —', written, 'módulos em js/. Agora atualize index.html e sw.js.');
