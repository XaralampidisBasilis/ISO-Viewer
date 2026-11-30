// Main-scope ray setup shared by surface rendering and capture.
// Keep the full-volume interval in box and the active marching interval in ray.

#include "./modules/start_ray"

#include "./modules/intersect_box"

// Occupancy clipping can narrow the marching interval after the volume intersection.
#if BBOX_ENABLED == 1
#include "./modules/intersect_bbox"
#endif
