// Offscreen ray inspection pass. Replay the viewer march and serialize its events to a float target.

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
#include "./chunks/capture/capture_ray"

void main()
{
    // Every pixel replays the same frozen ray. The output column selects its payload.
    #include "./chunks/structs/set_structs"
    #include "./chunks/raycast/compute_raycast"

    if (ray.span_distance > 0.0)
    {
        #include "./chunks/march/compute_march"
    }
    else
    {
        hit.discarded = true;
        hit.position = camera.position;
    }

    #include "./chunks/capture/write_capture"
}
