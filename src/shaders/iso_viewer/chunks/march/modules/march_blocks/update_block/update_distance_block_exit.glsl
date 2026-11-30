// Resolve the exit of the decoded skip box. The polynomial path maintains a
// face cache for adjacent steps. Trace paths evaluate the box planes directly.

bool single_block_step = all(equal(block.skip_coords, ivec3(1)));
vec3 block_far_planes = blockBoundsToFarPlanes(block.min_position, block.max_position);

#if MARCHING_METHOD == 0

// A larger distance-map step changes the box and invalidates cached face distances.
if (!single_block_step)
    block_far_distances = blockPlanesToFarDistances(block_far_planes);

block.exit_distance = intersectBlockFarDistances(block_far_planes, block_far_distances, block.exit_normal);

#else

vec3 far_distances = blockPlanesToFarDistances(block_far_planes);
block.exit_distance = mmin(far_distances);
block.exit_normal = ivec3(equal(far_distances, vec3(block.exit_distance)));

#endif
