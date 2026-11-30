// With skipping on, both trace spacing modes share this coarse loop.
// Occupied blocks run either fixed steps or cell DDA followed by equal steps per cell.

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
            trace.terminated = true;
            break;
        }
        continue;
    }

    // Fine traversal owns only the candidate span up to the active ray limit.
    PROPAGATION_ONLY(if (max_traces == 0) break;)
    float trace_end = min(block.exit_distance, ray.end_distance);
    if (trace_end <= block.entry_distance) continue;

    #if TRACE_SPACING == 1
    PROPAGATION_ONLY(if (max_cells == 0) break;)
    float cell_entry = block.entry_distance;
    ivec3 cell_coords = startCellCoordsInBlock(block.current_coords, block.entry_position, cell_entry);
    #include "./sample_cell_segments"

    #else
    #include "./start_trace"

    // One extra iteration allows for rounding at the last full step.
    for (int i = 0; i <= MAX_TRACES_IN_BLOCK PROPAGATION_CONDITION(max_traces); i++)
    {
        PROPAGATION_ONLY(--max_traces;)
        #include "./update_trace"
        #include "./intersected_trace"

        if (trace.intersected || trace.distance >= trace_end) break;
    }
    #endif

    trace.terminated = trace.distance >= ray.end_distance;
    if (trace.intersected || trace.terminated) break;
    // A partially sampled block stops here so the march cannot jump over unchecked samples.
    PROPAGATION_ONLY(if (max_traces == 0 && trace.distance < trace_end) break;)
    #if TRACE_SPACING == 1
    PROPAGATION_ONLY(if (max_cells == 0 && trace.distance < trace_end) break;)
    #endif
}
