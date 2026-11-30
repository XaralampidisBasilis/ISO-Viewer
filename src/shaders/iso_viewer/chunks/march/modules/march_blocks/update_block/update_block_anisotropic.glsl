
// Fetch one Chebyshev radius for the ray's octant and ensure forward progress.
block.skip_coords = sample_distance_anisotropic(block.coords, ray.octant, block.occupied);
block.skip_coords = max(block.skip_coords, 1);

// Form inclusive bounds. The ray only travels through the guaranteed octant.
block.min_coords = block.coords - (block.skip_coords - 1);
block.max_coords = block.coords + (block.skip_coords - 1);

#include "./update_distance_block"
