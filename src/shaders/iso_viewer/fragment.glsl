// Viewport fragment entry point. Select the shaded isosurface or occupancy diagnostic.
// The depth variant writes the resolved hit depth instead of the proxy back-face depth.

precision highp float;
precision highp int;

in vec3 v_position;
in vec3 v_camera_position;
in vec3 v_camera_direction;
in vec3 v_ray_direction;

out vec4 fragColor;

#include "./chunks/utils/utils"
#include "./chunks/constants/constants"
#include "./chunks/uniforms/uniforms"
#include "./chunks/structs/structs"

// The standalone occupancy pass only needs ray setup and block sampling.
#if OCCUPANCY_VIEW == 1
#include "./chunks/functions/positionToBlockCoords"
#include "./chunks/functions/compute_octant"
#else
#include "./chunks/functions/functions"
#endif

#if OCCUPANCY_VIEW == 1 || OCCUPANCY_WIREFRAME == 1
#include "./chunks/functions/block_dda"
#include "./chunks/functions/sample_distance/sample_occupancy"
#include "./chunks/occupancy/intersect_occupied_bounds"
#include "./chunks/occupancy/occupancy_block_dda"
#endif

#if OCCUPANCY_WIREFRAME == 1
#include "./chunks/uniforms/uniforms_occupancy_wireframe"
#include "./chunks/occupancy/occupancy_wireframe"
#endif

#if WRITE_SURFACE_DEPTH == 1
in vec2 v_proxy_clip_zw;
flat in vec2 v_camera_clip_zw;

void writeRayDepth(float distance)
{
    // The hit lies on the camera-to-proxy ray. Interpolate in clip space before dividing by w.
    vec2 clip_zw = mix(v_camera_clip_zw, v_proxy_clip_zw, distance / length(v_ray_direction));
    gl_FragDepth = clip_zw.y > 0.0 ? clamp(0.5 + 0.5 * clip_zw.x / clip_zw.y, 0.0, 1.0) : 0.0;
}
#endif

void main()
{
    #if WRITE_SURFACE_DEPTH == 1
    // A wireframe-only fragment leaves depth at the far plane.
    gl_FragDepth = 1.0;
    #endif

    #if OCCUPANCY_VIEW == 1
    #include "./chunks/occupancy/compute_occupancy_view"
    #else
    #include "./chunks/surface/compute_surface"
    #endif
}
