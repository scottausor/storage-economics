/* ============================================================================
   CHARTS + REMAINING PANELS  (hand-rolled SVG, no dependencies)
   ========================================================================= */

/* ---------- margin bridge waterfall -------------------------------------- */
function waterfall(t) {
  const grp = {};
  t.lines.forEach(l => { grp[l.grp] = (grp[l.grp] || 0) + l.v; });

  const steps = [{ label: 'Ex-stock revenue', v: t.revenue, type: 'start' }];
  Object.keys(GROUP_META).forEach(k => {
    if (grp[k] && Math.abs(grp[k]) > 0.0005)
      steps.push({ label: GROUP_META[k].label, v: -grp[k], type: 'step', color: GROUP_META[k].color });
  });
  steps.push({ label: 'Net margin', v: t.margin, type: 'end' });

  const W = 1000, H = 300, PADL = 56, PADB = 62, PADT = 16;
  const n = steps.length;
  const bw = (W - PADL - 20) / n * 0.62;
  const gap = (W - PADL - 20) / n;

  let run = 0;
  const geo = steps.map((s, i) => {
    let y0, y1;
    if (s.type === 'start') { y0 = 0; y1 = s.v; run = s.v; }
    else if (s.type === 'end') { y0 = 0; y1 = s.v; }
    else { y0 = run; y1 = run + s.v; run = y1; }
    return { ...s, y0, y1, x: PADL + gap * i + (gap - bw) / 2 };
  });

  const all = geo.flatMap(g => [g.y0, g.y1]).concat([0]);
  const min = Math.min(...all), max = Math.max(...all);
  const pad = (max - min) * 0.12 || 1;
  const lo = min - pad, hi = max + pad;
  const sy = v => PADT + (hi - v) / (hi - lo) * (H - PADT - PADB);

  const zeroY = sy(0);
  const ticks = 5;
  const grid = Array.from({ length: ticks + 1 }, (_, i) => {
    const v = lo + (hi - lo) * (i / ticks);
    return `<line x1="${PADL}" x2="${W - 8}" y1="${sy(v)}" y2="${sy(v)}" class="gl"/>
      <text x="${PADL - 8}" y="${sy(v) + 4}" class="ax n">${v.toFixed(0)}</text>`;
  }).join('');

  const bars = geo.map((g, i) => {
    const yTop = sy(Math.max(g.y0, g.y1));
    const h = Math.max(Math.abs(sy(g.y0) - sy(g.y1)), 1.5);
    const fill = g.type === 'start' ? '#5b8dd6'
      : g.type === 'end' ? (g.v >= 0 ? '#3ddc84' : '#ff5c5c')
      : g.color;
    const conn = i < geo.length - 1
      ? `<line x1="${g.x}" x2="${geo[i + 1].x + bw}" y1="${sy(g.y1)}" y2="${sy(g.y1)}" class="cn"/>` : '';
    const lblY = g.v >= 0 ? yTop - 6 : yTop + h + 13;
    return `${conn}
      <rect x="${g.x}" y="${yTop}" width="${bw}" height="${h}" fill="${fill}"
        rx="1.5"><title>${g.label}: ${g.v.toFixed(2)} $/t</title></rect>
      <text x="${g.x + bw / 2}" y="${lblY}" class="bv ${g.v < 0 ? 'neg' : ''}">${
        g.type === 'step' ? g.v.toFixed(1) : g.v.toFixed(1)}</text>
      <text x="${g.x + bw / 2}" y="${H - PADB + 18}" class="bl">${wrapLabel(g.label)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="chart" preserveAspectRatio="xMidYMid meet">
    ${grid}
    <line x1="${PADL}" x2="${W - 8}" y1="${zeroY}" y2="${zeroY}" class="zl"/>
    ${bars}</svg>`;
}
function wrapLabel(s) {
  return s.length > 16 ? s.slice(0, 15) + '…' : s;
}

/* ---------- tornado -------------------------------------------------------- */
function tornadoChart(rows) {
  const W = 460, rh = 26, H = rows.length * rh + 26;
  const maxAbs = Math.max(...rows.flatMap(r => [Math.abs(r.lo), Math.abs(r.hi)])) || 1;
  const cx = 210, half = 130;
  const sx = v => cx + (v / maxAbs) * half;

  const bars = rows.map((r, i) => {
    const y = 8 + i * rh;
    const x0 = sx(Math.min(r.lo, 0)), x1 = sx(Math.max(r.hi, 0));
    return `<text x="${cx - half - 8}" y="${y + 13}" class="tl">${r.label}</text>
      <rect x="${sx(r.lo)}" y="${y + 4}" width="${Math.max(sx(0) - sx(r.lo), 0)}" height="13"
        fill="#ff5c5c" opacity=".78"><title>${r.label} -${r.delta}${r.unit}: ${r.lo.toFixed(2)}</title></rect>
      <rect x="${sx(0)}" y="${y + 4}" width="${Math.max(sx(r.hi) - sx(0), 0)}" height="13"
        fill="#3ddc84" opacity=".78"><title>${r.label} +${r.delta}${r.unit}: ${r.hi.toFixed(2)}</title></rect>
      <text x="${cx + half + 8}" y="${y + 15}" class="tv">&plusmn;${r.delta}${r.unit}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="chart tor" preserveAspectRatio="xMidYMid meet">
    <line x1="${cx}" x2="${cx}" y1="4" y2="${H - 12}" class="zl"/>
    ${bars}</svg>`;
}

/* ---------- two-way sensitivity ------------------------------------------- */
const AXES = [
  { k: 'exStockLocal', label: 'Ex-stock price', span: 0.06, d: 0 },
  { k: 'fob', label: 'FOB', span: 0.08, d: 1 },
  { k: 'freight', label: 'Freight', span: 0.25, d: 1 },
  { k: 'fx', label: 'FX', span: 0.05, d: 1 },
  { k: 'dwellDays', label: 'Dwell days', span: 0.7, d: 0 },
  { k: 'financeRatePct', label: 'Finance rate %', span: 0.5, d: 1 },
  { k: 'stevedoring', label: 'Stevedoring', span: 0.5, d: 2 },
  { k: 'plotRentLocalPerM2Month', label: 'Plot rent', span: 0.6, d: 0 },
];
function axisOpts(sel) {
  return AXES.map(a => `<option value="${a.k}" ${a.k === sel ? 'selected' : ''}>${a.label}</option>`).join('');
}
function axisVals(a) {
  const base = STATE.p[a.k];
  const steps = [-1, -0.5, 0, 0.5, 1];
  return steps.map(s => Math.max(base * (1 + s * a.span), 0));
}

function sensGrid(xk, yk) {
  xk = xk || document.getElementById('sxKey')?.value || 'exStockLocal';
  yk = yk || document.getElementById('syKey')?.value || 'dwellDays';
  const ax = AXES.find(a => a.k === xk), ay = AXES.find(a => a.k === yk);
  const xv = axisVals(ax), yv = axisVals(ay);
  const m = sensitivity2D(STATE.p, xk, xv, yk, yv, 'margin');
  const flat = m.flat();
  const lo = Math.min(...flat), hi = Math.max(...flat);

  const cell = v => {
    const norm = hi === lo ? 0.5 : (v - lo) / (hi - lo);
    const c = v >= 0
      ? `rgba(61,220,132,${0.12 + norm * 0.5})`
      : `rgba(255,92,92,${0.12 + (1 - norm) * 0.5})`;
    return `<td class="hm" style="background:${c}">${v.toFixed(1)}</td>`;
  };

  return `<table class="tb hmt">
    <thead><tr><th class="cnr">${ay.label} \\ ${ax.label}</th>
      ${xv.map(v => `<th class="n">${v.toFixed(ax.d)}</th>`).join('')}</tr></thead>
    <tbody>${yv.map((yval, i) =>
      `<tr><th class="rh">${yval.toFixed(ay.d)}</th>${m[i].map(cell).join('')}</tr>`).join('')}
    </tbody></table>
    <p class="foot">Margin $/t. Centre cell is your current case.</p>`;
}

/* ---------- storage build-up ---------------------------------------------- */
function storageBuildup(t) {
  const p = STATE.p;
  const rows = [
    ['Bulk density', f2(p.bulkDensity), 't/m&sup3;', 'RB bituminous, uncompacted.'],
    ['Stack height', f2(p.stackHeightM), 'm', 'Limited by equipment reach and self-heating risk.'],
    ['Pile shape factor', f2(p.pileShapeFactor), '', 'A pile is not a cuboid; repose angle wastes the corners.'],
    ['Yard utilisation', f2(p.yardUtilisation), '', 'Aisles, roads, drains, parcel separation.'],
    ['<b>= Tonnes per m&sup2;</b>', '<b>' + f2(t.tPerM2) + '</b>', 't/m&sup2;', 'Product of the four above.'],
    ['Plot rent', f0(p.plotRentLocalPerM2Month), ccy() + '/m&sup2;/mo', ''],
    ['<b>= Rent per tonne-month</b>', '<b>' + f2(t.rentLocalPerTPerMonth) + '</b>', ccy() + '/t/mo', 'Plot rent divided by tonnes per m&sup2;.'],
    ['Dwell', f2(t.dwellMonths), 'months', ''],
    ['FX', f2(p.fx), ccy() + '/USD', ''],
    ['<b>= Ground rent</b>', '<b>' + f2(t.groundRent) + '</b>', '$/t', 'Applied to discharged tonnes.'],
  ];
  return `<div class="row">
    <table class="tb"><tbody>${rows.map(r =>
      `<tr><td>${r[0]}${r[3] ? `<span class="q" data-tip="${r[3]}">?</span>` : ''}</td>
       <td class="n">${r[1]}</td><td class="dimt">${r[2]}</td></tr>`).join('')}</tbody></table>
    <div>
      <table class="tb"><thead><tr><th>Other storage-period cost</th><th class="n">$/t</th></tr></thead><tbody>
        <tr><td>Stockpile opex (dozing, dust, security)</td><td class="n">${f2(t.stockpileOpex)}</td></tr>
        <tr><td>Rehandling &mdash; ${t.turns} turn(s)</td><td class="n">${f2(t.rehandling)}</td></tr>
        <tr><td>Stock insurance</td><td class="n">${f2(t.stockIns)}</td></tr>
        <tr><td>Carry attributable to dwell alone</td><td class="n">${
          f2(t.capitalBase * (p.financeRatePct / 100) * (p.dwellDays / 365))}</td></tr>
        <tr><td>Stockpile quantity loss (${f2(t.stockLossPct)}%)</td>
          <td class="n">${f2(t.revenuePerSoldT * (t.stockLossPct / 100))}</td></tr>
        <tr><td>CV decay over dwell</td><td class="n">${f2(t.cvValue)}</td></tr>
        <tr class="tot big"><td>All-in cost of holding for ${p.dwellDays} days</td><td class="n">${
          f2(t.groundRent + t.stockpileOpex + t.rehandling + t.stockIns +
             t.capitalBase * (p.financeRatePct / 100) * (p.dwellDays / 365) +
             t.revenuePerSoldT * (t.stockLossPct / 100) + t.cvValue)}</td></tr>
      </tbody></table>
      <p class="foot">Ground rent is usually the <em>smallest</em> component. Carry
      and losses dominate, which is why storage economics track interest rates
      and pile management far more than land price.</p>
    </div></div>`;
}

/* ---------- cash cycle ----------------------------------------------------- */
function cashCycle(t) {
  const p = STATE.p;
  const segs = [
    { l: 'Voyage', d: p.voyageDays, c: '#5b8dd6' },
    { l: 'Clearance', d: p.clearanceDays, c: '#c77dff' },
    { l: 'Dwell in stock', d: p.dwellDays, c: '#3ddc84' },
    { l: 'Buyer credit', d: p.receivableDays, c: '#ffd166' },
  ].filter(s => s.d > 0);
  const gross = segs.reduce((s, x) => s + x.d, 0);
  const W = 1000, H = 74;
  let x = 0;
  const bars = segs.map(s => {
    const w = (s.d / gross) * (W - 4);
    const r = `<rect x="${x + 2}" y="14" width="${Math.max(w - 2, 1)}" height="26" fill="${s.c}" rx="2">
        <title>${s.l}: ${s.d} days</title></rect>
      <text x="${x + 2 + w / 2}" y="31" class="seg">${s.d}</text>
      <text x="${x + 2 + w / 2}" y="56" class="bl">${w > 80 ? s.l : ''}</text>`;
    x += w; return r;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="chart" preserveAspectRatio="none">${bars}</svg>
    <table class="tb"><tbody>
      <tr><td>Gross days from payment to collection</td><td class="n">${gross}</td></tr>
      <tr><td>Less supplier credit received</td><td class="n">-${p.supplierCreditDays}</td></tr>
      <tr class="tot"><td>Net cash cycle</td><td class="n">${t.cargoCashDays} days</td></tr>
      <tr><td>Capital employed per tonne</td><td class="n">$${f2(t.capitalBase)}</td></tr>
      <tr class="tot big"><td>Cost of carry</td><td class="n">$${f2(t.carry)}/t</td></tr>
      <tr><td>Tax credit financed for ${t.taxCashDays} days</td><td class="n">$${f2(t.gstCarry + t.advTaxCarry)}/t</td></tr>
    </tbody></table>`;
}

/* ---------- tooltips ------------------------------------------------------- */
function attachTips() {
  document.querySelectorAll('.q[data-tip]').forEach(el => {
    el.onmouseenter = e => {
      const tip = document.getElementById('tip');
      tip.textContent = el.dataset.tip;
      const r = el.getBoundingClientRect();
      tip.style.display = 'block';
      const tw = tip.offsetWidth;
      tip.style.left = Math.min(Math.max(r.left - tw / 2, 8), innerWidth - tw - 8) + 'px';
      tip.style.top = (r.bottom + window.scrollY + 8) + 'px';
    };
    el.onmouseleave = () => { document.getElementById('tip').style.display = 'none'; };
  });
  const sx = document.getElementById('sxKey'), sy = document.getElementById('syKey');
  if (sx && sy) {
    const upd = () => {
      const host = sx.closest('.card');
      const old = host.querySelector('.hmt'), foot = host.querySelector('.hmt ~ .foot');
      const html = sensGrid(sx.value, sy.value);
      old?.remove(); foot?.remove();
      host.insertAdjacentHTML('beforeend', html);
      attachTips();
    };
    sx.onchange = upd; sy.onchange = upd;
  }
}

/* ---------- bootstrap ------------------------------------------------------ */
function setPreset(key, keepEdits) {
  STATE.preset = key;
  STATE.p = { ...PRESETS[key].p };
  renderInputs(); render();
}

function init() {
  const ok = location.hash.length > 1 && decodeState(location.hash.slice(1));
  if (!ok) STATE.p = { ...PRESETS[STATE.preset].p };

  document.querySelectorAll('[data-preset]').forEach(b =>
    b.onclick = () => setPreset(b.dataset.preset));
  document.querySelectorAll('[data-view]').forEach(b =>
    b.onclick = () => { STATE.view = b.dataset.view; renderInputs(); render(); });
  document.querySelectorAll('[data-tab]').forEach(b =>
    b.onclick = () => {
      STATE.tab = b.dataset.tab;
      document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
      document.getElementById('modelPane').style.display = STATE.tab === 'model' ? '' : 'none';
      document.getElementById('methodPane').style.display = STATE.tab === 'method' ? '' : 'none';
    });
  document.getElementById('shareBtn').onclick = shareLink;
  document.getElementById('resetBtn').onclick = () => {
    SUPPRESS_HASH = true;
    location.hash = '';
    setTimeout(() => { SUPPRESS_HASH = false; }, 0);
    setPreset(STATE.preset);
  };

  /* A shared link opened in a tab that already has this page loaded is a
     same-document navigation -- no reload fires. Without this the recipient
     sees the previous scenario's numbers under the new URL. */
  window.addEventListener('hashchange', () => {
    if (SUPPRESS_HASH) return;
    if (location.hash.length > 1 && decodeState(location.hash.slice(1))) {
      renderInputs(); render();
    }
  });
  document.getElementById('printBtn').onclick = () => window.print();

  renderInputs(); render();
}
document.addEventListener('DOMContentLoaded', init);
