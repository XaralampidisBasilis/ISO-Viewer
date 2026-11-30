// Coarse-to-fine polynomial traversal. Test exact cell intervals inside candidate blocks.

#include "../march_blocks/start_block"

#if SKIPPING_STRATEGY == 0
for (int k = 0; k < MAX_BLOCKS PROPAGATION_CONDITION(max_blocks); k++)
#else
for (int k = 0; k < MAX_GROUPS PROPAGATION_CONDITION(max_groups) PROPAGATION_CONDITION(max_blocks); k++)
#endif
{
    #include "../march_blocks/advance_blocks"

    if (!block.occupied)
    {
        if (block.terminated)
        {
            cell.terminated = true;
            break;
        }
        continue;
    }

    // The last affordable block can still run its fine tests.
    PROPAGATION_ONLY(if (max_cells == 0) break;)
    if (block.exit_distance <= block.entry_distance) continue;

    #include "./start_cell"
    // The limit stops DDA after the cell covering it. The polynomial still spans the exact cell.
    float block_end = min(block.exit_distance, ray.end_distance);

    for (int i = 0; i < MAX_CELLS_IN_BLOCK PROPAGATION_CONDITION(max_cells); i++)
    {
        PROPAGATION_ONLY(--max_cells;)
        #include "./update_cell"
        #include "./intersected_cell"

        if (cell.intersected || cell.exit_distance >= block_end) break;
    }

    cell.terminated = cell.exit_distance >= ray.end_distance;
    if (cell.intersected || cell.terminated) break;
    PROPAGATION_ONLY(if (max_cells == 0 && cell.exit_distance < block_end) break;)
}
