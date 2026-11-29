
#include "../march_blocks/start_block"
#include "./start_cell"

#if SKIPPING_STRATEGY == 0
for (int k = 0; k < MAX_BLOCKS && max_blocks != 0; k++)
#else
for (int k = 0; k < MAX_GROUPS && max_blocks != 0; k++)
#endif
{
    #include "../march_blocks/advance_blocks"

    if (!(block.occupied || block.terminated)) continue;

    if (max_cells == 0) break;

    #include "./start_cell"

    for (int i = 0; i < MAX_CELLS_IN_BLOCK && max_cells != 0; i++)
    {
        --max_cells;
        #include "./update_cell"
        #include "./intersected_cell"

        if (cell.intersected || cell.terminated || cell.exit_distance > block.exit_distance) break;
    }   

    if (cell.intersected || cell.terminated) break;

    if (max_cells == 0)
    {
        if (!block.occupied || cell.exit_distance >= ray.end_distance) break;

        // Distance maps inflate block bounds. Coverage ends at the actual block face.
        float block_face = mmin(blockCoordsToFarDistances(block.current_coords));
        if (cell.exit_distance < block_face) break;
    }
}

#include "./end_cell"
