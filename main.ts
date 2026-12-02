// Nonogram solver: exact line DP + propagation + probing + DFS.
// Plain JavaScript (no TypeScript-only syntax) so Node 22 runs it as-is.
// Deterministic: budgets are counted in line solves, never the clock.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const U = 0, F = 1, E = 2;

// ---------- exact line solver (forward/backward placement DP) ----------
export function makeLineSolver(maxL, maxK) {
  const fwd = new Uint8Array((maxK + 1) * (maxL + 1));
  const bwd = new Uint8Array((maxK + 1) * (maxL + 2));
  const eb = new Int32Array(maxL + 1);
  const fb = new Int32Array(maxL + 1);
  const canE = new Uint8Array(maxL);
  const fm = new Int32Array(maxL + 1);
  // line: cells (U/F/E) length L; clue: block lengths; out: decided cells.
  // Returns false when no placement fits the known cells.
  return function solveLine(line, clue, out) {
    const L = line.length, k = clue.length;
    const W1 = L + 1, W2 = L + 2;
    fwd.fill(0);
    bwd.fill(0);
    eb[0] = 0; fb[0] = 0;
    for (let i = 0; i < L; i++) {
      eb[i + 1] = eb[i] + (line[i] === E ? 1 : 0);
      fb[i + 1] = fb[i] + (line[i] === F ? 1 : 0);
    }
    for (let i = 0; i <= L; i++) fwd[i] = fb[i] === 0 ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      for (let i = 1; i <= L; i++) {
        let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== F;
        const s = i - len;
        if (!ok && s >= 0 && eb[i] - eb[s] === 0) {
          if (j === 1) ok = fwd[s] === 1;
          else ok = s >= 1 && line[s - 1] !== F && fwd[(j - 1) * W1 + s - 1] === 1;
        }
        fwd[j * W1 + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W1 + L] !== 1) return false;
    for (let i = 0; i <= L; i++) bwd[k * W2 + i] = fb[L] - fb[i] === 0 ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== F && bwd[j * W2 + i + 1] === 1;
        const e = i + len;
        if (!ok && e <= L && eb[e] - eb[i] === 0) {
          if (j === k - 1) ok = bwd[k * W2 + e] === 1;
          else ok = e < L && line[e] !== F && bwd[(j + 1) * W2 + e + 1] === 1;
        }
        bwd[j * W2 + i] = ok ? 1 : 0;
      }
    }
    canE.fill(0, 0, L);
    for (let c = 0; c < L; c++) {
      if (line[c] === F) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) { canE[c] = 1; break; }
      }
    }
    fm.fill(0, 0, L + 1);
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      for (let s = 0; s + len <= L; s++) {
        if (eb[s + len] - eb[s] !== 0) continue;
        const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== F && fwd[j * W1 + s - 1] === 1;
        if (!left) continue;
        const e2 = s + len;
        const right = j === k - 1 ? bwd[k * W2 + e2] === 1 : e2 < L && line[e2] !== F && bwd[(j + 1) * W2 + e2 + 1] === 1;
        if (!right) continue;
        fm[s]++; fm[e2]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fm[c];
      const f = run > 0, e = canE[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? U : f ? F : E;
    }
    return true;
  };
}

// ---------- puzzle ----------
export function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [W, H] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + H).map(clue);
  const cols = lines.slice(1 + H, 1 + H + W).map(clue);
  return { W, H, rows, cols };
}

export function lineClueOf(cells) {
  const out = [];
  let run = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === F) run++;
    else if (run > 0) { out.push(run); run = 0; }
  }
  if (run > 0) out.push(run);
  return out;
}

function sameClue(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// Verify a fully-determined grid against every clue.
export function verifyGrid(p, g) {
  const { W, H, rows, cols } = p;
  const line = new Int8Array(Math.max(W, H));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) line[x] = g[y * W + x];
    if (!sameClue(lineClueOf(line.subarray(0, W)), rows[y])) return false;
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) line[y] = g[y * W + x];
    if (!sameClue(lineClueOf(line.subarray(0, H)), cols[x])) return false;
  }
  return true;
}

