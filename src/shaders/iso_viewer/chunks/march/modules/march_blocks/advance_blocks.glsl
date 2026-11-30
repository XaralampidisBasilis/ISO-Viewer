// Execute one coarse advance, or a bounded group of advances under the same budget.
// In grouped mode, return to the fine marcher as soon as a candidate or ray end is found.

#if SKIPPING_STRATEGY == 1
PROPAGATION_ONLY(--max_groups;)
#if DEBUG_ENABLED == 1
stats.num_groups += 1;
#endif

for (int j = 0; j < MAX_BLOCKS_IN_GROUP PROPAGATION_CONDITION(max_blocks); j++)
{
    PROPAGATION_ONLY(--max_blocks;)
    #include "./update_block"
    if (block.occupied || block.terminated) break;
}
#else
PROPAGATION_ONLY(--max_blocks;)
#include "./update_block"
#endif
