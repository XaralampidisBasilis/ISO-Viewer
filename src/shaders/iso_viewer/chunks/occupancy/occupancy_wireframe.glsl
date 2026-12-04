// Occupancy overlay for the surface pass. Keep the strongest block-edge and face
// coverage up to the surface distance, without building up opacity across layers.

float occupancyEdgeCoverage(float distance, ivec3 face_step, vec3 block_min, vec3 block_max,
                            vec3 direction_dx, vec3 direction_dy)
{
    int face_count = face_step.x + face_step.y + face_step.z;
    if (face_count == 0) return 0.0;
    if (face_count > 1) return 1.0;

    int axis = face_step.x != 0 ? 0 : (face_step.y != 0 ? 1 : 2);
    vec3 position = camera.position + distance * ray.direction;
    vec3 edge_distance = max(min(position - block_min, block_max - position), 0.0);

    // Differentiate the ray/plane intersection in the two screen directions.
    // The derivatives of the ray itself were taken before divergent traversal.
    vec3 slope = ray.direction * ray.inv_direction[axis];
    vec3 face_dx = distance * (direction_dx - direction_dx[axis] * slope);
    vec3 face_dy = distance * (direction_dy - direction_dy[axis] * slope);
    vec3 pixel_width = sqrt(face_dx * face_dx + face_dy * face_dy);
    vec3 edge_pixels = edge_distance / max(pixel_width, vec3(1e-5));
    float half_width = 0.5 * u_occupancy_wireframe.width * u_occupancy_wireframe.pixel_ratio;
    edge_pixels[axis] = half_width + 1.0;
    return 1.0 - smoothstep(half_width - 0.5, half_width + 0.5, mmin(edge_pixels));
}

vec2 occupancyWireframe(float surface_distance, vec3 direction_dx, vec3 direction_dy)
{
    ivec3 entry_step, bounds_exit_step;
    vec2 interval = intersectOccupiedBounds(entry_step, bounds_exit_step);
    float entry_distance = max(interval.x, 0.0);
    float end_distance = min(interval.y, surface_distance);
    if (end_distance <= entry_distance) return vec2(0.0);
    if (interval.x < 0.0) entry_step = ivec3(0);

    OccupancyBlockDDA dda = startOccupancyBlockDDA(entry_distance);
    vec2 coverage = vec2(0.0);

    for (int i = 0; i < MAX_BLOCKS; ++i)
    {
        ivec3 exit_step;
        float exit_distance = intersectBlockFarDistances(dda.coords, dda.far_distances, exit_step);
        if (min(exit_distance, end_distance) > entry_distance && sample_occupancy(dda.coords))
        {
            vec3 block_min, block_max;
            occupiedBlockBounds(dda.coords, block_min, block_max);

            // Take the maximum so neighboring blocks do not darken shared edges.
            coverage.x = max(coverage.x, occupancyEdgeCoverage(entry_distance, entry_step, block_min, block_max,
                                                               direction_dx, direction_dy));
            if (any(notEqual(entry_step, ivec3(0)))) coverage.y = 1.0;
            float face_exit = min(exit_distance, interval.y);
            // Include exit faces up to the surface distance.
            if (face_exit <= end_distance)
            {
                ivec3 face_step = exit_distance <= interval.y ? exit_step : bounds_exit_step;
                coverage.x = max(coverage.x, occupancyEdgeCoverage(face_exit, face_step, block_min, block_max,
                                                                   direction_dx, direction_dy));
                if (any(notEqual(face_step, ivec3(0)))) coverage.y = 1.0;
            }
            if (coverage.x >= 1.0) break;
        }

        if (exit_distance >= end_distance) break;
        if (!advanceOccupancyBlockDDA(dda, exit_distance, exit_step)) break;
        entry_distance = max(entry_distance, exit_distance);
        entry_step = exit_step;
    }
    return coverage;
}
