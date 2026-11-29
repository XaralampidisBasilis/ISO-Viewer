int max_cells = u_propagation.cells;

#if SKIPPING_ENABLED == 1
#include "./march_cells_in_blocks"

#else
#include "./march_cells_in_cells"
#endif
