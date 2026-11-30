
// Initialize one cell run at the ray or block entry. The first update promotes
// this seeded exit to the first cell's entry.
#if SKIPPING_ENABLED == 1
cell.exit_distance = block.entry_distance;
cell.exit_position = block.entry_position;
cell.coords = startCellCoordsInBlock(block.current_coords, cell.exit_position, cell.exit_distance);

#else
cell.exit_distance = ray.start_distance;
cell.exit_position = ray.start_position;
cell.coords = positionToCellCoords(cell.exit_position);
#endif

vec3 cell_far_distances = cellCoordsToFarDistances(cell.coords);
vec3 cell_step_distances = abs(ray.inv_direction);

// Seed the entry residual and retain the tricubic feature vector for reuse.
#if INTERPOLATION_METHOD == 0
cubic.residuals[3] = sample_residue_trilinear(cell.exit_position);

#elif INTERPOLATION_METHOD == 1
quintic.residuals[3] = sample_residue_tricubic(cell.exit_position, quintic.features[3]);
#endif

