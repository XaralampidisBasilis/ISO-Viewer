
// Decode per-axis extents from the distance grid for the ray octant.
block.skip_coords = sample_distance_extended_anisotropic(block.coords, ray.octant, block.occupied);
block.skip_coords = max(block.skip_coords, 1);

// Build inclusive bounds from counts that include the current block.
block.min_coords = block.coords - (block.skip_coords - 1);
block.max_coords = block.coords + (block.skip_coords - 1);

#include "./update_distance_block"
