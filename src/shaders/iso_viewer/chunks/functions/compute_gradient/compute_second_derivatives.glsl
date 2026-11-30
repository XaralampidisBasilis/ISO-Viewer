#ifndef COMPUTE_SECOND_DERIVATIVES
#define COMPUTE_SECOND_DERIVATIVES

#ifndef SAMPLE_TRILINEAR_VOLUME
#include "../sample_value/sample_value_trilinear"
#endif

// Return XX, YY, and ZZ second differences in grid units. The gradient variant
// applies spacing when assembling the Hessian.
vec3 compute_second_derivatives(in vec3 p)
{
    #if INTERPOLATION_METHOD == 0

        // Central differencing samples
        vec3 s_x0yz_xy0z_xyz0 = vec3(
            sample_value_trilinear(vec3(p.x - 1.0, p.y, p.z)),
            sample_value_trilinear(vec3(p.x, p.y - 1.0, p.z)),
            sample_value_trilinear(vec3(p.x, p.y, p.z - 1.0))
        );

        vec3 s_x1yz_xy1z_xyz1 = vec3(
            sample_value_trilinear(vec3(p.x + 1.0, p.y, p.z)),
            sample_value_trilinear(vec3(p.x, p.y + 1.0, p.z)),
            sample_value_trilinear(vec3(p.x, p.y, p.z + 1.0))
        );

        // Pure second derivatives
        return s_x0yz_xy0z_xyz0 + s_x1yz_xy1z_xyz1 - sample_value_trilinear(p) * 2.0;

    #elif INTERPOLATION_METHOD == 1

        // The interpolation map already stores these differences in RGB.
        return tricubic_features(p).xyz;

    #endif
}

#endif