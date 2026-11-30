#if INTERPOLATION_METHOD == 0 || INTERPOLATION_METHOD == 1
// Refine the first sampled sign change in grid-space ray distance.
vec2 distances = vec2(trace.prev_distance, trace.distance);
vec2 residues = vec2(trace.prev_residue, trace.residue);

#pragma unroll
for (int i = 0; i < 10; ++i)
{
    // Neubauer update. The secant slope is measured per unit of grid-space ray distance.
    hit.derivative = diff(residues) / diff(distances);
    #if TRACE_SPACING == 1
    // An exact face sample can be a bracket endpoint. Keep the nonzero span for orientation.
    if (residues.x == 0.0 || residues.y == 0.0)
    {
        hit.distance = residues.x == 0.0 ? distances.x : distances.y;
        hit.position = camera.position + ray.direction * hit.distance;
        hit.residue = 0.0;
        break;
    }
    #endif
    hit.distance = distances.x - residues.x / hit.derivative;
    hit.position = camera.position + ray.direction * hit.distance;

    #if INTERPOLATION_METHOD == 0
    hit.residue = sample_value_trilinear(hit.position) - u_volume.isovalue;
    #elif INTERPOLATION_METHOD == 1
    hit.residue = sample_value_tricubic(hit.position) - u_volume.isovalue;
    #endif

    // Replace the endpoint with the same sign as the new sample to preserve the bracket.
    if (sign_change(residues.x, hit.residue))
    {
        distances.y = hit.distance;
        residues.y = hit.residue;
    }
    else
    {
        distances.x = hit.distance;
        residues.x = hit.residue;
    }
}

hit.value = hit.residue + u_volume.isovalue;
hit.orientation = -ssign(hit.derivative);
#endif

