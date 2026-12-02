# Nonogram solver

Exact line DP + propagation + probing + DFS nonogram solver, written for
make.fun's "Build the best nonogram solver, 2 December 2026" bounty.

## Run

`node main.ts` (Node 22, no dependencies). It reads each puzzle from
`/input/<id>/puzzle.txt` and writes `/output/<id>/solution.txt`
(`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the paths).

## How it works

- Exact line solver: forward/backward placement DP over each row and column.
- Propagation: line solving iterated until no cell changes.
- Probing: trial assignments that force a contradiction decide cells.
- DFS: backtracking search over the remaining undecided cells.
- Deterministic: budgets are counted in line solves, never the clock.

Practice set: 600,000 points (6/10 puzzles), 4.4 s for the whole set.

## License

MIT — see LICENSE.
