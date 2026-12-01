// Capture hooks replay the same ray per output column. Each event column keeps
// one record, while every fragment counts all the events it traverses.
const int CAPTURE_HEADER_COLUMNS = 2;
const float CAPTURE_SKIP_REGION = 1.0;
const float CAPTURE_CANDIDATE_BLOCK = 3.0;
const float CAPTURE_CANDIDATE_CELL = 4.0;
const float CAPTURE_BERNSTEIN_REJECTED_CELL = 6.0;

int capture_count = 0;
int capture_empty_block_visits = 0;
vec4 capture_min = vec4(0.0);
vec4 capture_max = vec4(0.0);
vec4 capture_exit = vec4(0.0);

void captureEvent(vec3 minimum, vec3 maximum, float entry, float exit, float kind, ivec3 coords)
{
    // Keep the region geometry, but record only its traversed interval within the ray.
    if (exit <= ray.start_distance || entry >= ray.end_distance || exit <= entry) return;

    if (capture_count == int(gl_FragCoord.x) - CAPTURE_HEADER_COLUMNS)
    {
        capture_min = vec4(minimum, kind);
        capture_max = vec4(maximum, max(entry, ray.start_distance));
        capture_exit = vec4(vec3(coords), min(exit, ray.end_distance));
    }
    capture_count++;
}

#if MARCHING_METHOD == 0 || TRACE_SPACING == 1
void captureCandidateCell(ivec3 coords, float entry, float exit, bool bernstein_rejected)
{
    vec3 lo = clamp(vec3(coords) - 0.5, vec3(0.0), vec3(u_volume.dimensions));
    vec3 hi = clamp(vec3(coords) + 0.5, vec3(0.0), vec3(u_volume.dimensions));
    float kind = bernstein_rejected ? CAPTURE_BERNSTEIN_REJECTED_CELL : CAPTURE_CANDIDATE_CELL;
    captureEvent(lo, hi, entry, exit, kind, coords);
}
#endif

#if MARCHING_METHOD == 1
const float CAPTURE_TRACE_SAMPLE = 5.0;

void capturePoint(float kind, vec3 position, float distance)
{
    if (capture_count == int(gl_FragCoord.x) - CAPTURE_HEADER_COLUMNS)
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
    captureEvent(lo, hi, entry, exit, CAPTURE_CANDIDATE_BLOCK, coords);
}

void captureBlock()
{
    if (block.occupied)
    {
        captureCandidateBlock(block.current_coords, block.entry_distance, block.exit_distance);
        return;
    }

    // Count the starting block once, even when the skip spans multiple blocks.
    capture_empty_block_visits++;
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
    captureEvent(lo, hi, block.entry_distance, block.exit_distance, CAPTURE_SKIP_REGION, block.current_coords);
}
#endif
