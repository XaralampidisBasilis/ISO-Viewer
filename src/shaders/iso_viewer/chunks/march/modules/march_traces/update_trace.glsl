
// Store previous distance
trace.prev_distance = trace.distance;

// Land on the block or ray exit when the next step would cross it.
#if SKIPPING_ENABLED == 1
trace.distance = min(block.entry_distance + float(i + 1) * trace.spacing, trace_end);
#else
trace.distance += trace.spacing;
trace.terminated = trace.distance > ray.end_distance;
#endif

// Compute position
trace.position = camera.position + ray.direction * trace.distance; 

// update stats
#if DEBUG_ENABLED == 1
stats.num_traces += 1;
#endif
