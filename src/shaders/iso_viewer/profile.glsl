// Offscreen intensity profile pass. Return one scalar interpolant sample per pixel.

precision highp float;
precision highp int;

out vec4 fragColor;

// Grid-space positions spanning the full volume intersection and the exact hit.
uniform vec3 u_profile_start;
uniform vec3 u_profile_end;
uniform vec3 u_profile_hit;
uniform float u_profile_steps;

#include "./chunks/uniforms/uniforms_volume"
#include "./chunks/uniforms/uniforms_textures"
#include "./chunks/functions/sample_value"

void main()
{
    // u_profile_steps counts intervals. The last curve sample is at that index.
    // The following pixel evaluates the hit directly, outside the regular sample grid.
    float index = gl_FragCoord.x - 0.5;
    vec3 position = index > u_profile_steps
        ? u_profile_hit
        : mix(u_profile_start, u_profile_end, index / u_profile_steps);

    #if INTERPOLATION_METHOD == 0
    float value = sample_value_trilinear(position);
    #else
    float value = sample_value_tricubic(position);
    #endif

    fragColor = vec4(value, 0.0, 0.0, 1.0);
}
