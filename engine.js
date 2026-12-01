/* ============================================================================
   COAL ARB ENGINE  --  pure calculation, no DOM
   Base unit for the trader model is ONE TONNE OF B/L (loaded FOB) QUANTITY.
   Every cost is expressed per B/L tonne; revenue is scaled down by the
   cumulative yield so that quantity losses are never double counted.
   ========================================================================= */

const DAYS_PER_MONTH = 365 / 12;   // 30.4167

/* ---------- helpers ---------------------------------------------------- */
const pct = v => v / 100;
const clamp0 = v => (v > 0 ? v : 0);

/** Capital recovery factor: turns a lump capex into a level annual charge
 *  that covers both return OF and return ON capital. */
function crf(rate, years) {
  const r = pct(rate);
  if (r === 0) return 1 / years;
  return (r * Math.pow(1 + r, years)) / (Math.pow(1 + r, years) - 1);
}

/* ---------- trader model ----------------------------------------------- */
function computeTrader(p) {
  const dwellMonths = p.dwellDays / DAYS_PER_MONTH;

  /* --- 1. Landed CFR/CIF ---------------------------------------------- */
  const cfr = p.useCfrOverride ? p.cfrOverride : p.fob + p.freight;
  const marineIns = cfr * pct(p.marineInsPct);
  const cif = cfr + marineIns;

  /* --- 2. Import duties (assessable value = CIF) ----------------------- */
  const av = cif;
  const bcd = av * pct(p.bcdPct);
  const aidc = av * pct(p.aidcPct);
  const sws = bcd * pct(p.swsPctOfBcd);
  const otherLevies = av * pct(p.otherLeviesPct);
  const duties = bcd + aidc + sws + otherLevies;

  /* Advance/withholding income tax (Pakistan). Adjustable against final
     liability, so it is a cash drag rather than a P&L cost -- unless the
     trader cannot absorb it, in which case flag it recoverable=false. */
  const advanceTaxBase = av + duties;
  const advanceTax = advanceTaxBase * pct(p.advanceTaxPct);

  /* GST / sales tax on import */
  const gstBase = av + duties;
  const gst = gstBase * pct(p.gstPct);
  const gstPnl = p.gstCreditable ? 0 : gst;
  const advTaxPnl = p.advanceTaxRecoverable ? 0 : advanceTax;

  /* --- 3. Quantity chain ----------------------------------------------- */
  const qTransit = 1 * (1 - pct(p.transitLossPct));
  const qDischarge = qTransit * (1 - pct(p.dischargeLossPct));
  const stockLossPct = p.stockpileLossPctPerMonth * dwellMonths;
  const qStock = qDischarge * (1 - pct(stockLossPct));
  const qSold = qStock * (1 - pct(p.reclaimLossPct));
  const yieldFactor = qSold;

  /* --- 4. Discharge & port (incurred on discharged tonnes) ------------- */
  const portUnit =
    p.stevedoring + p.portDuesWharfage + p.berthToYard +
    p.surveySampling + p.chaClearance;
  const portCosts = portUnit * qDischarge;
  const demurrageEv =
    (p.demurrageRatePerDay * p.demurrageExpectedDays * pct(p.demurrageProbPct)) /
    p.cargoSizeT;

  /* --- 5. Storage: derived ground rent --------------------------------- */
  /* tonnes held per m2 of gross yard =
       bulk density x stack height x pile shape factor x yard utilisation   */
  const tPerM2 =
    p.bulkDensity * p.stackHeightM * p.pileShapeFactor * p.yardUtilisation;
  const rentLocalPerTPerMonth = tPerM2 > 0 ? p.plotRentLocalPerM2Month / tPerM2 : 0;
  const groundRent =
    ((rentLocalPerTPerMonth * dwellMonths) / p.fx) * qDischarge;

  /* Stockpile opex: dozing, compaction, dust suppression, security */
  const stockpileOpex = p.stockpileOpexPerT * qDischarge;
  const turns = p.rehandleIntervalDays > 0
    ? Math.floor(p.dwellDays / p.rehandleIntervalDays) : 0;
  const rehandling = turns * p.rehandleCostPerT * qDischarge;

  /* --- 6. Finance: full cash conversion cycle -------------------------- */
  const cargoCashDays = clamp0(
    p.voyageDays + p.clearanceDays + p.dwellDays +
    p.receivableDays - p.supplierCreditDays
  );
  const capitalBase = cif + duties + portCosts;
  const carry = capitalBase * pct(p.financeRatePct) * (cargoCashDays / 365);

  const taxCashDays = clamp0(
    p.clearanceDays + p.dwellDays + p.receivableDays + p.taxRefundLagDays
  );
  const gstCarry = p.gstCreditable
    ? gst * pct(p.financeRatePct) * (taxCashDays / 365) : 0;
  const advTaxCarry = p.advanceTaxRecoverable
    ? advanceTax * pct(p.financeRatePct) * (taxCashDays / 365) : 0;

  /* --- 7. Insurance & banking ------------------------------------------ */
  const stockIns = capitalBase * pct(p.stockInsPctPerAnnum) * (p.dwellDays / 365);
  const lcCost = cif * pct(p.lcCostPctPerAnnum) * (p.lcTenorDays / 365);

  /* --- 8. Revenue ------------------------------------------------------- */
  const exStockBasic = p.exStockGstInclusive
    ? p.exStockLocal / (1 + pct(p.gstPct))
    : p.exStockLocal;

  /* CV normalisation: quoted price refers to cvBasis; the coal actually
     delivered is cvFob degraded by oxidation over the dwell period. */
  const cvDelivered = p.cvFob * (1 - pct(p.cvDegradPctPerMonth * dwellMonths));
  const cvFactor = p.cvNormalise && p.cvBasis > 0 ? cvDelivered / p.cvBasis : 1;
  const revenueLocal = exStockBasic * cvFactor;

  const revenueUsdSpot = revenueLocal / p.fx;
  const fwdRate = p.fx * (1 + pct(p.fwdPremiumAnnualPct) * (p.fxTenorDays / 365));
  const revenueUsdHedged = revenueLocal / fwdRate;
  const fxHedgeCost = p.fxHedged ? revenueUsdSpot - revenueUsdHedged : 0;
  const revenuePerSoldT = revenueUsdSpot - fxHedgeCost;
  const revenue = revenuePerSoldT * yieldFactor;

  /* --- 9. Commercial deductions ---------------------------------------- */
  const brokerage = p.brokeragePerT * yieldFactor;
  const bankCharges = p.bankChargesPerT;
  const badDebt = revenue * pct(p.badDebtPctOfRevenue);

  /* --- 10. Roll-up ------------------------------------------------------ */
  const lines = [
    { k: 'fob',           label: 'FOB Richards Bay',          v: p.fob,          grp: 'cargo' },
    { k: 'freight',       label: 'Ocean freight (Panamax)',   v: cfr - p.fob,    grp: 'cargo' },
    { k: 'marineIns',     label: 'Marine cargo insurance',    v: marineIns,      grp: 'cargo' },
    { k: 'bcd',           label: 'Basic customs duty',        v: bcd,            grp: 'tax' },
    { k: 'aidc',          label: 'AIDC / dev. cess',          v: aidc,           grp: 'tax' },
    { k: 'sws',           label: 'Social welfare surcharge',  v: sws,            grp: 'tax' },
    { k: 'otherLevies',   label: 'Other levies',              v: otherLevies,    grp: 'tax' },
    { k: 'gstPnl',        label: 'GST / sales tax (non-creditable)', v: gstPnl,  grp: 'tax' },
    { k: 'advTaxPnl',     label: 'Advance income tax (unrecoverable)', v: advTaxPnl, grp: 'tax' },
    { k: 'portCosts',     label: 'Discharge, port & clearance', v: portCosts,    grp: 'port' },
    { k: 'demurrageEv',   label: 'Demurrage (expected value)', v: demurrageEv,   grp: 'port' },
    { k: 'groundRent',    label: 'Stockyard ground rent',     v: groundRent,     grp: 'storage' },
    { k: 'stockpileOpex', label: 'Stockpile opex',            v: stockpileOpex,  grp: 'storage' },
    { k: 'rehandling',    label: 'Rehandling / turning',      v: rehandling,     grp: 'storage' },
    { k: 'stockIns',      label: 'Stock insurance',           v: stockIns,       grp: 'storage' },
    { k: 'carry',         label: 'Cost of carry (cargo)',     v: carry,          grp: 'finance' },
    { k: 'gstCarry',      label: 'GST working-capital drag',  v: gstCarry,       grp: 'finance' },
    { k: 'advTaxCarry',   label: 'Advance-tax cash drag',     v: advTaxCarry,    grp: 'finance' },
    { k: 'lcCost',        label: 'LC / confirmation cost',    v: lcCost,         grp: 'finance' },
    { k: 'brokerage',     label: 'Brokerage / commission',    v: brokerage,      grp: 'commercial' },
    { k: 'bankCharges',   label: 'Bank & documentation',      v: bankCharges,    grp: 'commercial' },
    { k: 'badDebt',       label: 'Credit loss provision',     v: badDebt,        grp: 'commercial' },
  ];

  const totalCost = lines.reduce((s, l) => s + l.v, 0);
  const margin = revenue - totalCost;

  /* Value destroyed by physical loss and CV decay, shown as memo items so
     the user can see what the yield factor and CV factor actually cost. */
  const lossValue = revenuePerSoldT * (1 - yieldFactor);
  const cvValue = (p.cvNormalise ? (exStockBasic / p.fx) * (1 - cvFactor) : 0);

  return {
    cfr, cif, av, duties, gst, advanceTax, gstBase,
    portUnit, portCosts, demurrageEv,
    tPerM2, rentLocalPerTPerMonth, groundRent, stockpileOpex, rehandling, turns,
    stockIns, lcCost, marineIns, bcd, aidc, sws, otherLevies, gstPnl, advTaxPnl,
    brokerage, bankCharges, badDebt,
    cargoCashDays, taxCashDays, capitalBase, carry, gstCarry, advTaxCarry,
    exStockBasic, cvDelivered, cvFactor, revenueLocal,
    revenueUsdSpot, fwdRate, fxHedgeCost, revenuePerSoldT, revenue,
    qTransit, qDischarge, qStock, qSold, yieldFactor, stockLossPct,
    lossValue, cvValue,
    lines, totalCost, margin,
    marginPctOfRevenue: revenue !== 0 ? (margin / revenue) * 100 : 0,
    dwellMonths,
  };
}