// ---------- per-puzzle solver with shared scratch buffers ----------
export function makeSolver(p) {
  const { W, H, rows, cols } = p;
  const maxL = Math.max(W, H);
  let maxK = 0;
  for (const c of rows) maxK = Math.max(maxK, c.length);
  for (const c of cols) maxK = Math.max(maxK, c.length);
  const ls = makeLineSolver(maxL, maxK);
  const rd = new Uint8Array(H), cd = new Uint8Array(W);
  const rb = new Int8Array(W), ro = new Int8Array(W);
  const cb = new Int8Array(H), co = new Int8Array(H);

  // B: {w, lim} work counter. seed: cell whose row+col start dirty (-1 = all).
  // Returns 0 solved, 1 stuck, 2 contradiction, 3 over budget.
  function propagate(g, B, seed) {
    if (seed === undefined || seed < 0) { rd.fill(1); cd.fill(1); }
    else { rd.fill(0); cd.fill(0); rd[(seed / W) | 0] = 1; cd[seed % W] = 1; }
    let more = true;
    while (more) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rd[y]) continue;
        rd[y] = 0;
        let unk = 0;
        for (let x = 0; x < W; x++) { const v = g[y * W + x]; rb[x] = v; if (v === U) unk++; }
        if (!unk) continue;
        if (++B.w > B.lim) return 3;
        if (!ls(rb, rows[y], ro)) return 2;
        for (let x = 0; x < W; x++) if (ro[x] !== rb[x]) { g[y * W + x] = ro[x]; cd[x] = 1; more = true; }
      }
      for (let x = 0; x < W; x++) {
        if (!cd[x]) continue;
        cd[x] = 0;
        let unk = 0;
        for (let y = 0; y < H; y++) { const v = g[y * W + x]; cb[y] = v; if (v === U) unk++; }
        if (!unk) continue;
        if (++B.w > B.lim) return 3;
        if (!ls(cb, cols[x], co)) return 2;
        for (let y = 0; y < H; y++) if (co[y] !== cb[y]) { g[y * W + x] = co[y]; rd[y] = 1; more = true; }
      }
    }
    for (let i = 0; i < g.length; i++) if (g[i] === U) return 1;
    return verifyGrid(p, g) ? 0 : 2;
  }

  function trial(g, cell, value, B) {
    const h = g.slice();
    h[cell] = value;
    return { grid: h, status: propagate(h, B, cell) };
  }

  // Probing. Mutates g. Returns 0 solved, 1 stuck, 2 contradiction, 3 over budget.
  function probe(g, B) {
    let st = propagate(g, B, -1);
    if (st !== 1) return st;
    const N = g.length;
    for (let moved = true; moved;) {
      moved = false;
      for (let cell = 0; cell < N; cell++) {
        if (g[cell] !== U) continue;
        const a = trial(g, cell, F, B);
        if (a.status === 0) { g.set(a.grid); return 0; }
        if (B.w > B.lim) return 3;
        const b = trial(g, cell, E, B);
        if (b.status === 0) { g.set(b.grid); return 0; }
        if (B.w > B.lim) return 3;
        if (a.status === 2 && b.status === 2) return 2;
        if (a.status === 2) { g.set(b.grid); moved = true; continue; }
        if (b.status === 2) { g.set(a.grid); moved = true; continue; }
        let changed = false;
        for (let i = 0; i < N; i++) {
          if (g[i] === U && a.grid[i] !== U && a.grid[i] === b.grid[i]) { g[i] = a.grid[i]; changed = true; }
        }
        if (changed) {
          st = propagate(g, B, -1);
          if (st !== 1) return st;
          moved = true;
        }
      }
    }
    return 1;
  }

  // Branch cell: first unknown cell of the row/column with the fewest unknowns.
  function branchCell(g) {
    let best = -1, bestN = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0, first = -1;
      for (let x = 0; x < W; x++) if (g[y * W + x] === U) { n++; if (first < 0) first = y * W + x; }
      if (n > 0 && n < bestN) { bestN = n; best = first; }
    }
    for (let x = 0; x < W; x++) {
      let n = 0, first = -1;
      for (let y = 0; y < H; y++) if (g[y * W + x] === U) { n++; if (first < 0) first = y * W + x; }
      if (n > 0 && n < bestN) { bestN = n; best = first; }
    }
    return best;
  }

  // Iterative DFS with propagation at every node. Returns solved grid or null.
  function search(root, B, firstVal) {
    let g = root.slice();
    const decisions = [];
    let seed = -1;
    while (true) {
      const st = propagate(g, B, seed);
      if (st === 0) return g;
      if (st === 3) return null;
      if (st === 2) {
        let ok = false;
        while (decisions.length) {
          const d = decisions.pop();
          if (d.tried === 0) {
            g = d.grid.slice();
            g[d.cell] = d.vals[1];
            seed = d.cell;
            d.tried = 1;
            decisions.push(d);
            ok = true;
            break;
          }
        }
        if (!ok) return null;
        continue;
      }
      const cell = branchCell(g);
      const vals = firstVal === E ? [E, F] : [F, E];
      decisions.push({ cell, grid: g.slice(), vals, tried: 0 });
      g[cell] = vals[0];
      seed = cell;
    }
  }

  // Solve one puzzle within B (work budget). Returns {grid, solved}.
  function solve(B, useProbe) {
    const total = rows.flat().reduce((a, b) => a + b, 0);
    const firstVal = total * 2 >= W * H ? F : E;
    const g = new Int8Array(W * H);
    if (useProbe) {
      const st = probe(g, B);
      if (st === 0) return { grid: g, solved: true };
      if (st === 3 || st === 2) return { grid: g, solved: false };
    } else {
      const st = propagate(g, B, -1);
      if (st === 0) return { grid: g, solved: true };
      if (st === 3 || st === 2) return { grid: g, solved: false };
    }
    const sol = search(g, B, firstVal);
    if (sol) return { grid: sol, solved: true };
    return { grid: g, solved: false };
  }

  return { propagate, probe, search, solve, ls };
}

