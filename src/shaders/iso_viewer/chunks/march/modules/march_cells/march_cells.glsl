// Cell DDA dispatch for polynomial intersection tests. The fine budget is per ray,
// including when the block loop restarts the cell cursor.

PROPAGATION_ONLY(int max_cells = u_propagation.cells;)

#if SKIPPING_ENABLED == 1
#include "./march_cells_in_blocks"

#else
#include "./march_cells_in_cells"
#endif
