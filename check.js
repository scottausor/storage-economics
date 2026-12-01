const { computeTrader, computeOperator, computeIntegrated, tornado,
        solveBreakeven } = require('./engine.js');
const { PRESETS } = require('./params.js');

function show(name, key) {
  const p = PRESETS[key].p;
  const t = computeTrader(p);
  const o = computeOperator(p);
  const g = computeIntegrated(p, t, o);
  console.log('\n=== ' + name + ' ===');
  console.log('CFR                 ', t.cfr.toFixed(2));
  console.log('CIF                 ', t.cif.toFixed(2));
  console.log('duties              ', t.duties.toFixed(2));
  console.log('GST (creditable)    ', t.gst.toFixed(2));
  console.log('t/m2                ', t.tPerM2.toFixed(3));
  console.log('rent local/t/mo     ', t.rentLocalPerTPerMonth.toFixed(2));
  console.log('cash cycle days     ', t.cargoCashDays);
  console.log('yield               ', (t.yieldFactor * 100).toFixed(3) + '%');
  console.log('cv factor           ', t.cvFactor.toFixed(5));
  console.log('revenue $/BL t      ', t.revenue.toFixed(2));
  console.log('total cost $/BL t   ', t.totalCost.toFixed(2));
  console.log('MARGIN $/t          ', t.margin.toFixed(2));
  const beEx = solveBreakeven(p, 'exStockLocal');
  const beFob = solveBreakeven(p, 'fob');
  const beFrt = solveBreakeven(p, 'freight');
  const beDwl = solveBreakeven(p, 'dwellDays');
  console.log('breakeven ex-stock  ', beEx === null ? 'n/a' : beEx.toFixed(0) + ' ' + PRESETS[key].ccy);
  console.log('breakeven FOB       ', beFob === null ? 'n/a' : beFob.toFixed(2));
  console.log('breakeven freight   ', beFrt === null ? 'n/a' : beFrt.toFixed(2));
  console.log('breakeven dwell     ', beDwl === null ? 'n/a (never)' : beDwl.toFixed(0) + ' d');
  console.log('--- cost lines ---');
  t.lines.filter(l => Math.abs(l.v) > 0.001)
    .sort((a, b) => b.v - a.v)
    .forEach(l => console.log('   ' + l.label.padEnd(38) + l.v.toFixed(3).padStart(9)));
  console.log('--- operator ---');
  console.log('static capacity t   ', Math.round(o.staticCapacityT));
  console.log('max throughput t/yr ', Math.round(o.maxThroughputT));
  console.log('utilisation %       ', o.utilisationPct.toFixed(1));
  console.log('revenue $/t         ', o.revenuePerT.toFixed(2));
  console.log('cost $/t (opex+cap) ', o.costPerT.toFixed(2));
  console.log('EBIT $/t            ', o.ebitPerT.toFixed(2));
  console.log('EBITDA $/yr         ', Math.round(o.ebitdaAnnual).toLocaleString());
  console.log('breakeven tariff $/t', o.breakevenTariffPerT.toFixed(2));
  console.log('payback yrs         ', o.simplePaybackYears.toFixed(1));
  console.log('--- integrated ---');
  console.log('internal transfer   ', g.internalTransfer.toFixed(2));
  console.log('incremental to serve', g.incrementalCostToServe.toFixed(2));
  console.log('self-storage saving ', g.selfStorageSaving.toFixed(2));
  console.log('GROUP margin $/t    ', g.groupMargin.toFixed(2));
  console.log('facility EBIT $/yr  ', Math.round(g.facilityEbitThirdParty).toLocaleString());
}

show('INDIA / PARADIP', 'india');
show('PAKISTAN / PORT QASIM', 'pakistan');

console.log('\n=== TORNADO (India, +/- moves on margin $/t) ===');
tornado(PRESETS.india.p, [
  { key: 'fob', label: 'FOB', unit: '$/t', delta: 5 },
  { key: 'freight', label: 'Freight', unit: '$/t', delta: 3 },
  { key: 'exStockLocal', label: 'Ex-stock price', unit: 'INR/t', delta: 500 },
  { key: 'fx', label: 'FX', unit: 'INR', delta: 2 },
  { key: 'dwellDays', label: 'Dwell', unit: 'd', delta: 15 },
  { key: 'financeRatePct', label: 'Finance rate', unit: '%', delta: 2 },
  { key: 'stevedoring', label: 'Stevedoring', unit: '$/t', delta: 1 },
]).forEach(d => console.log('   ' + d.label.padEnd(16) +
  ('+/-' + d.delta + d.unit).padEnd(12) +
  ('lo ' + d.lo.toFixed(2)).padStart(12) + ('  hi ' + d.hi.toFixed(2)).padStart(12) +
  ('  span ' + d.span.toFixed(2)).padStart(14)));

// sanity assertions
const t = computeTrader(PRESETS.india.p);
const errs = [];
if (Math.abs(t.cfr - 128.5) > 1e-9) errs.push('CFR should be 128.5');
const sum = t.lines.reduce((s, l) => s + l.v, 0);
if (Math.abs(sum - t.totalCost) > 1e-9) errs.push('cost lines do not sum to totalCost');
// every breakeven must actually zero the margin
['exStockLocal', 'fob', 'freight', 'fx', 'dwellDays', 'financeRatePct'].forEach(k => {
  const x = solveBreakeven(PRESETS.india.p, k);
  if (x === null) return;                       // legitimately unreachable
  const m = computeTrader({ ...PRESETS.india.p, [k]: x }).margin;
  if (Math.abs(m) > 1e-3) errs.push(`breakeven(${k})=${x} leaves margin ${m.toFixed(5)}`);
});
// operator + integrated must be finite
const oi = computeOperator(PRESETS.india.p);
const gi = computeIntegrated(PRESETS.india.p, t, oi);
if (!isFinite(gi.groupMargin)) errs.push('integrated groupMargin not finite');
if (!isFinite(oi.costPerT)) errs.push('operator costPerT not finite');
// yield must be the product of the four loss stages
const py = PRESETS.india.p;
const expY = (1 - py.transitLossPct / 100) * (1 - py.dischargeLossPct / 100) *
  (1 - (py.stockpileLossPctPerMonth * t.dwellMonths) / 100) * (1 - py.reclaimLossPct / 100);
if (Math.abs(expY - t.yieldFactor) > 1e-12) errs.push('yield chain mismatch');
console.log('\n' + (errs.length ? 'FAIL: ' + errs.join('; ') : 'assertions OK'));
