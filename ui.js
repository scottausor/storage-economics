/* ============================================================================
   UI LAYER -- state, input rendering, results, charts, share links
   ========================================================================= */

let STATE = { preset: 'india', view: 'trader', p: {}, tab: 'model' };

/* ---------- formatting --------------------------------------------------- */
const f2 = v => (isFinite(v) ? v.toFixed(2) : '--');
const f0 = v => (isFinite(v) ? Math.round(v).toLocaleString('en-US') : '--');
const money = v => (v < 0 ? '-$' + f2(-v) : '$' + f2(v));
const sign = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const ccy = () => PRESETS[STATE.preset].ccy;

/* ---------- state <-> URL ------------------------------------------------ */
function encodeState() {
  const base = PRESETS[STATE.preset].p;
  const diff = {};
  Object.keys(STATE.p).forEach(k => {
    if (STATE.p[k] !== base[k]) diff[k] = STATE.p[k];
  });
  const payload = { preset: STATE.preset, view: STATE.view, d: diff };
  return btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
}
function decodeState(hash) {
  try {
    const o = JSON.parse(decodeURIComponent(escape(atob(hash))));
    if (!PRESETS[o.preset]) return false;
    STATE.preset = o.preset;
    STATE.view = o.view || 'trader';
    STATE.p = { ...PRESETS[o.preset].p, ...(o.d || {}) };
    return true;
  } catch (e) { return false; }
}
/* Set while we write our own hash, so the hashchange listener does not
   re-decode and re-render a state we already hold. */
let SUPPRESS_HASH = false;

function shareLink() {
  const enc = encodeState();
  const url = location.origin + location.pathname + '#' + enc;
  navigator.clipboard?.writeText(url).then(
    () => toast('Scenario link copied'),
    () => toast('Copy failed -- URL is in the address bar')
  );
  SUPPRESS_HASH = true;
  location.hash = enc;
  setTimeout(() => { SUPPRESS_HASH = false; }, 0);
}
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------- input rendering ---------------------------------------------- */
function renderInputs() {
  const host = document.getElementById('inputs');
  host.innerHTML = SCHEMA.map(g => {
    if (g.view === 'operator' && STATE.view === 'trader') return '';
    const rows = g.fields.map(fieldRow).join('');
    return `<details class="grp" ${g.open ? 'open' : ''} data-g="${g.id}">
      <summary>${g.title}</summary>
      ${g.note ? `<p class="gnote">${g.note}</p>` : ''}
      <div class="fields">${rows}</div>
    </details>`;
  }).join('');

  host.querySelectorAll('input').forEach(inp => {
    const ev = inp.type === 'checkbox' ? 'change' : 'input';
    inp.addEventListener(ev, e => {
      const k = e.target.dataset.k;
      STATE.p[k] = e.target.type === 'checkbox'
        ? e.target.checked
        : (e.target.value === '' ? 0 : parseFloat(e.target.value));
      /* Any toggle can gate other fields, so re-render the panel on every
         checkbox change rather than maintaining a list of which ones do. */
      if (e.target.type === 'checkbox') renderInputs();
      render();
    });
  });
}

function fieldRow(f) {
  const val = STATE.p[f.k];
  const dot = f.v ? '' : `<span class="unver" title="Unverified default -- replace with your own number"></span>`;
  const help = f.help ? `<span class="q" data-tip="${f.help.replace(/"/g, '&quot;')}">?</span>` : '';
  /* dependsOn: inert unless that toggle is ON. dimWhen: inert while it is ON.
     zeroWhen: inert once that numeric field is 0. */
  const inert =
    (f.dependsOn && !STATE.p[f.dependsOn]) ||
    (f.dimWhen && STATE.p[f.dimWhen]) ||
    (f.zeroWhen && !STATE.p[f.zeroWhen]);
  const dim = inert ? ' dim' : '';
  if (f.type === 'bool') {
    return `<label class="fr bool${dim}">
      <input type="checkbox" data-k="${f.k}" ${val ? 'checked' : ''}>
      <span class="lb">${f.label}${dot}${help}</span></label>`;
  }
  return `<label class="fr${dim}${f.live ? ' live' : ''}">
    <span class="lb">${f.label}${dot}${help}</span>
    <span class="ib"><input type="number" step="${f.step || 1}" data-k="${f.k}"
      value="${val}"><em>${f.unit || ''}</em></span></label>`;
}

