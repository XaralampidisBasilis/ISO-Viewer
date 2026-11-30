
// Store previous distance
trace.prev_distance = trace.distance;

#if SKIPPING_ENABLED == 1
// Anchor to the candidate entry and land on the block or ray exit.
trace.distance = min(block.entry_distance + float(i + 1) * trace.spacing, trace_end);
#else
// Preserve the phase of the initial sample. The shared hit check enforces the ray interval.
trace.distance += trace.spacing;
trace.terminated = trace.distance > ray.end_distance;
#endif

// Compute position
trace.position = camera.position + ray.direction * trace.distance; 
