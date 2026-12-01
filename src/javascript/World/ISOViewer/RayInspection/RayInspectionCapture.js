import { Vector3 } from 'three'

// The offscreen target stores one RGBA pixel per row and event column.
// The first two columns are headers. See chunks/capture/write_capture.glsl.
export const captureHeaderColumns = 2
export const captureRows = 4
export const rgbaChannels = 4

// Keep these values aligned with capture_ray.glsl.
const rejectedCellKind = 6
const intervalKinds = { 1: 'skipRegions', 3: 'candidateBlocks', 4: 'testedCells', [rejectedCellKind]: 'testedCells' }
const traceSampleKind = 5
const boundsTolerance = 1e-4

export function decodeRayCapture({ data, width }, settings, spacing)
{
    const pixelOffset = (column, row) => (row * width + column) * rgbaChannels
    const value = (column, row, component) => data[pixelOffset(column, row) + component]
    const vector = (column, row) => new Vector3().fromArray(data, pixelOffset(column, row))
    const direction = vector(0, 1)
    const hitState = value(0, 2, 3)
    const volumeEntry = value(0, 3, 0)
    const end = hitState === 1 ? value(0, 3, 2) : value(0, 1, 3)
    const mmPerStep = direction.clone().multiply(spacing).length() * 1000
    const ray = {
        ...settings, direction, hitState, volumeEntry, end, mmPerStep,
        origin: vector(0, 0),
        hit: vector(0, 2),
        start: value(0, 0, 3),
        volumeExit: value(0, 3, 1),
        hitDistance: (end - volumeEntry) * mmPerStep,
        bounds: value(1, 2, 2) === 1 ? { start: value(1, 2, 0), end: value(1, 2, 1) } : null,
        stats: {
            cellVisits: value(1, 0, 1),
            traceSteps: value(1, 0, 2),
            blockVisits: value(1, 0, 3),
            volumeFetches: value(1, 1, 0),
            occupancyFetches: value(1, 1, 1),
            distanceFetches: value(1, 1, 2),
        },
        skipRegions: [], candidateBlocks: [], testedCells: [], traceSamples: [],
    }
    const eventCount = value(1, 0, 0)
    for (let index = 0; index < eventCount; index++)
    {
        const column = captureHeaderColumns + index
        const kind = value(column, 0, 3)
        const entry = value(column, 1, 3)
        if (kind === traceSampleKind)
        {
            ray.traceSamples.push({ position: vector(column, 0), distance: entry })
            continue
        }

        const exit = value(column, 2, 3)
        const region = intervalKinds[kind]
        // A cell or block beginning at the hit still contributes its wireframe.
        const candidateAtHit = region !== 'skipRegions' && hitState === 1 && entry === end
        const records = ray[region]
        if (!records || (entry >= end && !candidateAtHit) || exit <= ray.start) continue
        records.push({
            minimum: vector(column, 0).toArray(),
            maximum: vector(column, 1).toArray(),
            coords: vector(column, 2).toArray(),
            entry, exit: Math.min(exit, end),
            bernsteinRejected: kind === rejectedCellKind,
        })
    }

    Object.assign(ray, traversalSpans(ray))
    ray.uniqueBlocks = distinctRegions(ray.candidateBlocks)
    const uniqueCells = distinctRegions(ray.testedCells)
    ray.uniqueTestedCells = uniqueCells.filter(cell => !cell.bernsteinRejected)
    ray.uniqueRejectedCells = uniqueCells.filter(cell => cell.bernsteinRejected)
    if (ray.hitState === 1 && ray.skippingEnabled && ray.usesCells)
    {
        const hit = ray.hit.toArray()
        const containsHit = ({ minimum, maximum }) => hit.every((value, axis) =>
            value >= minimum[axis] - boundsTolerance && value <= maximum[axis] + boundsTolerance)
        ray.hitOutsideCandidateBlocks = uniqueCells.some(containsHit) && !ray.uniqueBlocks.some(containsHit)
    }

    ray.skippedCount = countVisibleSkips(ray)
    return ray
}

function distinctRegions(regions)
{
    const distinct = new Map()
    for (const region of regions)
    {
        const key = region.coords.join(',')
        // A cell revisited across blocks stays lagoon if any visit ran the root test.
        if (region.bernsteinRejected && distinct.get(key)?.bernsteinRejected === false) continue
        distinct.set(key, region)
    }
    return [...distinct.values()]
}

/** Count skips that contribute to the classified path, which can end inside a region. */
function countVisibleSkips(ray)
{
    const skippedSpans = ray.spans.filter(span => span.kind === 'skipped')
    let count = 0
    let index = 0
    for (const { entry, exit } of [...ray.skipRegions].sort((a, b) => a.entry - b.entry))
    {
        while (index < skippedSpans.length && skippedSpans[index].exit <= entry) index++
        if (index < skippedSpans.length && skippedSpans[index].entry < exit) count++
    }
    return count
}

// Partition the ray into disjoint spans. Fine cell tests take precedence over
// coarse regions, including the terminal march through an empty region.
function traversalSpans(ray)
{
    const spans = []
    if (ray.end <= ray.start || ray.hitState < 0) return { spans, coarseSpans: spans }

    const kinds = ['unclassified', 'skipped', 'candidate', 'tested']
    const endpoints = []
    const add = (regions, kind) =>
    {
        for (const { entry, exit } of regions)
        {
            if (exit <= entry) continue
            endpoints.push({ distance: entry, kind, delta: 1 }, { distance: exit, kind, delta: -1 })
        }
    }
    add([{ entry: ray.start, exit: ray.end }], 0)
    add(ray.skipRegions, 1)
    add(ray.candidateBlocks, 2)
    add(ray.testedCells, 3)

    const active = [0, 0, 0, 0]
    const coarseSpans = []
    const append = (list, entry, exit, kind) =>
    {
        const previous = list.at(-1)
        if (previous?.kind === kind) previous.exit = exit
        else list.push({ entry, exit, kind })
    }
    let entry = ray.start
    for (const { distance, kind, delta } of endpoints.sort((a, b) => a.distance - b.distance))
    {
        if (distance > entry)
        {
            const kind = kinds[active.findLastIndex(count => count > 0)]
            append(spans, entry, distance, kind)
            // Hidden cell tests fall back to candidate coverage. Keep any
            // tested intervals outside candidate blocks distinct from skips.
            const coarseKind = kind === 'tested' ? (active[2] > 0 ? 'candidate' : 'unclassified') : kind
            append(coarseSpans, entry, distance, coarseKind)
        }
        active[kind] += delta
        entry = distance
    }
    return { spans, coarseSpans: ray.testedCells.length ? coarseSpans : spans }
}
