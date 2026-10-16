# Native benchmark engine (`bmssp-bench`)

A C++20 port of the benchmark path — graph generator, binary-heap Dijkstra,
BMSSP (FindPivots, BaseCase, the Lemma 3.3 `BlockQueue`, Assumption 2.1 path
keys) and the operation-count model — for graph sizes the browser engine
cannot reach (10M+ vertices).

It is a faithful port, not a re-implementation: for the same parameters it
generates the same graph and reproduces the TypeScript engine's distances and
**every op count exactly**. `native/test/parity.test.ts` checks this whenever
the binary is built (it runs with `npm test`, and is skipped otherwise).

## Build

Needs CMake ≥ 3.20 and a C++20 compiler. On Windows, WinLibs GCC works:

```bash
winget install BrechtSanders.WinLibs.POSIX.UCRT
npm run native:build
```

The result is a self-contained `native/build/bmssp-bench.exe` (statically
linked). With another toolchain, configure with your own generator:
`cmake -S native -B native/build -DCMAKE_BUILD_TYPE=Release && cmake --build native/build`.

## Run a sweep

```bash
native/build/bmssp-bench sweep --min 1048576 --max 33554432 --out native-sweep.json
```

| option | default | meaning |
|---|---|---|
| `--min`, `--max`, `--per-doubling` | 1024, 1048576, 1 | geometric size grid (or `--sizes a,b,c`) |
| `--density` | 3 | edges per vertex |
| `--seeds`, `--warmup`, `--repeats` | 3, 1, 3 | graphs per size, untimed runs, timed runs (median) |
| `--big-threshold` | 4194304 | sizes ≥ this run 1 graph × 1 timed run, no warmup |
| `--weight-min`, `--weight-max`, `--sparsity` | 1, 24, 0.45 | generator settings, as in the studio |
| `--fixed-k`, `--fixed-t` | — | also run BMSSP with fixed k, t |
| `--out` | `bmssp-native-benchmark.json` | rewritten after every graph, so partial runs survive |

BMSSP always also runs with the paper's k = ⌊log^{1/3} n⌋, t = ⌊log^{2/3} n⌋.

Open the **Benchmark** screen and use **Import JSON…** to chart the file: the
app runs the same aggregation, ratio and crossover fit as for in-browser runs.

## Memory and time

Measured at m = 3n on a 16-core, 32 GB machine — medians of 2 graphs × 3 interleaved runs
on an otherwise idle machine (`docs/benchmarks/native-1m-33m.json`):

| n | Dijkstra | BMSSP | BMSSP ÷ Dijkstra |
|---|---|---|---|
| 1M | 1.1 s | 1.8 s | 1.61 |
| 2M | 2.5 s | 3.0 s | 1.19 |
| 4M | 5.8 s | 8.7 s | 1.51 |
| 8M | 14.5 s | 13.9 s | 0.97 |
| 16M | 23.4 s | 23.9 s | 1.00 |
| 33.5M | 49.1 s | 42.6 s | 0.88 |

Peak memory is ≈ 0.7 GB at 4M vertices (the JS engine needs ≈ 5.7 GB). The engine is
single-threaded on purpose: running graphs in parallel would make timings contend for memory
bandwidth and cache. Concurrent heavy jobs on the machine slow both algorithms 2–4×.

## Parity mode

`bmssp-bench parity --n N --m M --seed S --k K --t T` prints one instance's op
counts and distances for both algorithms as JSON; the parity test compares
that against the TypeScript engine.
