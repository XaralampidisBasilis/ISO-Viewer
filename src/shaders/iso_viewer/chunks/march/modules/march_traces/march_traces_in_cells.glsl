// Cell-aligned traces with skipping disabled. Start DDA at the active ray entry
// and keep one trace budget across the entire interval.

float trace_end = ray.end_distance;
float cell_entry = ray.start_distance;
ivec3 cell_coords = rayGridCoords(ray.start_position, cell_entry, 1);

#include "./sample_cell_segments"

trace.terminated = trace.distance >= ray.end_distance;
