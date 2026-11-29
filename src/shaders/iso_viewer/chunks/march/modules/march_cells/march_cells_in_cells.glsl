
#include "./start_cell"

for (int i = 0; i < MAX_CELLS && max_cells != 0; i++)
{
    --max_cells;
    #include "./update_cell"
    #include "./intersected_cell"

    if (cell.intersected || cell.terminated) break;
}

#include "./end_cell"