/* ---------- breakeven ---------------------------------------------------- */
/* Secant solve for the value of `key` that zeroes the margin. Handles the
   linear drivers (price, FOB, freight) exactly in one step and the
   non-linear ones (dwell, finance rate, FX) by iterating. Returns null if
   the margin is insensitive to the driver or the solve will not converge. */
function solveBreakeven(base, key, opts = {}) {
  const { lo = null, hi = null, iters = 40, tol = 1e-7 } = opts;
  const f = x => computeTrader({ ...base, [key]: x }).margin;

  let x0 = base[key];
  let x1 = x0 !== 0 ? x0 * 1.05 : 1;
  let f0 = f(x0), f1 = f(x1);
  if (!isFinite(f0) || !isFinite(f1)) return null;

  for (let i = 0; i < iters; i++) {
    const denom = f1 - f0;
    if (Math.abs(denom) < 1e-12) return null;
    const x2 = x1 - (f1 * (x1 - x0)) / denom;
    if (!isFinite(x2)) return null;
    x0 = x1; f0 = f1; x1 = x2; f1 = f(x1);
    if (Math.abs(f1) < tol) break;
  }
  if (Math.abs(f1) > 1e-4) return null;
  if (lo !== null && x1 < lo) return null;
  if (hi !== null && x1 > hi) return null;
  return x1;
}

