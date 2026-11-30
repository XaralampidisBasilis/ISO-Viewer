
// Seed the fixed-step bracket at the candidate entry, or just before the
// active ray entry on the jittered lattice when skipping is off.
#if SKIPPING_ENABLED == 1
trace.distance = block.entry_distance;
trace.position = block.entry_position;

#else
trace.distance = ray.start_distance + snapTraceDistanceFloor(0.0, trace.spacing, -random(ray.start_position));
trace.position = camera.position + ray.direction * trace.distance; 
#endif

#include "./sample_trace_seed"

