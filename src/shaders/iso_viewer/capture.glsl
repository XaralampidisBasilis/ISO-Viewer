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
#include "./chunks/functions/functions"
#if MARCHING_METHOD == 1
#include "./chunks/functions/cell_dda"
#endif
#include "./chunks/capture/capture_ray"

void main()
{
    #include "./chunks/structs/set_structs"
    #include "./chunks/raycast/compute_raycast"

    if (ray.span_distance > 0.0)
    {
        #include "./chunks/march/compute_march"
        #if MARCHING_METHOD == 1
        int column = int(gl_FragCoord.x);
        if ((column == 1 && int(gl_FragCoord.y) == 0) || column - 2 >= capture_count)
            captureCellBoundaries(hit.discarded ? ray.end_distance : hit.distance);
        #endif
    }
    else
    {
        hit.discarded = true;
        hit.position = camera.position;
    }

    int column = int(gl_FragCoord.x);
    int row = int(gl_FragCoord.y);
    if (column == 0)
    {
        if (row == 0) fragColor = vec4(camera.position, ray.start_distance);
        else if (row == 1) fragColor = vec4(ray.direction, ray.end_distance);
        else if (row == 2) fragColor = vec4(hit.position, ray.span_distance <= 0.0 ? -1.0 : float(!hit.discarded));
        else fragColor = vec4(box.entry_distance, box.exit_distance, hit.distance, 1.0);
    }
    else if (column == 1)
    {
        if (row == 0) fragColor = vec4(float(capture_count), float(stats.num_cells), float(stats.num_traces), float(stats.num_blocks));
        else if (row == 1) fragColor = vec4(float(stats.num_volume_fetches), float(stats.num_occupancy_fetches), float(stats.num_distance_fetches), float(stats.num_root_solves));
        else if (row == 2)
        {
            // Capture the occupied-box interval for the overlay even when clipping is off.
            #if BBOX_ENABLED == 1
            vec2 bounds = bbox_entry_exit;
            #else
            vec2 bounds = max(intersect_box(u_bbox.min_position, u_bbox.max_position, camera.position, ray.inv_direction), 0.0);
            #endif
            bool intersects = u_bbox.occupied && bounds.x < bounds.y;
            fragColor = vec4(bounds, float(intersects), 0.0);
        }
        else fragColor = vec4(0.0);
    }
    else
    {
        if (row == 0) fragColor = capture_min;
        else if (row == 1) fragColor = capture_max;
        else if (row == 2) fragColor = capture_exit;
        else fragColor = vec4(0.0);
    }
}
