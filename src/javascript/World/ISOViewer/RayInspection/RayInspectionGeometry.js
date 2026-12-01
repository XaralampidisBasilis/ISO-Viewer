const boxEdges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
    [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]

export function appendBox(positions, minimum, maximum, dimensions, edges)
{
    const corners = Array.from({ length: 8 }, (_, corner) => dimensions.map((size, axis) =>
        (corner & (1 << axis) ? maximum[axis] : minimum[axis]) / size - 0.5))

    for (const [a, b] of boxEdges)
    {
        if (edges)
        {
            const key = `${corners[a].join(',')}:${corners[b].join(',')}`
            if (edges.has(key)) continue
            edges.add(key)
        }
        positions.push(...corners[a], ...corners[b])
    }
}

/** Intersect the ray line against each axis-aligned slab in grid space. */
export function boxCrossingDistances(origin, direction, { minimum, maximum })
{
    let entry = -Infinity
    let exit = Infinity
    for (const [axis, component] of ['x', 'y', 'z'].entries())
    {
        const start = origin[component]
        const step = direction[component]
        if (step === 0)
        {
            if (start < minimum[axis] || start > maximum[axis]) return []
            continue
        }

        const near = (minimum[axis] - start) / step
        const far = (maximum[axis] - start) / step
        entry = Math.max(entry, Math.min(near, far))
        exit = Math.min(exit, Math.max(near, far))
        if (entry >= exit) return []
    }

    return [entry, exit]
}

/** Split matching path spans at highlight boundaries while retaining their base kind. */
export function splitPathSpans(spans, kind, intervals, highlight)
{
    if (!intervals.length) return spans

    intervals.sort((a, b) => a.entry - b.entry)
    const result = []
    let index = 0
    for (const span of spans)
    {
        if (span.kind !== kind)
        {
            result.push(span)
            continue
        }

        let entry = span.entry
        const { exit } = span
        while (index < intervals.length && intervals[index].entry < exit)
        {
            const interval = intervals[index]
            const start = Math.max(entry, interval.entry)
            const end = Math.min(exit, interval.exit)
            if (start < end)
            {
                if (entry < start) result.push({ entry, exit: start, kind })
                result.push({ entry: start, exit: end, kind, highlight })
                entry = end
            }
            if (interval.exit > exit) break
            index++
        }
        if (entry < exit) result.push({ entry, exit, kind })
    }
    return result
}
