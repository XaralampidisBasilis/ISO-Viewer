#include "../march_blocks/start_block"

#if SKIPPING_STRATEGY == 0
for (int k = 0; k < MAX_BLOCKS && max_blocks != 0; k++)
#else
for (int k = 0; k < MAX_GROUPS && max_blocks != 0; k++)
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

    if (max_cells == 0) break;
    if (block.exit_distance <= block.entry_distance) continue;

    #include "./start_cell"
    float block_end = min(block.exit_distance, ray.end_distance);

    for (int i = 0; i < MAX_CELLS_IN_BLOCK && max_cells != 0; i++)
    {
        --max_cells;
        #include "./update_cell"
        #include "./intersected_cell"

        if (cell.intersected || cell.exit_distance >= block_end) break;
    }

    cell.terminated = cell.exit_distance >= ray.end_distance;
    if (cell.intersected || cell.terminated) break;
    if (max_cells == 0 && cell.exit_distance < block_end) break;
}

#include "./end_cell"
