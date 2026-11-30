#if MARCHING_METHOD == 0
if (single_block_step)
{
    block.coords += block.exit_normal * ray.signs;
    block_far_distances = advanceBlockFarDistances(block_far_distances, block_step_distances, block.exit_distance, block.exit_normal);
}
else
{
    ivec3 exit_coords = rayGridCoords(block.exit_position, block.exit_distance, u_volume.block_size);
    ivec3 skipped_coords = block.coords + block.skip_coords * ray.signs;
    block.coords = mmix(exit_coords, skipped_coords, block.exit_normal);
    block_far_distances = blockCoordsToFarDistances(block.coords);
}
#else
ivec3 exit_coords = positionToBlockCoords(block.exit_position);
ivec3 skipped_coords = block.coords + block.skip_coords * ray.signs;
block.coords = mmix(exit_coords, skipped_coords, block.exit_normal);
#endif