/* ---------- operator model ---------------------------------------------- */
function computeOperator(p) {
  const tPerM2 =
    p.bulkDensity * p.stackHeightM * p.pileShapeFactor * p.yardUtilisation;
  const staticCapacityT = p.yardAreaM2 * tPerM2;
  const turnsPerYear = p.dwellDays > 0 ? 365 / p.dwellDays : 0;
  const maxThroughputT = staticCapacityT * turnsPerYear;
  const throughputT = p.throughputAnnualT;
  const utilisationPct = maxThroughputT > 0 ? (throughputT / maxThroughputT) * 100 : 0;

  /* Revenue per tonne of throughput */
  const chargeableDays = clamp0(p.dwellDays - p.freeStorageDays);
  const revStorage = chargeableDays * p.storageRatePerTPerDay;
  const revenueLines = [
    { label: 'Handling in (discharge to yard)', v: p.tariffHandlingIn },
    { label: `Storage (${chargeableDays.toFixed(0)} chargeable days)`, v: revStorage },
    { label: 'Handling out (reclaim to truck/rake)', v: p.tariffHandlingOut },
    { label: 'Ancillary (weighbridge, sampling, blending)', v: p.tariffAncillary },
  ];
  const revenuePerT = revenueLines.reduce((s, l) => s + l.v, 0);
  const revenueAnnual = revenuePerT * throughputT;

  /* Annual operating costs */
  const opexLines = [
    { label: 'Land lease / port concession', v: p.opexLandLeaseAnnual },
    { label: 'Labour', v: p.opexLabourAnnual },
    { label: 'Equipment fuel & hire', v: p.opexEquipmentAnnual },
    { label: 'Power & water (incl. dust suppression)', v: p.opexPowerWaterAnnual },
    { label: 'Maintenance', v: p.opexMaintenanceAnnual },
    { label: 'Insurance & security', v: p.opexInsuranceSecurityAnnual },
    { label: 'Admin & overhead', v: p.opexAdminAnnual },
  ];
  const opexAnnual = opexLines.reduce((s, l) => s + l.v, 0);

  /* Capital charge via annuity -- covers depreciation AND required return */
  const capitalCharge = p.capexUsd * crf(p.waccPct, p.assetLifeYears);
  const totalCostAnnual = opexAnnual + capitalCharge;

  const opexPerT = throughputT > 0 ? opexAnnual / throughputT : 0;
  const capexPerT = throughputT > 0 ? capitalCharge / throughputT : 0;
  const costPerT = opexPerT + capexPerT;

  const ebitdaAnnual = revenueAnnual - opexAnnual;
  const ebitPerT = revenuePerT - costPerT;
  const netAnnual = revenueAnnual - totalCostAnnual;

  /* Tariff that exactly recovers opex + capital charge */
  const breakevenTariffPerT = costPerT;
  /* Throughput at which the facility covers its fixed base */
  const contributionPerT = revenuePerT - p.variableCostPerT;
  const breakevenThroughputT = contributionPerT > 0
    ? (opexAnnual + capitalCharge) / contributionPerT : Infinity;

  const simplePaybackYears = ebitdaAnnual > 0 ? p.capexUsd / ebitdaAnnual : Infinity;
  const roceP = totalCostAnnual > 0 && p.capexUsd > 0
    ? ((revenueAnnual - opexAnnual - p.capexUsd / p.assetLifeYears) / p.capexUsd) * 100
    : 0;

  return {
    tPerM2, staticCapacityT, turnsPerYear, maxThroughputT, utilisationPct,
    revenueLines, revenuePerT, revenueAnnual,
    opexLines, opexAnnual, capitalCharge, totalCostAnnual,
    opexPerT, capexPerT, costPerT,
    ebitdaAnnual, ebitPerT, netAnnual,
    breakevenTariffPerT, breakevenThroughputT, simplePaybackYears, roceP,
    ebitdaMarginPct: revenueAnnual > 0 ? (ebitdaAnnual / revenueAnnual) * 100 : 0,
    overCapacity: throughputT > maxThroughputT,
  };
}

