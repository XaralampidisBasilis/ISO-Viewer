import { spanColorKeys } from './RayInspectionColors'

export function rayProfilePlot({ width, height })
{
    return { left: 38, right: width - 16, top: 17, bottom: height - 16 }
}

function distanceTicks(length)
{
    const ticks = [{ distance: 0, label: '0.00' }]
    if (!(length > 0)) return ticks

    const target = length / 4
    const exponent = Math.floor(Math.log10(target))
    const magnitude = 10 ** exponent
    const factor = [1, 2, 2.5, 5, 10].find(value => value >= target / magnitude)
    const step = factor * magnitude
    const decimals = Math.max(0, (factor === 2.5 ? 1 : 0) - exponent)

    // Leave room between the last regular tick and the exact volume exit label.
    for (let distance = step; distance <= length * 0.82; distance += step)
        ticks.push({ distance, label: String(Number(distance.toFixed(decimals))) })

    ticks.push({ distance: length, label: length.toFixed(2) })
    return ticks
}

/** Draw the intensity along the full volume interval and mark the first hit. */
export function drawRayProfile(canvas, profile, ray, spans, tuning)
{
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not draw the ray intensity profile.')

    const { values, length, hitValue } = profile
    const { hitDistance, isovalue, mmPerStep } = ray
    const { width, height } = canvas
    const { left, right, top, bottom } = rayProfilePlot(canvas)
    const minimum = Math.min(0, ...values, hitValue)
    const maximum = Math.max(1, ...values, hitValue)
    const x = distance => length > 0 ? left + distance / length * (right - left) : left
    const y = value => bottom - (value - minimum) / (maximum - minimum) * (bottom - top)
    const distanceAt = distance => (distance - ray.volumeEntry) * mmPerStep
    const ticks = distanceTicks(length).map(tick => ({ ...tick, x: x(tick.distance) }))

    context.clearRect(0, 0, width, height)
    context.save()
    context.beginPath()
    context.rect(left, top, right - left, bottom - top)
    context.clip()

    const shadeInterval = (entry, exit, color) =>
    {
        if (exit <= entry) return
        const a = x(distanceAt(entry))
        const b = x(distanceAt(exit))
        context.fillStyle = color
        context.fillRect(a, top, b - a, bottom - top)
    }

    for (const { entry, exit, kind } of spans)
    {
        if (kind === 'unclassified') continue
        const color = tuning[spanColorKeys[kind]]
        shadeInterval(entry, exit, `${color}40`)
    }

    context.strokeStyle = '#dfd7dd25'
    context.lineWidth = 1
    context.beginPath()
    for (const tick of ticks.slice(1, -1))
    {
        context.moveTo(tick.x, top)
        context.lineTo(tick.x, bottom)
    }
    context.moveTo(left, y(0.5))
    context.lineTo(right, y(0.5))
    context.stroke()

    context.strokeStyle = tuning.hitColor
    context.lineWidth = tuning.isovalueWidth
    context.beginPath()
    context.moveTo(left, y(isovalue))
    context.lineTo(right, y(isovalue))
    context.stroke()

    drawIntensityCurve(context, values, length, x, y, distanceAt(ray.start), distanceAt(ray.end),
        ray.hitState === 1 ? hitValue : null)
    context.restore()

    context.strokeStyle = '#6d646c'
    context.lineWidth = 1.5
    context.strokeRect(left, top, right - left, bottom - top)

    const axis = ticks.map(({ label, x: position }) => ({ label, position: 100 * position / width }))
    if (ray.hitState !== 1) return axis

    const hitX = Math.max(left, Math.min(right, x(hitDistance)))
    const hitY = y(hitValue)
    context.fillStyle = tuning.hitColor
    context.strokeStyle = tuning.hitRingColor
    context.lineWidth = 2
    context.beginPath()
    context.arc(hitX, hitY, tuning.profileHitRadius, 0, Math.PI * 2)
    context.fill()
    context.stroke()
    return axis
}

function drawIntensityCurve(context, values, length, x, y, entry, exit, hitValue)
{
    const last = values.length - 1
    if (last < 1 || length <= 0) return

    const indexAt = distance => Math.max(0, Math.min(last, distance / length * last))
    const xAt = index => x(index / last * length)
    const valueAt = index =>
    {
        const lower = Math.floor(index)
        const upper = Math.ceil(index)
        return values[lower] + (index - lower) * (values[upper] - values[lower])
    }

    const stroke = (start, end, startValue, endValue) =>
    {
        if (end <= start) return
        context.beginPath()
        context.moveTo(xAt(start), y(startValue))
        for (let index = Math.floor(start) + 1; index < end; index++)
            context.lineTo(xAt(index), y(values[index]))
        context.lineTo(xAt(end), y(endValue))
        context.stroke()
    }

    // Split at the exact march bounds, which can fall between profile samples.
    const start = indexAt(entry)
    const end = indexAt(exit)
    const endValue = hitValue ?? valueAt(end)
    const startValue = start === end ? endValue : valueAt(start)
    context.strokeStyle = '#d9dfd7'
    context.lineWidth = 3
    context.lineJoin = 'round'
    stroke(start, end, startValue, endValue)

    context.globalAlpha = 0.22
    context.setLineDash([6, 4])
    stroke(0, start, values[0], startValue)
    stroke(end, last, endValue, values[last])
}
