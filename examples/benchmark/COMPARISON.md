# Benchmark comparison

Before: 2026-12-20T17:50:48.575Z · After: 2026-12-20T19:02:36.973Z. Medians. A negative change is faster or smaller. ✓ and ✗ mark changes of at least 5% and 1 ms (0.5 kB, 0.2 MB).

## morph

| Metric | Before | After | Change |
|---|---|---|---|
| Initial JS (gzip) | 21.3 kB | 21.6 kB | +1% |
| Agent layer (JS gzip) | 14.3 kB | 14.3 kB | +0% |
| 7 tasks · desktop load · first paint | 48.0 ms | 48.0 ms | 0% |
| 7 tasks · desktop load · list ready | 53.5 ms | 54.4 ms | +2% |
| 7 tasks · mobile load · first paint | 500.0 ms | 508.0 ms | +2% |
| 7 tasks · mobile load · list ready | 700.0 ms | 708.4 ms | +1% |
| 7 tasks · JS heap | 1.4 MB | 1.4 MB | 0% |
| 7 tasks · DOM nodes | 268 | 268 | 0% |
| 7 tasks · desktop · filterCompleted | 0.4 ms | 0.2 ms | -50% |
| 7 tasks · desktop · filterOpen | 0.8 ms | 0.4 ms | -53% |
| 7 tasks · desktop · filterAll | 0.7 ms | 0.3 ms | -46% |
| 7 tasks · desktop · toggle | 8.2 ms | 7.2 ms | -12% |
| 7 tasks · desktop · openForm | 0.5 ms | 0.4 ms | -20% |
| 7 tasks · desktop · create | 7.7 ms | 7.7 ms | 0% |
| 7 tasks · agent · read | 0.1 ms | 0.0 ms | -100% |
| 7 tasks · agent · filter | 0.5 ms | 0.2 ms | -56% |
| 7 tasks · agent · create | 6.3 ms | 6.1 ms | -3% |
| 7 tasks · agent · batch | 6.5 ms | 6.3 ms | -3% |
| 7 tasks · agent · render | 0.5 ms | 0.3 ms | -33% |
| 1000 tasks · desktop load · first paint | 48.0 ms | 44.0 ms | -8% ✓ |
| 1000 tasks · desktop load · list ready | 76.3 ms | 70.0 ms | -8% ✓ |
| 1000 tasks · mobile load · first paint | 500.0 ms | 492.0 ms | -2% |
| 1000 tasks · mobile load · list ready | 1398.2 ms | 1372.6 ms | -2% |
| 1000 tasks · JS heap | 1.7 MB | 1.7 MB | +2% |
| 1000 tasks · DOM nodes | 8045 | 8045 | 0% |
| 1000 tasks · desktop · filterCompleted | 2.5 ms | 2.2 ms | -10% |
| 1000 tasks · desktop · filterOpen | 11.1 ms | 10.6 ms | -5% |
| 1000 tasks · desktop · filterAll | 8.4 ms | 7.8 ms | -7% |
| 1000 tasks · desktop · toggle | 8.8 ms | 7.8 ms | -11% ✓ |
| 1000 tasks · desktop · openForm | 0.4 ms | 0.5 ms | +25% |
| 1000 tasks · desktop · create | 11.8 ms | 11.1 ms | -6% |
| 1000 tasks · cpu4x · filterCompleted | 10.7 ms | 9.1 ms | -15% ✓ |
| 1000 tasks · cpu4x · filterOpen | 44.0 ms | 38.2 ms | -13% ✓ |
| 1000 tasks · cpu4x · filterAll | 35.8 ms | 30.8 ms | -14% ✓ |
| 1000 tasks · cpu4x · toggle | 10.9 ms | 8.6 ms | -21% ✓ |
| 1000 tasks · cpu4x · openForm | 1.0 ms | 1.0 ms | 0% |
| 1000 tasks · cpu4x · create | 22.4 ms | 20.1 ms | -10% ✓ |
| 1000 tasks · agent · read | 0.4 ms | 0.3 ms | -38% |
| 1000 tasks · agent · filter | 8.0 ms | 3.4 ms | -58% ✓ |
| 1000 tasks · agent · create | 8.3 ms | 8.7 ms | +5% |
| 1000 tasks · agent · batch | 8.4 ms | 7.4 ms | -12% ✓ |
| 1000 tasks · agent · render | 4.5 ms | 4.2 ms | -6% |
| 10000 tasks · desktop load · first paint | 44.0 ms | 44.0 ms | 0% |
| 10000 tasks · desktop load · list ready | 221.8 ms | 215.3 ms | -3% |
| 10000 tasks · JS heap | 2.9 MB | 3.0 MB | +5% |
| 10000 tasks · DOM nodes | 78545 | 78545 | 0% |
| 10000 tasks · desktop · filterCompleted | 26.9 ms | 23.2 ms | -14% ✓ |
| 10000 tasks · desktop · filterOpen | 107.0 ms | 97.0 ms | -9% ✓ |
| 10000 tasks · desktop · filterAll | 87.1 ms | 79.0 ms | -9% ✓ |
| 10000 tasks · desktop · toggle | 24.4 ms | 16.5 ms | -32% ✓ |
| 10000 tasks · desktop · openForm | 0.5 ms | 0.4 ms | -20% |
| 10000 tasks · desktop · create | 51.2 ms | 33.9 ms | -34% ✓ |
| 10000 tasks · cpu4x · filterCompleted | 115.0 ms | 99.0 ms | -14% ✓ |
| 10000 tasks · cpu4x · filterOpen | 432.6 ms | 408.6 ms | -6% ✓ |
| 10000 tasks · cpu4x · filterAll | 363.7 ms | 335.5 ms | -8% ✓ |
| 10000 tasks · cpu4x · toggle | 91.0 ms | 31.4 ms | -65% ✓ |
| 10000 tasks · cpu4x · openForm | 1.7 ms | 1.2 ms | -29% |
| 10000 tasks · cpu4x · create | 197.3 ms | 152.2 ms | -23% ✓ |

