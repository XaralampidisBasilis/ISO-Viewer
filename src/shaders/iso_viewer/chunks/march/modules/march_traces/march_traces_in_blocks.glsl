
#include "../march_blocks/start_block"
#include "./start_trace"

#if SKIPPING_STRATEGY == 0
for (int k = 0; k < MAX_BLOCKS && max_blocks != 0; k++)
#else
for (int k = 0; k < MAX_GROUPS && max_blocks != 0; k++)
#endif
{
    #include "../march_blocks/advance_blocks"

    if (!(block.occupied || block.terminated)) continue;

    if (max_traces == 0) break;

    #include "./start_trace"

    for (int i = 0; i < MAX_TRACES_IN_BLOCK && max_traces != 0; i++)
    {
        --max_traces;
        #include "./update_trace"
        #include "./intersected_trace"

        if (trace.intersected || trace.terminated || trace.distance > block.exit_distance) break;
    }   

    if (trace.intersected || trace.terminated) break; 

    if (max_traces == 0 && (!block.occupied || trace.distance >= ray.end_distance || trace.distance < block.exit_distance)) break;
}

#include "./end_trace"
