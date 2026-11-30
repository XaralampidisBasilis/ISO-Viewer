#include "./sample_value"
#include "./sample_distance"
#include "./compute_gradient"
#include "./compute_curvatures"
#include "./compute_octant"
#include "./positionToCellCoords"
#include "./positionToBlockCoords"
#include "./snapTraceDistance"

#if SKIPPING_ENABLED == 1 && (SKIPPING_METHOD == 0 || MARCHING_METHOD == 0)
#include "./block_dda"
#endif

#if SKIPPING_ENABLED == 1 && MARCHING_METHOD == 0
#include "./startCellCoordsInBlock"
#endif

#if MARCHING_METHOD == 0
#include "./cell_dda"
#endif
