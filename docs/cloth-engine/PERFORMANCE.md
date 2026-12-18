# Performance and resource lifetime

See the timing sections in [Alex](ALEX.md) and [Anya](ANYA.md) for Apple M3 single-run results, vertex and triangle counts, Node version and process RSS. They include mapping, BVH construction and analysis. RSS includes test machinery. Browser thread startup, input evaluation and transfer are outside these timings. Rerun the report command without other CPU-intensive jobs to compare changes.

The baseline uses the full-resolution surface. There is no simplification pass. The worker computes the complete requested scope and disposes the temporary geometry. The inspector debounces requests for 80 ms and cancels old workers. A two-entry per-inspector cache separates routine and full results and refreshes render counts on a hit. Explicit rebuild clears the cache. Debug overlays are disposed on selection changes and unmount.

The adapter reads all vertex attributes on the calling thread. Full analysis still rebuilds the spatial index after a committed edit. The changed-region API supports dependency invalidation. Per-region refitting, constant-time brush feedback and a controlled before/after FPS and memory study remain unverified. The 16–33 ms feedback and 60 FPS targets are goals.

The checked-in tables use the isolated V2 test run. The editor defers full validation to stroke completion and caches the skin audit by attribute identity and version. Full validation always rescans weights. The 105-stroke regression checks a mean below 25 ms, at least 100 retained entries and less than 10 MiB of history. This measures CPU editing work separately from worker completion and rendered frame rate.
