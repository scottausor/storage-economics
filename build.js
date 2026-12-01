/* Inlines params/engine/ui/charts + methodology into one shareable HTML file.
   Usage:  node build.js                                                     */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

let html = read('template.html');

// strip the CommonJS export tails -- they throw in a browser
const strip = src => src.replace(/if \(typeof module !== 'undefined'\) \{[\s\S]*?\n\}/g, '');

['params.js', 'engine.js', 'ui.js', 'charts.js'].forEach(f => {
  const marker = `/*<!--INJECT:${f}-->*/`;
  if (!html.includes(marker)) throw new Error('missing marker for ' + f);
  html = html.replace(marker, () => '\n' + strip(read(f)) + '\n');
});

const meth = '<!--METHODOLOGY-->';
if (!html.includes(meth)) throw new Error('missing methodology marker');
html = html.replace(meth, () => read('methodology.html'));

/* index.html so the folder works as a webapp root -- serving it, or just
   double-clicking, lands on the app. The file is fully self-contained, so it
   can be renamed to anything when sharing. */
const out = path.join(dir, 'index.html');
fs.writeFileSync(out, html, 'utf8');
console.log('built ' + out + '  (' + (html.length / 1024).toFixed(1) + ' KB)');

// guard: nothing should remain unsubstituted
const leftover = html.match(/<!--INJECT:[^>]+-->|<!--METHODOLOGY-->/g);
if (leftover) { console.error('UNSUBSTITUTED: ' + leftover.join(', ')); process.exit(1); }
if (/module\.exports/.test(html)) { console.error('module.exports leaked into bundle'); process.exit(1); }
