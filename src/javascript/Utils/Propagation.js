export const propagationBudgets = { groups: 'Max groups', blocks: 'Max blocks', cells: 'Max cells', traces: 'Max traces' }

export function propagationBudgetActive(key, configs)
{
    if (key === 'groups') return configs.skippingEnabled && configs.skippingStrategy === 'multipleBlocks'
    if (key === 'blocks') return configs.skippingEnabled
    const dda = configs.marchingMethod === 'digitalDifferentialAnalyzer'
    if (key === 'cells') return dda || configs.traceSpacing === 'perCell'
    return !dda
}

export function propagationMaximums(defines)
{
    if (!defines.SKIPPING_ENABLED || defines.TRACE_SPACING === 1)
        return { groups: defines.MAX_GROUPS, blocks: defines.MAX_BLOCKS, cells: defines.MAX_CELLS, traces: defines.MAX_TRACES }

    const grouped = defines.SKIPPING_STRATEGY === 1
    // Each outer iteration can enter one fine loop, even if a group advances several blocks.
    const iterations = grouped ? defines.MAX_GROUPS : defines.MAX_BLOCKS
    return {
        groups: defines.MAX_GROUPS,
        blocks: grouped ? iterations * defines.MAX_BLOCKS_IN_GROUP : iterations,
        cells: iterations * defines.MAX_CELLS_IN_BLOCK,
        traces: iterations * defines.MAX_TRACES_IN_BLOCK,
    }
}
