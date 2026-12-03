import { Vector3 } from 'three'

// The offscreen target stores one RGBA pixel per row and event column.
// The first two columns are headers. See chunks/capture/write_capture.glsl.
export const captureHeaderColumns = 2
export const captureRows = 4
export const rgbaChannels = 4

// Keep these values aligned with capture_ray.glsl.
const rejectedCellKind = 6
const intervalKinds = {
    1: ['skipRegions', 'skip'],
    3: ['candidateBlocks', 'block'],
    4: ['testedCells', 'cell'],
    [rejectedCellKind]: ['testedCells', 'rejected'],
}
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
            emptyBlockVisits: value(1, 3, 0),
            bernsteinRejections: value(1, 3, 1),
            volumeFetches: value(1, 1, 0),
            occupancyFetches: value(1, 1, 1),
            distanceFetches: value(1, 1, 2),
        },
        skipRegions: [], candidateBlocks: [], testedCells: [], traceSamples: [], steps: [],
    }
    const eventCount = value(1, 0, 0)
    for (let index = 0; index < eventCount; index++)
    {
        const column = captureHeaderColumns + index
        const kind = value(column, 0, 3)
        const entry = value(column, 1, 3)
        if (kind === traceSampleKind)
        {
            const sample = { kind: 'sample', position: vector(column, 0), distance: entry }
            ray.traceSamples.push(sample)
            ray.steps.push(sample)
            continue
        }

        const interval = intervalKinds[kind]
        if (!interval) continue
        const [region, stepKind] = interval
        const exit = value(column, 2, 3)
        const record = {
            kind: stepKind,
            minimum: vector(column, 0).toArray(),
            maximum: vector(column, 1).toArray(),
            coords: vector(column, 2).toArray(),
            entry, exit,
            bernsteinRejected: kind === rejectedCellKind,
        }
        // Keep GPU event order and candidate intervals for stepping. The overview stops at the refined hit.
        ray.steps.push(record)
        const candidateAtHit = region !== 'skipRegions' && hitState === 1 && entry === end
        if ((entry >= end && !candidateAtHit) || exit <= ray.start) continue
        ray[region].push(exit > end ? { ...record, exit: end } : record)
    }
    if (hitState === 1) ray.steps.push({ kind: 'hit', position: ray.hit, distance: end })
    else if (hitState === 0) ray.steps.push({ kind: 'exit', distance: end })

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
