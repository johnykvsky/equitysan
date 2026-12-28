# ♠ Equitysan ♥

**Equitysan** is a fast, lightweight, and cryptographically secure Texas Hold'em poker odds and equity calculator built with pure vanilla web technologies (zero heavy frameworks or runtime dependencies).

**Current version: 0.1.4** (shown in the page header).

![Equitysan on the turn: A♠ K♠ with a nut flush draw against pocket queens and two random hands, showing equity, street-by-street odds, outs and pot odds](screenshot.png)

---

## 📋 Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [How to Use](#how-to-use)
- [Understanding the Metrics & Results](#understanding-the-metrics--results)
- [Why 50,000 Plays? (Mathematical & Technical Rationale)](#why-50000-plays-mathematical--technical-rationale)
- [Under the Hood: Hand Evaluator & Randomness](#under-the-hood-hand-evaluator--randomness)
- [Project Structure](#project-structure)
- [Running Locally](#running-locally)
- [Versioning](#versioning)
- [Share Link Format (for AI / Table Photos)](#share-link-format-for-ai--table-photos)

---

## 🌟 Overview

This application calculates real-time winning odds, tie probabilities, and total equity for Texas Hold'em poker hands using **Monte Carlo simulation**. It simulates full hand runouts against configurable opponents (from 2-player Heads-Up to 10-player Full Ring), can mimic physical table rules like **burning cards**, and tracks how your chances change across streets (**Pre-Flop**, **Pre-Turn / Flop**, **Pre-River / Turn**, and **River Showdown**).

---

## ✨ Key Features

1. **Two-Step Visual Card Picker**:
   - **Step 1**: Click the suit / color icon (♠ Spades, ♥ Hearts, ♦ Diamonds, ♣ Clubs).
   - **Step 2**: Click the card rank (`A`, `K`, `Q`, `J`, `10` down to `2`).
   - Cards already dealt or in play elsewhere are automatically disabled to prevent duplicate deals.
   - The modal closes immediately upon card selection, leaving you free to select any other card slot at your own pace.

2. **Street-by-Street Equity & Changes**:
   - **Pre-Flop Equity**: Baseline equity for your 2 hole cards against opponents.
   - **Pre-Turn (Flop Dealt)**: Updated equity after the 3 Flop cards are known, displaying your current made hand and the **change** in equity (e.g., `+14.5%` or `-8.2%`) compared to Pre-Flop.
   - **Pre-River (Turn Dealt)**: Updated equity after the 4th community card is known, displaying the change compared to the Flop.
   - **River (Showdown)**: Final showdown outcome and hand evaluation.
   - Every street uses the same number of trials (or exact enumeration where possible), so the changes reflect the cards, not sampling noise from mismatched runs.
   - The timeline shows the same **equity** figure as the main panel (win % plus your share of split pots).

3. **Configurable Player Count & Optional Hand-Picking**:
   - Set table size from **2 to 10 players**.
   - Opponents can be left as **Random / Unknown Hands** (default) or you can click on any opponent seat to assign specific hole cards.
   - **⇄ Make Hero**: swap hands with any opponent whose cards are set, to see the same hand from their seat.

4. **Burn Cards (Realism Toggle)**:
   - Mirrors casino deal order by discarding (burning) 1 card before the Flop, 1 before the Turn, and 1 before the River (enabled by default with a toggle).
   - Burning does **not** change any probability: a burned card is just another unseen card, so results are statistically identical with the toggle on or off (the test suite checks this). It is there for realism only.

5. **Cryptographically Secure Randomness**:
   - Uses `crypto.getRandomValues()` paired with an unbiased **Fisher-Yates shuffle** (using rejection sampling to eliminate modulo bias).

6. **Outs & Drawing Odds Detection**:
   - Automatically identifies major draws on the Flop and Turn: Flush Draws (and Nut Flush Draws), Open-Ended Straight Draws (OESD), Double Gutshots, Gutshots, Overcards, and Set Outs.
   - Counts only real outs: cards that improve **your** hand relative to the board. Cards that merely pair or complete the board (helping every player equally) are not counted, and draws that sit entirely on the board are not credited to you.
   - Pairing a hole card counts only when it makes top pair (overcard outs), on paired boards too; a card that puts a straight on the board still counts when your hole cards make a higher straight.
   - Cards you have assigned to opponents are treated as dead, so they never count as outs.
   - Calculates the exact number of outs, the probability of hitting on the next street, and the probability of hitting by the River.

7. **Pot Odds & Call / Fold Decision Advisor**:
   - Enter the current **Pot Size** (including the bet you face) and **Bet to Call** amounts.
   - Instantly calculates Pot Odds ratio (e.g. `4:1`), Required Equity %, and Net Expected Value (EV).
   - Provides a clear 🟢 **+EV Call** or 🔴 **-EV Fold** recommendation badge (including when you are drawing dead at 0% equity), or **Break-even** when the EV rounds to $0.00.
   - **Close Call (±x%)**: with a Monte Carlo result, Hero's equity is shown with its margin of error (e.g. `31.2% ±0.4%`). When the required equity lies inside that margin, the simulation cannot tell a call from a fold, so the badge says so instead of guessing. Exact results never get this badge.
   - Formulas: Pot Odds = `pot : call`, Required Equity = `call / (pot + call)`, EV of calling = `equity × (pot + call) − call`. Equity counts split pots as your share of the pot.
   - While a new result is being calculated the badge reads **Calculating...**, so it never advises on the previous hand.

8. **Exact Enumeration on Flop, Turn & River**:
   - Switches from Monte Carlo simulation to **100.00% exact combinatorial calculation** whenever the remaining runouts can be enumerated cheaply: on the Flop, Turn or River when every opponent's hand is known, and on the Flop, Turn or River heads-up against one random (or half-known) hand. The heads-up Flop is the largest case: 1,081 runouts × 990 opponent holdings = 1,070,190 showdowns, about half a second in the background worker.
   - Displays an `Exact Math` indicator and the exact number of runouts evaluated.

9. **Shareable Hand URLs**:
   - Encodes table setups into the URL hash (`#hero=...&board=...&opp0=...&p=...&ex=...&pot=...&call=...`).
   - One-click **📋 Share Hand** button copies the exact hand link to your clipboard with a confirmation toast.
   - The link keeps every card at the table: your hand, the board and each opponent seat (including half-filled hands), plus the player count. Seats without cards stay random.
   - Opening or editing a link replaces the whole table. Anything unusable is ignored and listed in a warning: unreadable, duplicate or surplus cards, cards for seats beyond the player count, and invalid settings (e.g. `p=12` or `pot=1,000`).

10. **Hand Probability Distribution**:
   - Breakdown of Hero's probability of finishing with each hand type: Straight Flush (Royal Flush included), Four of a Kind, Full House, Flush, Straight, Three of a Kind, Two Pair, One Pair, or High Card.

11. **Zero Heavy Dependencies**:
    - Built entirely with vanilla HTML5, modern CSS3, and ES6+ JavaScript. No Angular, React, Vue, or heavy node modules required.

12. **Exclude Streets ("What Was It Before?")**:
    - Tick **Exclude** under the River, Turn or Flop to recalculate as if that street had not been dealt, without removing the cards from the table.
    - Streets come off in reverse deal order (River, then Turn, then Flop), exactly as if you had removed the cards yourself.

13. **Dual Theme Support (Dark & Light Mode)**:
    - One-click theme toggle in the topbar with automatic persistence via `localStorage`. On the site the shared toolkit (`../assets/toolkit`) runs it; without the toolkit a built-in Dark / Light toggle takes over.
    - **Dark Theme (Default)**: Authentic casino emerald green felt table, dark `#18202c` card panels, deep felt-green simulation button, and gold accents.
    - **Light Theme**: Modern tournament ice-slate blue felt table, crisp white panels, vibrant royal blue simulation button, and high-contrast slate typography.

---

## 🎮 How to Use

1. **Select Table Size**:
   - Choose total players (2 to 10) from the **Players** dropdown.
2. **Pick Your Hole Cards (Hero)**:
   - Click **Card 1** under "Your Hand".
   - Select the suit (color/icon), then select the rank.
   - Repeat for **Card 2**.
   - Equitysan will immediately calculate and display your **Pre-Flop Equity**.
3. **(Optional) Pick Community Cards**:
   - Click on the **Flop 1, 2, 3**, **Turn**, or **River** slots to add board cards.
   - Every card you place on the board counts, even on an unfinished street (e.g. only 2 Flop cards). The status then reads `(unfinished street)` and the timeline fills in once the street is complete.
   - The street progression panel updates in real-time with `+/-` changes, and the **Draws & Outs** panel displays your outs and hit percentages.
4. **(Optional) Use Pot Odds Advisor**:
   - Input the **Pot Size** and **Bet to Call** amounts to see if calling is mathematically profitable (+EV) or unprofitable (-EV).
5. **(Optional) Pick Opponent Cards**:
   - By default, opponents hold random unknown cards. Click any opponent's card slot to assign specific cards if you want to test against known holdings (e.g., `AA` vs `KK`).
   - Once an opponent has both cards, click **⇄ Make Hero** on that seat to swap hands: the opponent's cards become yours and your cards go to that seat, so you can see the hand from their side.
6. **(Optional) Exclude Streets**:
   - Tick **Exclude** under the River, Turn or Flop to calculate as if that street had not been dealt yet. The cards stay on the table (dimmed) and go back into the deck for the calculation.
   - Streets come off in reverse deal order: exclude the River first, then the Turn, then the Flop (a street with no cards can be skipped). Excluding a street also excludes every later street. The exclusion is saved in the share link (`ex=river|turn|flop`).
7. **(Optional) Share Hand**:
   - Click **📋 Share Hand** to copy a direct URL to this exact hand scenario.
8. **Toggle Theme**:
   - Click the **Theme** button in the topbar at any time to switch themes. Your preference is automatically saved.
9. **Reset Table**:
   - Click **↺ Reset Table** at any time to clear all cards, exclusions and inputs.

---

## 📊 Understanding the Metrics & Results

### Equity vs. Win % vs. Tie %
* **Win %**: The percentage of simulated runouts where your hand was strictly better than all other active players.
* **Tie %**: The percentage of simulated runouts where your hand tied for the best score (split pot).
* **Loss %**: The percentage of simulated runouts where at least one opponent had a higher hand.
* **Equity %**: Your expected share of the pot:

  ```text
  Equity = Win % + (Tie % / Number of Tied Players)
  ```

### Street Progression Deltas
* **Green (`+X.X%`)**: Your equity increased on this street (e.g., you flopped a set, two pair, or a strong draw).
* **Red (`-X.X%`)**: Your equity decreased (e.g., the board ran out coordinated cards that favor opponent ranges).
* **Neutral**: Baseline pre-flop equity or no significant change.

---

## 🎯 Why 50,000 Plays? (Mathematical & Technical Rationale)

Whenever every remaining runout can be counted in about half a second, Equitysan does that instead (see *Exact Enumeration* above). Everything else, such as pre-flop or any table with two or more random hands, uses a Monte Carlo simulation of **50,000 plays**. Exact math is out of reach there: the Flop against two random hands is already ~480 million showdowns, and pre-flop against one random hand ~1.7 billion.

### 1. Statistical Precision & Confidence Intervals
The **Standard Error (SE)** of an equity estimated from `N` plays is:

```text
SE = sqrt(p * (1 - p) / N)
```

The maximum variance occurs when `p = 0.5` (a 50/50 coin flip):

```text
SE_max = sqrt((0.5 * 0.5) / 50000) ≈ 0.00224 (≈ 0.22%)
Margin of Error (95%, Z ≈ 1.96) = ± 1.96 * 0.22% ≈ ± 0.44%
```

* **At 50,000 plays**: the equity is within **±0.44%** of the true value in 95 out of 100 runs (5,000 plays would give ±1.4%).
* The app computes the margin of each result from its own data (the variance of Hero's pot share, so split pots count correctly) and shows it in the results badge, e.g. `50,000 Trials (±0.4%)`.
* The pot odds advisor uses that margin: a decision closer to break-even than the margin is shown as a **Close Call** rather than a confident call or fold.

### 2. Diminishing Returns of Higher Iterations
Halving the margin needs 4× the plays (200,000 plays for ±0.22%, about 1 second per calculation). Below ±0.5% the remaining uncertainty is smaller than the rounding of most pot-odds decisions, and the Close Call badge covers the rest.

### 3. Real-Time Performance & Responsiveness
* A 50,000-play run takes about **120 ms heads-up and 360 ms with 10 players**. Each play shuffles only the cards it deals (a partial Fisher-Yates shuffle, just as random as a full one), and random numbers are drawn from `crypto.getRandomValues()` in batches of 4,096.
* Each card change runs the current street plus up to three earlier-street baselines for the timeline. All of it runs in a Web Worker, current street first, so the page never freezes and the main numbers appear first. If you change cards mid-calculation, the outdated calculation is stopped and its results are discarded.
* Without a Web Worker (opening `index.html` straight from disk in some browsers) the calculation runs on the page itself, which can pause it for a second or two on a large table.

---

## 🔍 Under the Hood: Hand Evaluator & Randomness

### Strict Hand Evaluation
Unlike naive calculators (which often suffer from kicker misidentification or overflow bugs):
- **Full Kicker Resolution**: Correctly tracks all 5 cards in every made hand. Lower pairs with high kickers (e.g., Pair of 2s with Ace kicker) never beat higher pairs (e.g., Pair of 10s).
- **Two Pair & Full House Accuracy**: Reliably distinguishes between top pair, bottom pair, trips, and kickers regardless of card sorting order.
- **Bitwise Scoring**: Compares hands using 24-bit comparable integer scores:

  ```text
  Score = (Category << 20) | (K1 << 16) | (K2 << 12) | (K3 << 8) | (K4 << 4) | K5
  ```

### Cryptographic Shuffling
- Uses `crypto.getRandomValues()` instead of standard pseudo-random `Math.random()`.
- Implements rejection sampling to eliminate modulo bias during Fisher-Yates array swaps.
- Fetches crypto-random values in batches of 4,096 for speed; the values are exactly as random, and the test suite checks uniformity with chi-square tests.

---

## 📁 Project Structure

```
├── index.html          # Page layout, poker felt table, modals and <template>s for repeated markup
├── README.md           # Documentation & mathematical background
├── screenshot.png      # App screenshot used in this README
├── css/
│   └── style.css       # Poker table styling, responsive cards, suit colors, utility classes
├── js/
│   ├── version.js      # App version (single source of truth, shown in the page header)
│   ├── cards.js        # Card definitions & ID helpers (52 cards, two-color deck: ♠♣ black, ♥♦ red)
│   ├── evaluator.js    # 7-card poker hand evaluation engine
│   ├── outs.js         # Draws detection (Flush/Straight draws, Overcards, Set outs) & outs odds
│   ├── random.js       # Cryptographically secure RNG & Fisher-Yates shuffle
│   ├── simulator.js    # Monte Carlo simulation & exact enumeration engine
│   ├── slots.js        # Card slot IDs (hero-0, flop-2, opp-3-1 ...): parsing, labels, get/set
│   ├── tableLogic.js   # DOM-free logic: board assembly, street exclusions, hero swap, simulation planning, share links, pot odds
│   ├── simController.js # Runs simulation jobs in the Web Worker (or main thread); drops stale results
│   ├── worker.js       # Web Worker entry point
│   ├── ui/
│   │   ├── templates.js     # Clones the <template>s from index.html
│   │   ├── tableView.js     # Card slots and opponent seats
│   │   ├── cardPicker.js    # Two-step card picker modal
│   │   ├── resultsPanel.js  # Equity, hand distribution, status/progress, street timeline
│   │   ├── outsPanel.js     # Draws & outs panel
│   │   ├── potOddsPanel.js  # Pot odds & call/fold advisor
│   │   ├── shareDialog.js   # Share Hand modal & clipboard copy
│   │   ├── theme.js         # Built-in theme toggle when the site toolkit is absent
│   │   └── toast.js         # Toast notifications
│   └── app.js          # Application controller: state, wiring, URL hash sync
└── test/
    ├── index.html           # In-browser dashboard: runs the same test files as Node
    ├── helpers.js           # TestSuite, assertions and card parsing (Node & browser)
    ├── evaluator.test.js    # Hand categories, kickers, disambiguation & 7-card combinations
    ├── outs.test.js         # Draw recognition (Flush, OESD, Gutshots, Sets, Overcards)
    ├── simulator.test.js    # Exact math & Monte Carlo accuracy vs a brute-force reference
    ├── tableLogic.test.js   # Board assembly, exclusions, hero swap, card slots, share links, pot odds, RNG
    ├── simController.test.js # Worker lifecycle, stale results, cancellation, fallback
    ├── scripts.test.js      # Loads the page & worker scripts as a browser does (Node only)
    ├── ui/                  # Browser UI checks in headless Firefox (node test/ui/run.mjs)
    └── run-all.js           # Runs every suite
```

Scripts are plain (non-module) files loaded by `<script>` tags in dependency order, so the app also works when `index.html` is opened directly from disk. In the browser they share one global scope; `test/scripts.test.js` loads them the same way to catch clashing declarations.

---

## 🚀 Running Locally

No installation or build step is required. You can run Equitysan in any modern web browser.

Serving the folder over HTTP (e.g. `python3 -m http.server`) lets calculations run in a Web Worker. Opened directly as a `file://` page, browsers may block the worker; Equitysan then falls back to calculating on the main thread.

---

## 🏷️ Versioning

Equitysan uses [semantic versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`). The current version is **0.1.4**.

- The version is defined once, in [`js/version.js`](js/version.js) (`APP_VERSION`), and shown as a badge in the page header.
- Bump **PATCH** for bug fixes (`0.1.1` → `0.1.2`), **MINOR** for new features (`0.1.1` → `0.2.0`), and **MAJOR** for breaking changes, such as share links that no longer load.
- Update the "Current version" line at the top of this README along with `js/version.js`.

---

## 🧪 Running Unit Tests

The test suite covers 416 test cases across modular test files in the `test/` directory, including edge cases where naive poker calculators typically fail. You can run them in multiple ways:

### 1. In Any Web Browser (Zero Installation / No Node.js Required)
- Simply open [**`test/index.html`**](test/index.html) in your browser.
- Features an interactive dashboard displaying live pass/fail badges, execution time, and individual test assertions grouped by section, with a button per suite.
- It loads the very same test files that Node runs, so both always run the same tests: everything except the `Browser Scripts` suite, which needs Node's `fs` and `vm` modules.

### 2. From the Terminal with Node.js
```bash
# Run all 416 tests:
node test/run-all.js

# Run individual test suites:
node test/evaluator.test.js      # 44 tests: Hand hierarchy, kicker disambiguation, 7-card boards
node test/outs.test.js           # 59 tests: Flush/straight draws, overcards, outs probabilities
node test/simulator.test.js      # 74 tests: Exact math, split pots, margin of error & Monte Carlo accuracy
node test/tableLogic.test.js     # 170 tests: Board assembly, exclusions, hero swap, card slots, share links, pot odds, RNG uniformity
node test/simController.test.js  # 33 tests: Worker lifecycle, stale results, cancellation, fallback
node test/scripts.test.js        # 36 tests: Page & worker scripts in a shared global scope
```

### 3. With Alternative Modern JavaScript Runtimes
If you use alternative runtimes like Bun or Deno:
```bash
# Bun:
bun test/run-all.js

# Deno:
deno run --allow-read test/run-all.js
```

### 4. Browser UI Checks (Headless Firefox)
```bash
node test/ui/run.mjs
```
The suites above test the engine and logic but never open the page. These checks serve the repository locally and drive the real `index.html` in headless Firefox: card picking, shared links, the street timeline, outs and pot-odds panels, excluding streets, Make Hero, the share popup, reset, URL hash changes, the theme toggle, page reloads, keyboard access and phone width. They run once with the Web Worker and once with the main-thread fallback, then confirm every suite on `test/index.html` passes, and fail on any JavaScript error in the console.

- Needs Node.js 22+ and Firefox (on `PATH`, or set `FIREFOX=/path/to/firefox`); no npm packages.
- Takes a few seconds. Not part of `run-all.js`, which needs nothing but Node: run it after changing `index.html`, `js/ui/` or `js/app.js`, and before a release.

---

### Test Suites Included:
1. **Hand Evaluator Categories & Hierarchy** (`test/evaluator.test.js`): Verifies all 9 poker categories from High Card to Royal Flush and Steel Wheel (A-2-3-4-5 straight flush).
2. **Kickers & Edge Cases** (`test/evaluator.test.js`): Validates kicker disambiguation (e.g. Pair of 10s beating Pair of 2s with Ace kicker; KK22 with Ace kicker vs AAQQ; Threes full of Twos vs Twos full of Aces; same 4 flush cards with 5th card kicker).
3. **7-Card Combination Resolution** (`test/evaluator.test.js`): Tests 3 pairs on board, two 3-of-a-kinds, 6-card flushes, 6-card straights, and counterfeited pocket pairs.
4. **Outs & Draw Detection** (`test/outs.test.js`): Tests Flush draws, Nut Flush draws, OESD (8 outs), Gutshots (4 outs), Double Gutshots (8 outs), Overcards (3 & 6 outs), Set mining (2 outs), and street hit odds.
5. **Exact Combinatorial Enumeration** (`test/simulator.test.js`): Tests exact runouts (flop with known hands, 44 combinations on turn, 45,540 showdowns on the turn vs a random hand, 990 combinations on river) against an independent brute-force reference, plus multi-way split pots (1/N equity shares).
6. **Monte Carlo Simulation Accuracy** (`test/simulator.test.js`): Validates Heads-Up AA vs KK (exact 82.36% win rate), 10-player Full Ring AA (~31-32%), AKs vs QQ coin flips, burn cards toggle consistency, and agreement with exact brute-force equity within 4 standard errors.
7. **Table Logic & Randomness** (`test/tableLogic.test.js`): Unfinished streets, street exclusions (order rules and checkbox states), hero/opponent swap, simulation planning, card slot IDs, share-link round trips for every player count and seat layout (half-filled hands, no Hero cards), duplicate and extra-seat rejection, pot odds (including drawing dead), chi-square uniformity of the RNG and shuffle, and the app version format.
8. **Simulation Controller** (`test/simController.test.js`): With a fake worker: results from outdated runs are dropped, busy workers are replaced, cancellation, worker crashes fall back to the main thread.
9. **Browser Script Loading** (`test/scripts.test.js`): Loads the page's and the worker's scripts into one shared global scope (as browsers do) to catch load-order and redeclaration errors, runs the worker message protocol, and checks every test file is wired into `run-all.js` and the dashboard.

---

## 🔗 Share Link Format (for AI / Table Photos)

A whole table fits in the URL hash, so anyone can take a photo of the table, send it to an AI with *"use this app to calculate equity"*, and get back a link that opens the hand ready to calculate:

```
https://<app address>/#hero=As,Kd&board=9s,7c,2d,10h&opp0=Qh,Qc&p=4&pot=100&call=25
```

- **Cards**: rank `2`–`9`, `10` (or `T`), `J`, `Q`, `K`, `A` + suit `s`, `h`, `d`, `c` (e.g. `As`, `10h`).
- `hero`: your two cards. `board`: up to 5 cards in order flop, flop, flop, turn, river.
- `opp0`, `opp1`, …: known opponent cards (optional; leave out unknown hands).
- `p`: players at the table, 2–10 (default 6). `pot` / `call`: pot size including the bet, and the bet to call (optional).
- `ex=flop|turn|river`: ignore that street and every later one (optional).
- Write amounts as plain numbers (`1000`, not `1,000` or `$1000`).

The same format is shown at the bottom of the page.