/* ---------- main render --------------------------------------------------- */
function render() {
  const p = STATE.p;
  const t = computeTrader(p);
  const o = computeOperator(p);
  const g = computeIntegrated(p, t, o);

  document.getElementById('presetBlurb').textContent = PRESETS[STATE.preset].blurb;
  document.querySelectorAll('[data-view]').forEach(b =>
    b.classList.toggle('on', b.dataset.view === STATE.view));
  document.querySelectorAll('[data-preset]').forEach(b =>
    b.classList.toggle('on', b.dataset.preset === STATE.preset));

  renderKpis(t, o, g);
  const out = document.getElementById('out');
  out.innerHTML =
    STATE.view === 'trader' ? traderView(t, o, g) : operatorView(t, o, g);
  attachTips();
}

function renderKpis(t, o, g) {
  const host = document.getElementById('kpis');
  const cards = STATE.view === 'trader' ? [
    { l: 'Gross spread', v: money(t.revenueUsdSpot - t.cfr), s: '',
      h: 'Ex-stock realisation at spot FX less CFR. The headline number before any cost of doing business.' },
    { l: 'All-in cost', v: money(t.totalCost), s: '',
      h: 'Every cost line per B/L tonne, including the coal itself.' },
    { l: 'Net margin', v: money(t.margin), s: sign(t.margin), big: true,
      h: 'Revenue (yield-adjusted) less all-in cost.' },
    { l: 'Margin on revenue', v: f2(t.marginPctOfRevenue) + '%', s: sign(t.margin) },
    { l: 'Breakeven ex-stock', v: f0(solveBreakeven(STATE.p, 'exStockLocal')) + ' ' + ccy(),
      h: 'The ex-stock price at which this trade exactly washes its face.' },
  ] : [
    { l: 'Tariff revenue', v: money(o.revenuePerT) + '/t' },
    { l: 'Cost to serve', v: money(o.costPerT) + '/t',
      h: 'Opex plus an annuity capital charge covering depreciation and required return.' },
    { l: 'EBIT', v: money(o.ebitPerT) + '/t', s: sign(o.ebitPerT), big: true },
    { l: 'EBITDA', v: '$' + f0(o.ebitdaAnnual) + '/yr', s: sign(o.ebitdaAnnual) },
    { l: 'Yard utilisation', v: f2(o.utilisationPct) + '%', s: o.overCapacity ? 'neg' : '' },
  ];
  host.innerHTML = cards.map(c => `<div class="kpi${c.big ? ' big' : ''}">
    <span class="kl">${c.l}${c.h ? `<span class="q" data-tip="${c.h}">?</span>` : ''}</span>
    <span class="kv ${c.s || ''}">${c.v}</span></div>`).join('');
}

