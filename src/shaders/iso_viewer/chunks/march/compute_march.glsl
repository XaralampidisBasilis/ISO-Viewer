// Shared by the viewport and ray capture. The walker reports a candidate and termination state.
#if MARCHING_METHOD == 0
#include "./modules/march_cells/march_cells"
bool intersection_found = cell.intersected;
bool march_terminated = cell.terminated;

#elif MARCHING_METHOD == 1
#include "./modules/march_traces/march_traces"
bool intersection_found = trace.intersected;
bool march_terminated = trace.terminated;
#endif

#if MARCHING_METHOD == 0 || MARCHING_METHOD == 1
if (intersection_found)
{
    #if DEBUG_ENABLED == 1
    stats.num_root_solves += 1;
    #endif

    #if MARCHING_METHOD == 0
    #include "./modules/march_cells/compute_hit"
    #elif MARCHING_METHOD == 1
    #include "./modules/march_traces/compute_hit"
    #endif

    #if INTERPOLATION_METHOD == 0 || INTERPOLATION_METHOD == 1
    // Evaluate surface derivatives at the solved position before clamping the reported hit.
    hit.gradient = compute_gradient(hit.position, hit.hessian);
    hit.gradient *= hit.orientation;
    hit.hessian *= hit.orientation;
    hit.normal = normalize(hit.gradient);
    hit.curvatures = compute_curvatures(hit.gradient, hit.hessian);
    #endif

    hit.undefined = false;
    // Classify the raw solve before clamping the distance used to reconstruct the reported position.
    hit.escaped = (hit.distance < ray.start_distance || hit.distance > ray.end_distance);
    hit.discarded = hit.escaped;
    hit.distance = clamp(hit.distance, ray.start_distance, ray.end_distance);
    hit.position = camera.position + ray.direction * hit.distance;
}
else
{
    // Budget or loop exhaustion leaves an undefined hit. A completed march is a miss.
    hit.undefined = !march_terminated;
    hit.discarded = true;
    hit.escaped = false;
    hit.distance = ray.end_distance;
    hit.position = camera.position + ray.direction * hit.distance;
}
#endif
