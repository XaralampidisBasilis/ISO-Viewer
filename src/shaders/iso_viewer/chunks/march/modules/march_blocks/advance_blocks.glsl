// Execute one coarse advance, or a bounded group of advances under the same budget.
// In grouped mode, return to the fine marcher as soon as a candidate or ray end is found.

#if SKIPPING_STRATEGY == 1
#if DEBUG_ENABLED == 1
stats.num_groups += 1;
#endif

for (int j = 0; j < MAX_BLOCKS_IN_GROUP && max_blocks != 0; j++)
{
    --max_blocks;
    #include "./update_block"
    if (block.occupied || block.terminated) break;
}
#else
--max_blocks;
#include "./update_block"
#endif
