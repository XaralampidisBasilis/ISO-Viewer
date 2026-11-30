if (single_block_step)
{
    block.coords += block.exit_normal * ray.signs;
    #if MARCHING_METHOD == 0
    block_far_distances = advanceBlockFarDistances(block_far_distances, block_step_distances, block.exit_distance, block.exit_normal);
    #endif
}
else
{
    // Use the skip count on crossed axes. Resolve the other axes from the exact exit.
    ivec3 exit_coords = rayGridCoords(block.exit_position, block.exit_distance, u_volume.block_size);
    ivec3 skipped_coords = block.coords + block.skip_coords * ray.signs;
    block.coords = mmix(exit_coords, skipped_coords, block.exit_normal);
    #if MARCHING_METHOD == 0
    block_far_distances = blockCoordsToFarDistances(block.coords);
    #endif
}
