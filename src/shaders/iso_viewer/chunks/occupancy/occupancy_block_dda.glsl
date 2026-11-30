// Shared by the standalone occupancy view and the wireframe overlay.
// The caller owns the interval and decides which block faces to display.
struct OccupancyBlockDDA
{
    ivec3 coords;
    ivec3 last_coords;
    vec3 far_distances;
    vec3 step_distances;
};

OccupancyBlockDDA startOccupancyBlockDDA(float entry_distance)
{
    OccupancyBlockDDA dda;
    vec3 entry_position = camera.position + ray.direction * entry_distance;
    dda.last_coords = u_volume.blocked_dimensions - 1;
    dda.coords = clamp(positionToBlockCoords(entry_position), ivec3(0), dda.last_coords);
    dda.far_distances = blockCoordsToFarDistances(dda.coords);
    dda.step_distances = float(u_volume.block_size) * abs(ray.inv_direction);
    return dda;
}

bool advanceOccupancyBlockDDA(inout OccupancyBlockDDA dda, float exit_distance, ivec3 exit_step)
{
    dda.coords += exit_step * ray.signs;
    if (any(lessThan(dda.coords, ivec3(0))) || any(greaterThan(dda.coords, dda.last_coords))) return false;

    dda.far_distances = advanceBlockFarDistances(dda.far_distances, dda.step_distances, exit_distance, exit_step);
    return true;
}

// Clip the half-voxel block bounds to the volume for face shading and edge coverage.
void occupiedBlockBounds(ivec3 coords, out vec3 block_min, out vec3 block_max)
{
    block_min = vec3(coords * u_volume.block_size) - 0.5;
    block_max = block_min + float(u_volume.block_size);
    block_min = max(block_min, vec3(0.0));
    block_max = min(block_max, vec3(u_volume.dimensions));
}
