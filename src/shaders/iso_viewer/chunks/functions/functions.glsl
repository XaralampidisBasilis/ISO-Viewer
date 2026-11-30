// Viewer sampling and geometry helpers. Compile only the DDA and interpolation
// functions required by the selected traversal variants.

#include "./sample_value"
#include "./sample_distance"
#include "./compute_gradient"
#include "./compute_curvatures"
#include "./compute_octant"
#include "./positionToCellCoords"
#include "./positionToBlockCoords"
#include "./snapTraceDistance"

#if SKIPPING_ENABLED == 1 || TRACE_SPACING == 1
#include "./block_dda"
#endif

#if SKIPPING_ENABLED == 1 && (MARCHING_METHOD == 0 || TRACE_SPACING == 1)
#include "./startCellCoordsInBlock"
#endif

#if MARCHING_METHOD == 0 || TRACE_SPACING == 1
#include "./cell_dda"
#endif
