
// Fetch the direction-independent Chebyshev radius and ensure forward progress.
block.skip_coords = sample_distance_isotropic(block.coords, block.occupied);
block.skip_coords = max(block.skip_coords, 1);

// The decoded count includes the current block.
block.min_coords = block.coords - (block.skip_coords - 1);
block.max_coords = block.coords + (block.skip_coords - 1);

#include "./update_distance_block"