/* ---------- integrated view --------------------------------------------- */
/* If the trader OWNS the yard, the storage lines it pays are an internal
   transfer -- cash that never leaves the group. What the group actually
   gives up is the yard's INCREMENTAL cost of serving that tonne, not its
   fully-loaded cost: the fixed base is already being carried by third-party
   throughput and does not double up on an own-account tonne.
   Charging fully-loaded cost here would make self-storage look worse than
   renting, which is the wrong answer. */
function computeIntegrated(p, t, o) {
  const internalTransfer =
    t.groundRent + t.stockpileOpex + t.rehandling +
    (p.integratedIncludesHandling ? t.portCosts : 0);

  const incrementalCostToServe = p.variableCostPerT;
  const selfStorageSaving = internalTransfer - incrementalCostToServe;
  const groupMargin = t.margin + selfStorageSaving;

  /* Third-party tonnes: the yard's real business. Own-account tonnes
     displace saleable capacity, so they carry an opportunity cost too. */
  const thirdPartyTonnes = clamp0(o.maxThroughputT - p.throughputAnnualT);
  const facilityEbitThirdParty = o.ebitPerT * p.throughputAnnualT;
  const opportunityCostPerT = o.utilisationPct >= 100 ? o.ebitPerT : 0;

  return {
    internalTransfer, incrementalCostToServe, selfStorageSaving, groupMargin,
    thirdPartyTonnes, facilityEbitThirdParty, opportunityCostPerT,
    groupMarginAfterOpportunity: groupMargin - opportunityCostPerT,
  };
}

/* ---------- sensitivity -------------------------------------------------- */
function sensitivity2D(base, xKey, xVals, yKey, yVals, metric) {
  return yVals.map(yv =>
    xVals.map(xv => {
      const p = { ...base, [xKey]: xv, [yKey]: yv };
      const t = computeTrader(p);
      return metric === 'margin' ? t.margin : t[metric];
    })
  );
}

function tornado(base, drivers) {
  const t0 = computeTrader(base);
  return drivers.map(d => {
    const lo = computeTrader({ ...base, [d.key]: base[d.key] - d.delta });
    const hi = computeTrader({ ...base, [d.key]: base[d.key] + d.delta });
    const loD = lo.margin - t0.margin;
    const hiD = hi.margin - t0.margin;
    return {
      label: d.label, unit: d.unit, delta: d.delta,
      lo: Math.min(loD, hiD), hi: Math.max(loD, hiD),
      span: Math.abs(hiD - loD),
    };
  }).sort((a, b) => b.span - a.span);
}

if (typeof module !== 'undefined') {
  module.exports = { computeTrader, computeOperator, computeIntegrated,
                     sensitivity2D, tornado, solveBreakeven, crf,
                     DAYS_PER_MONTH };
}
