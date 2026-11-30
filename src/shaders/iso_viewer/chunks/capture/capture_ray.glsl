// Only the inspection material compiles these hooks. Each fragment records one
// event while executing the same ray, avoiding changes to traversal decisions.
int capture_count = 0;
vec4 capture_min = vec4(0.0);
vec4 capture_max = vec4(0.0);
vec4 capture_exit = vec4(0.0);

void captureEvent(vec3 minimum, vec3 maximum, float entry, float exit, float kind, ivec3 coords)
{
    if (exit <= ray.start_distance || entry >= ray.end_distance || exit <= entry) return;

    if (capture_count == int(gl_FragCoord.x) - 2)
    {
        capture_min = vec4(minimum, kind);
        capture_max = vec4(maximum, max(entry, ray.start_distance));
        capture_exit = vec4(vec3(coords), min(exit, ray.end_distance));
    }
    capture_count++;
}

#if MARCHING_METHOD == 0 || TRACE_SPACING == 1
void captureCandidateCell(ivec3 coords, float entry, float exit)
{
    vec3 lo = clamp(vec3(coords) - 0.5, vec3(0.0), vec3(u_volume.dimensions));
    vec3 hi = clamp(vec3(coords) + 0.5, vec3(0.0), vec3(u_volume.dimensions));
    captureEvent(lo, hi, entry, exit, 4.0, coords);
}
#endif

#if MARCHING_METHOD == 1
const float CAPTURE_TRACE_SAMPLE = 5.0;

void capturePoint(float kind, vec3 position, float distance)
{
    if (capture_count == int(gl_FragCoord.x) - 2)
    {
        capture_min = vec4(position, kind);
        capture_max.w = distance;
    }
    capture_count++;
}

#endif

#if SKIPPING_ENABLED == 1
void captureCandidateBlock(ivec3 coords, float entry, float exit)
{
    vec3 lo = clamp(vec3(coords * u_volume.block_size) - 0.5, vec3(0.0), vec3(u_volume.dimensions));
    vec3 hi = clamp(vec3((coords + 1) * u_volume.block_size) - 0.5, vec3(0.0), vec3(u_volume.dimensions));
    captureEvent(lo, hi, entry, exit, 3.0, coords);
}

void captureBlock()
{
    if (block.occupied)
    {
        captureCandidateBlock(block.current_coords, block.entry_distance, block.exit_distance);
        return;
    }

    ivec3 minimum = block.min_coords;
    ivec3 maximum = block.max_coords;
    #if SKIPPING_METHOD == 2 || SKIPPING_METHOD == 4
    // Signed maps guarantee emptiness in the ray's octant. Their symmetric
    // intersection bounds also extend behind the current block.
    ivec3 positive = ivec3(greaterThanEqual(ray.signs, ivec3(0)));
    minimum = mmix(minimum, block.current_coords, positive);
    maximum = mmix(block.current_coords, maximum, positive);
    #endif

    vec3 lo = clamp(vec3(minimum * u_volume.block_size) - 0.5, vec3(0.0), vec3(u_volume.dimensions));
    vec3 hi = clamp(vec3((maximum + 1) * u_volume.block_size) - 0.5, vec3(0.0), vec3(u_volume.dimensions));
    captureEvent(lo, hi, block.entry_distance, block.exit_distance, 1.0, block.current_coords);
}
#endif
