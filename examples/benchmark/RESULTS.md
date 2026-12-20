# Daybook stack comparison

2026-12-20 · darwin arm64 · Node v26.15.1 · Chromium 160.0.8195.19. Medians; production builds served by `vite preview` with the same local backend.

### Size (ordinary visit)

| | morph | react |
|---|---|---|
| Initial JS (raw) | 58.1 kB | 223.8 kB |
| Initial JS (gzip) | 21.6 kB | 69.8 kB |
| Initial JS (brotli) | 19.3 kB | 60.2 kB |
| Initial CSS (gzip) | 1.8 kB | 1.8 kB |
| Agent layer, loaded on request (JS gzip) | 14.3 kB | 18.6 kB |
| Agent knowledge, loaded on request (JSON gzip) | 5.8 kB | 0.0 kB |

### Load — 7 tasks

| | morph | react |
|---|---|---|
| desktop: first contentful paint | 48.0 ms | 72.0 ms |
| desktop: list ready | 54.4 ms | 65.7 ms |
| mobile: first contentful paint | 508.0 ms | 876.0 ms |
| mobile: list ready | 708.4 ms | 1044.6 ms |
| Transferred | 28.9 kB | 75.8 kB |

### Memory — 7 tasks

| | morph | react |
|---|---|---|
| JS heap after GC | 1.39 MB | 1.85 MB |
| DOM nodes | 268 | 198 |

### Interactions — 7 tasks (DOM updated / next frame)

| | morph | react |
|---|---|---|
| desktop: Filter → Completed | 0.2 / 16.1 ms | 0.5 / 15.8 ms |
| desktop: Filter → Open | 0.4 / 16.1 ms | 0.6 / 15.8 ms |
| desktop: Filter → All | 0.3 / 16.2 ms | 0.6 / 15.6 ms |
| desktop: Complete task (incl. save) | 7.2 / 16.1 ms | 7.3 / 15.8 ms |
| desktop: Open form | 0.4 / 15.5 ms | 0.8 / 15.6 ms |
| desktop: Create task (incl. save) | 7.7 / 16.0 ms | 8.1 / 14.7 ms |

### Agent operations in the page — 7 tasks

| | morph | react |
|---|---|---|
| Overview | 0.3 ms | 0.1 ms |
| Describe one task | 0.1 ms | 0.2 ms |
| Read open tasks | 0.0 ms | 0.6 ms |
| Switch filter | 0.2 ms | 0.2 ms |
| Create task | 6.1 ms | 6.3 ms |
| Complete by title | 6.3 ms | 6.5 ms |
| Render list view | 0.3 ms | 0.7 ms |

### Load — 1000 tasks

| | morph | react |
|---|---|---|
| desktop: first contentful paint | 44.0 ms | 68.0 ms |
| desktop: list ready | 70.0 ms | 83.0 ms |
| mobile: first contentful paint | 492.0 ms | 876.0 ms |
| mobile: list ready | 1372.6 ms | 1727.0 ms |
| Transferred | 148.7 kB | 195.6 kB |

### Memory — 1000 tasks

| | morph | react |
|---|---|---|
| JS heap after GC | 1.7 MB | 3.96 MB |
| DOM nodes | 8045 | 7975 |

### Interactions — 1000 tasks (DOM updated / next frame)

| | morph | react |
|---|---|---|
| desktop: Filter → Completed | 2.2 / 15.2 ms | 3.9 / 14.8 ms |
| desktop: Filter → Open | 10.6 / 16.4 ms | 10.7 / 16.3 ms |
| desktop: Filter → All | 7.8 / 17.1 ms | 9.2 / 16.9 ms |
| desktop: Complete task (incl. save) | 7.8 / 16.1 ms | 10.4 / 16.1 ms |
| desktop: Open form | 0.5 / 15.9 ms | 3.2 / 15.8 ms |
| desktop: Create task (incl. save) | 11.1 / 15.6 ms | 12.6 / 15.9 ms |
| cpu4x: Filter → Completed | 9.1 / 15.1 ms | 14.0 / 18.9 ms |
| cpu4x: Filter → Open | 38.2 / 43.6 ms | 39.8 / 45.5 ms |
| cpu4x: Filter → All | 30.8 / 39.9 ms | 34.6 / 43.9 ms |
| cpu4x: Complete task (incl. save) | 8.6 / 15.8 ms | 19.8 / 22.4 ms |
| cpu4x: Open form | 1.0 / 15.8 ms | 12.7 / 23.5 ms |
| cpu4x: Create task (incl. save) | 20.1 / 31.9 ms | 31.2 / 39.3 ms |

### Agent operations in the page — 1000 tasks

| | morph | react |
|---|---|---|
| Overview | 0.3 ms | 0.1 ms |
| Describe one task | 0.1 ms | 0.1 ms |
| Read open tasks | 0.3 ms | 1.5 ms |
| Switch filter | 3.4 ms | 4.5 ms |
| Create task | 8.7 ms | 12.2 ms |
| Complete by title | 7.4 ms | 10.6 ms |
| Render list view | 4.2 ms | 5.4 ms |

### Load — 10000 tasks

| | morph | react |
|---|---|---|
| desktop: first contentful paint | 44.0 ms | 72.0 ms |
| desktop: list ready | 215.3 ms | 216.3 ms |
| Transferred | 1244.4 kB | 1291.3 kB |

### Memory — 10000 tasks

| | morph | react |
|---|---|---|
| JS heap after GC | 3.01 MB | 21.4 MB |
| DOM nodes | 78545 | 78475 |

### Interactions — 10000 tasks (DOM updated / next frame)

| | morph | react |
|---|---|---|
| desktop: Filter → Completed | 23.2 / 32.5 ms | 40.5 / 48.8 ms |
| desktop: Filter → Open | 97.0 / 107.0 ms | 227.5 / 239.7 ms |
| desktop: Filter → All | 79.0 / 99.8 ms | 91.8 / 112.4 ms |
| desktop: Complete task (incl. save) | 16.5 / 28.4 ms | 51.8 / 59.0 ms |
| desktop: Open form | 0.4 / 29.8 ms | 39.8 / 62.4 ms |
| desktop: Create task (incl. save) | 33.9 / 52.7 ms | 74.6 / 94.4 ms |
| cpu4x: Filter → Completed | 99.0 / 131.8 ms | 170.7 / 211.3 ms |
| cpu4x: Filter → Open | 408.6 / 454.3 ms | 795.7 / 850.2 ms |
| cpu4x: Filter → All | 335.5 / 437.9 ms | 410.5 / 533.1 ms |
| cpu4x: Complete task (incl. save) | 31.4 / 59.8 ms | 237.6 / 272.4 ms |
| cpu4x: Open form | 1.2 / 85.6 ms | 161.7 / 258.9 ms |
| cpu4x: Create task (incl. save) | 152.2 / 233.1 ms | 349.1 / 459.2 ms |
