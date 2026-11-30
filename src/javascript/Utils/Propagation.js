export const propagationBudgets = { blocks: 'Max blocks', cells: 'Max cells', traces: 'Max traces' }

export function propagationBudgetActive(key, configs)
{
    if (key === 'blocks') return configs.skippingEnabled
    return key === (configs.marchingMethod === 'digitalDifferentialAnalyzer' ? 'cells' : 'traces')
}

export function propagationMaximums(defines)
{
    if (!defines.SKIPPING_ENABLED || defines.TRACE_SPACING === 1)
        return { blocks: defines.MAX_BLOCKS, cells: defines.MAX_CELLS, traces: defines.MAX_TRACES }

    const grouped = defines.SKIPPING_STRATEGY === 1
    // Each outer iteration can enter one fine loop, even if a group advances several blocks.
    const iterations = grouped ? defines.MAX_GROUPS : defines.MAX_BLOCKS
    return {
        blocks: grouped ? iterations * defines.MAX_BLOCKS_IN_GROUP : iterations,
        cells: iterations * defines.MAX_CELLS_IN_BLOCK,
        traces: iterations * defines.MAX_TRACES_IN_BLOCK,
    }
}
