// Cell DDA over the active ray when skipping is disabled. Walk in increasing distance
// and stop at the first qualifying cell or the traversal limit.

#include "./start_cell"

for (int i = 0; i < MAX_CELLS PROPAGATION_CONDITION(max_cells); i++)
{
    PROPAGATION_ONLY(--max_cells;)
    #include "./update_cell"
    #include "./intersected_cell"

    if (cell.intersected || cell.terminated) break;
}