/* ---------- trader view --------------------------------------------------- */
function traderView(t, o, g) {
  const grouped = {};
  t.lines.forEach(l => {
    if (Math.abs(l.v) < 0.0005) return;
    (grouped[l.grp] = grouped[l.grp] || []).push(l);
  });

  const costTable = Object.keys(GROUP_META).filter(k => grouped[k]).map(k => {
    const sub = grouped[k].reduce((s, l) => s + l.v, 0);
    return `<tr class="ghdr"><td><i style="background:${GROUP_META[k].color}"></i>${GROUP_META[k].label}</td>
      <td class="n">${f2(sub)}</td><td class="n">${f2((sub / t.totalCost) * 100)}%</td></tr>` +
      grouped[k].map(l => `<tr><td class="ind">${l.label}</td>
        <td class="n">${f2(l.v)}</td><td class="n dimt">${f2((l.v / t.totalCost) * 100)}%</td></tr>`).join('');
  }).join('');

  const bes = [
    ['Ex-stock price', solveBreakeven(STATE.p, 'exStockLocal'), ccy() + '/t', 0],
    ['FOB Richards Bay', solveBreakeven(STATE.p, 'fob', { lo: 0 }), '$/t', 2],
    ['Freight', solveBreakeven(STATE.p, 'freight', { lo: 0 }), '$/t', 2],
    ['FX', solveBreakeven(STATE.p, 'fx', { lo: 0 }), ccy() + '/USD', 2],
    ['Dwell', solveBreakeven(STATE.p, 'dwellDays', { lo: 0, hi: 365 }), 'days', 0],
    ['Finance rate', solveBreakeven(STATE.p, 'financeRatePct', { lo: 0, hi: 60 }), '%/yr', 2],
  ].map(([l, v, u, d]) => `<tr><td>${l}</td><td class="n">${
    v === null ? '<span class="dimt">unreachable</span>' : v.toFixed(d) + ' <em>' + u + '</em>'
  }</td><td class="n dimt">${v === null ? '' : deltaVs(l, v)}</td></tr>`).join('');

  const trn = tornado(STATE.p, [
    { key: 'fob', label: 'FOB', unit: '$/t', delta: 5 },
    { key: 'exStockLocal', label: 'Ex-stock price', unit: ccy(), delta: 500 },
    { key: 'freight', label: 'Freight', unit: '$/t', delta: 3 },
    { key: 'fx', label: 'FX', unit: '', delta: 2 },
    { key: 'dwellDays', label: 'Dwell', unit: 'd', delta: 15 },
    { key: 'stevedoring', label: 'Stevedoring', unit: '$/t', delta: 1 },
    { key: 'financeRatePct', label: 'Finance rate', unit: '%', delta: 2 },
    { key: 'stockpileLossPctPerMonth', label: 'Stockpile loss', unit: '%/mo', delta: 0.25 },
  ]);

  return `
  <div class="card wide">
    <h3>Margin bridge <span class="sub">$ per B/L tonne</span></h3>
    ${waterfall(t)}
  </div>

  <div class="row">
    <div class="card">
      <h3>Cost stack</h3>
      <table class="tb"><thead><tr><th>Line</th><th class="n">$/t</th><th class="n">share</th></tr></thead>
      <tbody>${costTable}
        <tr class="tot"><td>Total cost</td><td class="n">${f2(t.totalCost)}</td><td class="n">100%</td></tr>
        <tr class="tot"><td>Revenue (yield-adjusted)</td><td class="n">${f2(t.revenue)}</td><td></td></tr>
        <tr class="tot big ${sign(t.margin)}"><td>Net margin</td><td class="n">${f2(t.margin)}</td><td></td></tr>
      </tbody></table>
      <p class="foot">Memo: physical loss costs <b>${money(t.lossValue)}</b>/t of
      saleable value (yield ${f2(t.yieldFactor * 100)}%); CV decay costs
      <b>${money(t.cvValue)}</b>/t. Both are already inside the margin above.</p>
    </div>

    <div class="card">
      <h3>Breakevens <span class="sub">value that zeroes the margin, all else held</span></h3>
      <table class="tb"><tbody>${bes}</tbody></table>
      <h3 style="margin-top:18px">Sensitivity <span class="sub">$/t margin</span></h3>
      ${tornadoChart(trn)}
    </div>
  </div>

  <div class="card wide">
    <h3>Two-way sensitivity <span class="sub">margin $/t</span></h3>
    <div class="selrow">
      <label>Rows <select id="syKey">${axisOpts('dwellDays')}</select></label>
      <label>Cols <select id="sxKey">${axisOpts('exStockLocal')}</select></label>
    </div>
    ${sensGrid()}
  </div>

  <div class="card wide">
    <h3>Storage cost build-up <span class="sub">how ground rent is derived rather than guessed</span></h3>
    ${storageBuildup(t)}
  </div>

  <div class="card wide">
    <h3>Cash conversion cycle <span class="sub">${t.cargoCashDays} days of carry at ${f2(STATE.p.financeRatePct)}%/yr</span></h3>
    ${cashCycle(t)}
  </div>

  <div class="card wide">
    <h3>If you own the storage facility</h3>
    <table class="tb"><tbody>
      <tr><td>Trader margin paying market storage rates</td><td class="n ${sign(t.margin)}">${money(t.margin)}/t</td></tr>
      <tr><td>Storage lines that become an internal transfer</td><td class="n">+${f2(g.internalTransfer)}</td></tr>
      <tr><td>Yard's incremental cost to serve the tonne</td><td class="n">-${f2(g.incrementalCostToServe)}</td></tr>
      <tr class="tot big ${sign(g.groupMargin)}"><td>Group margin on own-account tonnes</td>
        <td class="n">${money(g.groupMargin)}/t</td></tr>
      <tr><td>Facility EBIT on third-party throughput</td>
        <td class="n ${sign(g.facilityEbitThirdParty)}">$${f0(g.facilityEbitThirdParty)}/yr</td></tr>
    </tbody></table>
    <p class="foot">Own-account tonnes are credited only the yard's <em>incremental</em>
    cost, not its fully-loaded cost: the fixed base is already carried by
    third-party throughput. Charging it twice would make self-storage look
    worse than renting, which is the wrong answer.
    ${o.overCapacity ? '<b class="neg"> Yard is over capacity at this throughput -- own tonnes are displacing paying ones.</b>' : ''}</p>
  </div>`;
}

