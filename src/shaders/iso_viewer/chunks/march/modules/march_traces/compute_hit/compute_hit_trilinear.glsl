
// Define brackets
vec2 distances = vec2(trace.prev_distance, trace.distance);
vec2 residues = vec2(trace.prev_residue, trace.residue);

#pragma unroll
for (int i = 0; i < 10; ++i)
{
    // Neubauer update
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

    // evaluate polynomial
    hit.residue = sample_value_trilinear(hit.position) - u_volume.isovalue;
    
    // determine bracket based on sign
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

// Compute value
hit.value = hit.residue + u_volume.isovalue;

// Compute orientation
hit.orientation = -ssign(hit.derivative);

// Compute gradients and hessian
hit.gradient = compute_gradient(hit.position, hit.hessian);
hit.gradient *= hit.orientation; 
hit.hessian *= hit.orientation;

// Compute normal
hit.normal = normalize(hit.gradient);

// Compute principal curvatures
hit.curvatures = compute_curvatures(hit.gradient, hit.hessian);