## react

| Metric | Before | After | Change |
|---|---|---|---|
| Initial JS (gzip) | 69.8 kB | 69.8 kB | 0% |
| Agent layer (JS gzip) | 18.6 kB | 18.6 kB | 0% |
| 7 tasks · desktop load · first paint | 72.0 ms | 72.0 ms | 0% |
| 7 tasks · desktop load · list ready | 66.2 ms | 65.7 ms | -1% |
| 7 tasks · mobile load · first paint | 876.0 ms | 876.0 ms | 0% |
| 7 tasks · mobile load · list ready | 1044.0 ms | 1044.6 ms | +0% |
| 7 tasks · JS heap | 1.9 MB | 1.9 MB | 0% |
| 7 tasks · DOM nodes | 198 | 198 | 0% |
| 7 tasks · desktop · filterCompleted | 0.6 ms | 0.5 ms | -18% |
| 7 tasks · desktop · filterOpen | 0.7 ms | 0.6 ms | -14% |
| 7 tasks · desktop · filterAll | 0.6 ms | 0.6 ms | +9% |
| 7 tasks · desktop · toggle | 7.4 ms | 7.3 ms | -1% |
| 7 tasks · desktop · openForm | 0.8 ms | 0.8 ms | 0% |
| 7 tasks · desktop · create | 7.6 ms | 8.1 ms | +7% |
| 7 tasks · agent · read | 0.5 ms | 0.6 ms | +10% |
| 7 tasks · agent · filter | 0.2 ms | 0.2 ms | 0% |
| 7 tasks · agent · create | 5.8 ms | 6.3 ms | +9% |
| 7 tasks · agent · batch | 6.2 ms | 6.5 ms | +5% |
| 7 tasks · agent · render | 0.8 ms | 0.7 ms | -13% |
| 1000 tasks · desktop load · first paint | 92.0 ms | 68.0 ms | -26% ✓ |
| 1000 tasks · desktop load · list ready | 82.5 ms | 83.0 ms | +1% |
| 1000 tasks · mobile load · first paint | 884.0 ms | 876.0 ms | -1% |
| 1000 tasks · mobile load · list ready | 1727.5 ms | 1727.0 ms | -0% |
| 1000 tasks · JS heap | 4.0 MB | 4.0 MB | +0% |
| 1000 tasks · DOM nodes | 7975 | 7975 | 0% |
| 1000 tasks · desktop · filterCompleted | 3.5 ms | 3.9 ms | +10% |
| 1000 tasks · desktop · filterOpen | 10.3 ms | 10.7 ms | +3% |
| 1000 tasks · desktop · filterAll | 8.5 ms | 9.2 ms | +8% |
| 1000 tasks · desktop · toggle | 10.5 ms | 10.4 ms | -0% |
| 1000 tasks · desktop · openForm | 3.6 ms | 3.2 ms | -11% |
| 1000 tasks · desktop · create | 13.3 ms | 12.6 ms | -5% |
| 1000 tasks · cpu4x · filterCompleted | 14.2 ms | 14.0 ms | -1% |
| 1000 tasks · cpu4x · filterOpen | 39.5 ms | 39.8 ms | +1% |
| 1000 tasks · cpu4x · filterAll | 33.1 ms | 34.6 ms | +5% |
| 1000 tasks · cpu4x · toggle | 19.6 ms | 19.8 ms | +1% |
| 1000 tasks · cpu4x · openForm | 14.5 ms | 12.7 ms | -12% ✓ |
| 1000 tasks · cpu4x · create | 32.8 ms | 31.2 ms | -5% |
| 1000 tasks · agent · read | 1.2 ms | 1.5 ms | +25% |
| 1000 tasks · agent · filter | 4.0 ms | 4.5 ms | +11% |
| 1000 tasks · agent · create | 13.6 ms | 12.2 ms | -10% ✓ |
| 1000 tasks · agent · batch | 11.3 ms | 10.6 ms | -7% |
| 1000 tasks · agent · render | 5.1 ms | 5.4 ms | +6% |
| 10000 tasks · desktop load · first paint | 74.0 ms | 72.0 ms | -3% |
| 10000 tasks · desktop load · list ready | 223.8 ms | 216.3 ms | -3% |
| 10000 tasks · JS heap | 21.4 MB | 21.4 MB | 0% |
| 10000 tasks · DOM nodes | 78475 | 78475 | 0% |
| 10000 tasks · desktop · filterCompleted | 40.3 ms | 40.5 ms | +1% |
| 10000 tasks · desktop · filterOpen | 178.5 ms | 227.5 ms | +27% ✗ |
| 10000 tasks · desktop · filterAll | 94.2 ms | 91.8 ms | -3% |
| 10000 tasks · desktop · toggle | 55.0 ms | 51.8 ms | -6% ✓ |
| 10000 tasks · desktop · openForm | 37.4 ms | 39.8 ms | +6% ✗ |
| 10000 tasks · desktop · create | 80.9 ms | 74.6 ms | -8% ✓ |
| 10000 tasks · cpu4x · filterCompleted | 165.8 ms | 170.7 ms | +3% |
| 10000 tasks · cpu4x · filterOpen | 756.3 ms | 795.7 ms | +5% ✗ |
| 10000 tasks · cpu4x · filterAll | 396.5 ms | 410.5 ms | +4% |
| 10000 tasks · cpu4x · toggle | 209.7 ms | 237.6 ms | +13% ✗ |
| 10000 tasks · cpu4x · openForm | 150.0 ms | 161.7 ms | +8% ✗ |
| 10000 tasks · cpu4x · create | 332.8 ms | 349.1 ms | +5% |