function deltaVs(label, v) {
  const map = { 'Ex-stock price': 'exStockLocal', 'FOB Richards Bay': 'fob',
    'Freight': 'freight', 'FX': 'fx', 'Dwell': 'dwellDays', 'Finance rate': 'financeRatePct' };
  const cur = STATE.p[map[label]];
  if (cur === undefined) return '';
  const d = v - cur;
  const p = (d / cur) * 100;
  return (d >= 0 ? '+' : '') + (Math.abs(d) > 100 ? f0(d) : f2(d)) + ` (${p >= 0 ? '+' : ''}${f2(p)}%)`;
}

/* ---------- operator view -------------------------------------------------- */
function operatorView(t, o, g) {
  const rev = o.revenueLines.map(l => `<tr><td class="ind">${l.label}</td>
    <td class="n">${f2(l.v)}</td></tr>`).join('');
  const opx = o.opexLines.filter(l => l.v > 0).map(l => `<tr><td class="ind">${l.label}</td>
    <td class="n">${f0(l.v)}</td><td class="n">${f2(l.v / STATE.p.throughputAnnualT)}</td></tr>`).join('');

  return `
  <div class="row">
    <div class="card">
      <h3>Tariff card <span class="sub">$ per tonne of throughput</span></h3>
      <table class="tb"><tbody>${rev}
        <tr class="tot"><td>Total revenue</td><td class="n">${f2(o.revenuePerT)}</td></tr>
        <tr><td class="ind">Opex</td><td class="n">-${f2(o.opexPerT)}</td></tr>
        <tr><td class="ind">Capital charge (annuity @ ${f2(STATE.p.waccPct)}% / ${STATE.p.assetLifeYears}yr)</td>
          <td class="n">-${f2(o.capexPerT)}</td></tr>
        <tr class="tot big ${sign(o.ebitPerT)}"><td>EBIT per tonne</td><td class="n">${f2(o.ebitPerT)}</td></tr>
      </tbody></table>
      <p class="foot">Breakeven tariff <b>${money(o.breakevenTariffPerT)}/t</b> against
      a card of ${money(o.revenuePerT)}/t.
      Simple payback <b>${isFinite(o.simplePaybackYears) ? f2(o.simplePaybackYears) + ' yrs' : 'never'}</b>.</p>
    </div>

    <div class="card">
      <h3>Annual operating cost</h3>
      <table class="tb"><thead><tr><th>Line</th><th class="n">$/yr</th><th class="n">$/t</th></tr></thead>
      <tbody>${opx}
        <tr class="tot"><td>Total opex</td><td class="n">${f0(o.opexAnnual)}</td><td class="n">${f2(o.opexPerT)}</td></tr>
        <tr class="tot"><td>Capital charge</td><td class="n">${f0(o.capitalCharge)}</td><td class="n">${f2(o.capexPerT)}</td></tr>
        <tr class="tot big"><td>Full cost</td><td class="n">${f0(o.totalCostAnnual)}</td><td class="n">${f2(o.costPerT)}</td></tr>
      </tbody></table>
    </div>
  </div>

  <div class="card wide">
    <h3>Capacity check <span class="sub">throughput must be physically deliverable</span></h3>
    <div class="cap">
      <div class="capbar"><div class="capfill ${o.overCapacity ? 'over' : ''}"
        style="width:${Math.min(o.utilisationPct, 100)}%"></div>
        <span>${f2(o.utilisationPct)}% of physical capacity</span></div>
      <table class="tb"><tbody>
        <tr><td>Tonnes per m&sup2; (density x height x shape x utilisation)</td><td class="n">${f2(o.tPerM2)}</td></tr>
        <tr><td>Static capacity of ${f0(STATE.p.yardAreaM2)} m&sup2;</td><td class="n">${f0(o.staticCapacityT)} t</td></tr>
        <tr><td>Stock turns per year at ${STATE.p.dwellDays} d dwell</td><td class="n">${f2(o.turnsPerYear)}</td></tr>
        <tr><td>Maximum annual throughput</td><td class="n">${f0(o.maxThroughputT)} t</td></tr>
        <tr class="tot ${o.overCapacity ? 'neg' : ''}"><td>Assumed throughput</td>
          <td class="n">${f0(STATE.p.throughputAnnualT)} t</td></tr>
      </tbody></table>
      ${o.overCapacity ? `<p class="warn">Assumed throughput exceeds what this yard can
        physically turn at ${STATE.p.dwellDays} days dwell. Either enlarge the yard,
        cut dwell, or lower throughput -- the per-tonne economics above are not deliverable.</p>` : ''}
    </div>
    <p class="foot">Throughput and dwell are not independent: at a fixed area,
    halving dwell doubles the tonnes you can turn. This is the lever that
    matters most to a storage business and the one traders most often ignore.</p>
  </div>

  <div class="card wide">
    <h3>Breakeven throughput</h3>
    <table class="tb"><tbody>
      <tr><td>Contribution per tonne (revenue less variable cost)</td>
        <td class="n">${money(o.revenuePerT - STATE.p.variableCostPerT)}</td></tr>
      <tr><td>Fixed base to cover (opex + capital charge)</td><td class="n">$${f0(o.totalCostAnnual)}</td></tr>
      <tr class="tot big"><td>Breakeven throughput</td>
        <td class="n">${isFinite(o.breakevenThroughputT) ? f0(o.breakevenThroughputT) + ' t/yr' : 'unreachable'}</td></tr>
      <tr><td>Headroom against assumed throughput</td>
        <td class="n ${STATE.p.throughputAnnualT > o.breakevenThroughputT ? 'pos' : 'neg'}">${
          isFinite(o.breakevenThroughputT)
            ? f0(STATE.p.throughputAnnualT - o.breakevenThroughputT) + ' t/yr' : '--'}</td></tr>
    </tbody></table>
  </div>`;
}
