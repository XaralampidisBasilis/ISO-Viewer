// Main-scope surface pass. The march supplies hit state for shading, depth, and debug views.
#include "../structs/set_structs"
#include "../raycast/compute_raycast"

#if OCCUPANCY_WIREFRAME == 1
// Capture ray derivatives before divergent traversal and before any fragment can discard.
vec3 direction_dx = dFdx(ray.direction);
vec3 direction_dy = dFdy(ray.direction);
if (ray.span_distance > 0.0)
{
#elif DISCARDING_ENABLED == 1
if (ray.span_distance <= 0.0) discard;
#endif

#include "../march/compute_march"
#if OCCUPANCY_WIREFRAME == 1
}
else hit.discarded = true;

vec3 wire_color = u_occupancy_wireframe.color;

// The wireframe traverses its own occupied bounds even when the surface ray misses.
float extent = hit.discarded ? box.exit_distance : hit.distance;
vec2 wire_coverage = occupancyWireframe(extent, direction_dx, direction_dy);
float wire_alpha = max(u_occupancy_wireframe.opacity * wire_coverage.x,
                       u_occupancy_wireframe.fill_opacity * wire_coverage.y);
if (hit.discarded || SURFACE_VISIBLE == 0)
{
    if (wire_alpha <= 0.0) discard;
    fragColor = vec4(wire_color, wire_alpha);
    return;
}
#elif DISCARDING_ENABLED == 1
if (hit.discarded) discard;
#endif

#include "../shade/compute_shade"

#if WRITE_SURFACE_DEPTH == 1
if (!hit.discarded) writeRayDepth(hit.distance);
#endif

#if OCCUPANCY_WIREFRAME == 1
fragColor.rgb = mix(fragColor.rgb, wire_color, wire_alpha);
#endif

#if DEBUG_ENABLED == 1
#include "../debug/compute_debug"
#endif

#if DEBUG_ENABLED == 1 && DISCARDING_ENABLED == 1
fragColor.a *= hit.discarded ? 0.0 : 1.0;
#endif