function gridText(p, g) {
  const out = [];
  for (let y = 0; y < p.H; y++) {
    let row = '';
    for (let x = 0; x < p.W; x++) row += g[y * p.W + x] === F ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

// ---------- driver (runs only when executed directly) ----------
function countU(g) {
  let n = 0;
  for (let i = 0; i < g.length; i++) if (g[i] === U) n++;
  return n;
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(I).sort();
  const puzzles = ids.map((id) => {
    const p = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
    return { id, p, area: p.W * p.H };
  });
  puzzles.sort((a, b) => a.area - b.area);
  // Work budget (line solves). Phased: probe everything first — probing
  // cleanly separates easy puzzles (a few dozen unknowns left) from hard
  // ones (~1700 left). DFS the easy ones cheaply, then spend the remaining
  // budget on one hard medium. Global cap keeps the run well inside the
  // 60 s wall even on a slower machine.
  const GLOBAL = { w: 0, lim: 850000 };
  const PROBE_CAP = 100000;
  const state = [];
  for (const { id, p, area } of puzzles) {
    const s = makeSolver(p);
    const g = new Int8Array(p.W * p.H);
    let solved = false;
    if (GLOBAL.w < GLOBAL.lim) {
      const saved = GLOBAL.lim;
      if (area <= 2500) {
        GLOBAL.lim = Math.min(GLOBAL.lim, GLOBAL.w + PROBE_CAP);
        solved = s.probe(g, GLOBAL) === 0;
      } else {
        GLOBAL.lim = Math.min(GLOBAL.lim, GLOBAL.w + 5000);
        solved = s.propagate(g, GLOBAL, -1) === 0;
      }
      GLOBAL.lim = saved;
    }
    state.push({ id, p, area, s, g, solved, unk: solved ? 0 : countU(g) });
  }
  const firstValOf = (p) => {
    const total = p.rows.flat().reduce((a, b) => a + b, 0);
    return total * 2 >= p.W * p.H ? F : E;
  };
  const runDFS = (st, cap) => {
    if (st.solved || GLOBAL.w >= GLOBAL.lim) return;
    const B = { w: 0, lim: Math.min(cap, GLOBAL.lim - GLOBAL.w) };
    if (B.lim <= 0) return;
    const sol = st.s.search(st.g, B, firstValOf(st.p));
    GLOBAL.w += B.w;
    if (sol) { st.g.set(sol); st.solved = true; }
  };
  // Phase 2: easy puzzles (few unknowns after probe) — cheap DFS.
  for (const st of state) if (!st.solved && st.unk <= 300) runDFS(st, 650000);
  // Phase 3: one hard medium gets the remaining budget.
  for (const st of state) {
    if (!st.solved && st.area <= 2500) { runDFS(st, GLOBAL.lim - GLOBAL.w); break; }
  }
  // Phase 4: big puzzles get a small lottery ticket from whatever is left.
  for (const st of state) if (!st.solved && st.area > 2500) runDFS(st, 15000);
  for (const st of state) {
    mkdirSync(join(O, st.id), { recursive: true });
    writeFileSync(join(O, st.id, 'solution.txt'), gridText(st.p, st.g));
  }
}

if (process.argv[1] && process.argv[1].endsWith('main.ts')) main();
