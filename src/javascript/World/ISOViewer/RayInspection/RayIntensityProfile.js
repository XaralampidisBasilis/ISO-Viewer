import { spanColorKeys } from './RayInspectionColors'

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

/** Match the MIP inspector's profile, marking ISO's first crossing rather than a maximum. */
export function drawRayProfile(canvas, profile, ray, spans, tuning)
{
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not draw the ray intensity profile.')

    const { values, length, hitValue } = profile
    const { hitDistance, isovalue, mmPerStep } = ray
    const { width, height } = canvas
    const left = 42, right = width - 12, top = 18, bottom = height - 20
    const minimum = Math.min(0, ...values, hitValue)
    const maximum = Math.max(1, ...values, hitValue)
    const x = distance => length > 0 ? left + distance / length * (right - left) : left
    const y = value => bottom - (value - minimum) / (maximum - minimum) * (bottom - top)
    const distanceAt = distance => (distance - ray.volumeEntry) * mmPerStep
    const ticks = distanceTicks(length).map(tick => ({ ...tick, x: x(tick.distance) }))

    context.clearRect(0, 0, width, height)
    context.font = '19px system-ui'
    context.textBaseline = 'middle'
    context.fillStyle = '#dfd7dd'
    for (const label of [0, 0.5, 1]) context.fillText(label, 3, y(label))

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
    for (const value of [0.25, 0.5, 0.75])
    {
        context.moveTo(left, y(value))
        context.lineTo(right, y(value))
    }
    context.stroke()

    context.strokeStyle = tuning.hitColor
    context.lineWidth = tuning.isovalueWidth
    context.beginPath()
    context.moveTo(left, y(isovalue))
    context.lineTo(right, y(isovalue))
    context.stroke()

    context.strokeStyle = '#d9dfd7'
    context.lineWidth = 3
    context.beginPath()
    values.forEach((value, index) =>
    {
        const px = left + index / (values.length - 1) * (right - left)
        context.lineTo(px, y(value))
    })
    context.stroke()
    context.restore()

    context.strokeStyle = '#79717a'
    context.lineWidth = 1
    context.strokeRect(left, top, right - left, bottom - top)
    context.beginPath()
    for (const tick of ticks)
    {
        context.moveTo(tick.x, bottom)
        context.lineTo(tick.x, bottom + 7)
    }
    for (const value of [0, 0.5, 1])
    {
        context.moveTo(left - 7, y(value))
        context.lineTo(left, y(value))
    }
    context.stroke()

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
