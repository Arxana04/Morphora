# Performance and resource lifetime

See the timing sections in [Alex](ALEX.md) and [Anya](ANYA.md) for Apple M3 single-run results, vertex and triangle counts, Node version and process RSS. They include mapping, BVH construction and analysis. RSS includes test machinery. Browser thread startup, input evaluation and transfer are outside these timings. Rerun the report command without other CPU-intensive jobs to compare changes.

The baseline uses the full-resolution surface. There is no simplification pass. The worker computes the complete requested scope and disposes the temporary geometry. The inspector debounces requests for 80 ms and cancels old workers. A two-entry per-inspector cache separates routine and full results and refreshes render counts on a hit. Explicit rebuild clears the cache. Debug overlays are disposed on selection changes and unmount.

The adapter reads all vertex attributes on the calling thread. Full analysis still rebuilds the spatial index after a committed edit. The changed-region API supports dependency invalidation. Per-region refitting, constant-time brush feedback and a controlled before/after FPS and memory study remain unverified. The 16–33 ms feedback and 60 FPS targets are goals.

The checked-in tables use the clean full-suite run. Routine calls ranged from 45.2 to 62.5 ms. The cold Alex full scan took 639.1 ms, above 500 ms. Anya's subsequent full scan took 173.5 ms. A separate same-code run under different machine load ranged from 63.8 to 339.3 ms for routine profiles and from 234.9 to 658.8 ms for full scans. All non-timing table rows matched. These are observations from the same implementation, with no claimed speedup.
