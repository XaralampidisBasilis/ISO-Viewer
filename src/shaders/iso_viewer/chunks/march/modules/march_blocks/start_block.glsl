// Seed the block cursor at the active ray entry. Grid-plane tests choose the
// first block even when the reconstructed position rounds across a face.
int max_blocks = u_propagation.blocks;
block.exit_distance = ray.start_distance;
block.exit_position = ray.start_position;

block.entry_distance = block.exit_distance;
block.entry_position = block.exit_position;

block.coords = rayGridCoords(block.exit_position, block.exit_distance, u_volume.block_size);

#if SKIPPING_METHOD == 0 || MARCHING_METHOD == 0
vec3 block_far_distances = blockCoordsToFarDistances(block.coords);
vec3 block_step_distances = float(u_volume.block_size) * abs(ray.inv_direction);
#endif
