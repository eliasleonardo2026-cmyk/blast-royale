// Checagem rápida de integridade UTF-8 + versão dos arquivos-chave.
'use strict';
const fs = require('fs');
const V = 180;
const checks = [
  ['index.html', ['PT \u{1F1E7}\u{1F1F7}', 'EN \u{1F1FA}\u{1F1F8}', '?v=' + V, 'js/core.js?v=' + V]],
  ['sw.js', ['APP_VERSION = ' + V, './js/core.js']],
  ['js/core.js', ['\u{1F3C6}']],
  ['js/state.js', ['GAMESTATE_KEY']],
  ['js/arena.js', ['function initArena']],
  ['js/hud.js', ['function updateHUD']],
  ['js/lobby.js', ['function renderShop']],
  ['js/loop.js', ['updateEliminationSpectate']],
  ['script2.js', ['botsOnly']]
];
let ok = true;
for (const [file, needles] of checks) {
  const s = fs.readFileSync(file, 'utf8');
  const mojibake = /\u00F0\u0178|\u00E2\u20AC/.test(s);
  for (const n of needles) {
    if (!s.includes(n)) { ok = false; console.log('FALTA', file, JSON.stringify(n)); }
  }
  if (mojibake) { ok = false; console.log('MOJIBAKE', file); }
  console.log(file.padEnd(14), 'ok', Math.round(s.length / 1024) + 'KB');
}
console.log(ok ? 'ENCODING OK' : 'ENCODING PROBLEM');
