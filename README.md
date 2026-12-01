# Storage Economics

A self-contained web app that prices the RB3 import arbitrage into India and
Pakistan, and the storage facility that sits underneath it.

**To use it:** double-click `index.html`. No server, no install, no network.
It is a single file, so you can email it, drop it in Teams or put it on a
share — rename it to whatever you like, it still works.

```
node build.js      rebuild index.html from the sources
node check.js      run the engine assertions
node serve.js      local preview on http://localhost:8137
```

## What it does

Two businesses off one cost stack, toggled in the header:

| View | Question it answers |
|---|---|
| **Trader P&L** | Buy FOB, carry freight/price/FX/dwell, sell ex-stock. What's the residual? |
| **Facility P&L** | Own the yard, charge for handling and storage. What tariff do I need? |

Plus an **If you own the storage facility** panel that combines them without
double-counting the internal transfer.

Jurisdiction presets for **India / Paradip** and **Pakistan / Port Qasim** swap
the whole tax, currency, financing and voyage basis in one click.

## Headline result on your numbers

Your $10/t gross spread does not survive contact with the cost stack:

| | $/t |
|---|---:|
| Ex-stock revenue, yield-adjusted | 134.09 |
| All-in cost | 146.59 |
| **Net margin** | **−12.50** |

Breakeven ex-stock is **₹14,433** against ₹13,200 today — you need about 9%
more, or FOB down to $94.70, or freight down to $10.20.

What eats it, in order: discharge and port ($7.45), cost of carry over an
89-day cash cycle ($3.23), duties ($3.34), physical loss and CV decay (~$2.3
of foregone value), storage ($1.77). Ground rent is $0.68 — the smallest
line in the storage block and the one most people quote as "the storage cost".

Two things that move it more than anything you'd tune:

- **The ₹400/t compensation cess is gone.** Abolished September 2025 when coal
  went from 5% GST to 18% with input credit unblocked. Any model still carrying
  it is understating the arb by ~$4.2/t. The 18% is now a financing cost
  (~$0.53/t over the refund lag), not a P&L cost.
- **The GST-inclusive toggle is worth $20.40/t.** If the ₹13,200 you're quoted
  is tax-paid rather than basic, margin goes from −$12.50 to −$32.90. Confirm
  the basis with your price source before anything else.

## Files

| | |
|---|---|
| `index.html` | **the built app — this is the thing you open and share** |
| `engine.js` | pure calculation, no DOM. `computeTrader` / `computeOperator` / `computeIntegrated` / `solveBreakeven` |
| `params.js` | parameter schema + jurisdiction presets |
| `ui.js` | state, input rendering, result panels, share links |
| `charts.js` | hand-rolled SVG waterfall / tornado / heatmap, bootstrap |
| `methodology.html` | the Methodology tab content |
| `template.html` | shell + CSS |
| `check.js` | engine assertions — run after any change to `engine.js` |

Edit the sources, then `node build.js`. Editing `index.html` directly gets
overwritten on the next build.

## Conventions worth knowing

**Amber dots mark unverified defaults.** Borrowed from the `verified: false`
convention in the COMMODEX project's `config/specs.yaml`. Port tariffs, plot
rents and loss factors are commercially negotiated — until you replace them
with your own quotes, treat the *sensitivities* as sound and the *absolute
margin* as indicative.

**Base unit is one B/L tonne.** Costs are per tonne loaded; revenue is scaled
by cumulative yield. Losses are netted exactly once.

**Ground rent is derived, not quoted.** `tonnes/m² = density × height × pile
shape × yard utilisation`. Skipping shape and utilisation overstates yard
capacity by ~55%, which is the error that sinks storage business cases.

**Share scenario** encodes the full input set into the URL hash, so a colleague
opens the exact case you were looking at.

## Known limits

Deterministic, single cargo, flat price over the dwell, no voyage calc behind
the freight number, no corporate tax. Duty rates need verifying against the
live CBIC notification for HS 27011920 — the 10% most tariff sites quote is the
schedule rate, not the effective notified rate. Full list in the Methodology
tab, section 9.
