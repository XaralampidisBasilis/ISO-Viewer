import { hitColor, hitRingColor, isovalueColor, skipStartColor, spanColors } from './RayInspectionColors'

/** Match the MIP inspector's profile, marking ISO's first crossing rather than a maximum. */
export function drawRayProfile(canvas, profile, ray, spans)
{
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not draw the ray intensity profile.')

    const { values, length, hitValue } = profile
    const { hitDistance, isovalue, mmPerStep } = ray
    const { width, height } = canvas
    const left = 42, right = width - 12, top = 18, bottom = height - 20
    const minimum = Math.min(0, ...values, hitValue)
    const maximum = Math.max(1, ...values, hitValue)
    const x = distance => left + distance / length * (right - left)
    const y = value => bottom - (value - minimum) / (maximum - minimum) * (bottom - top)
    const distanceAt = distance => (distance - ray.volumeEntry) * mmPerStep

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
        const color = kind === 'skipped' && ray.occupancySkipping ? skipStartColor : spanColors[kind]
        shadeInterval(entry, exit, `${color}40`)
    }

    context.strokeStyle = isovalueColor
    context.lineWidth = 4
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
    if (ray.hitState !== 1) return

    const hitX = Math.max(left, Math.min(right, x(hitDistance)))
    const hitY = y(hitValue)
    context.fillStyle = hitColor
    context.strokeStyle = hitRingColor
    context.lineWidth = 2
    context.beginPath()
    context.arc(hitX, hitY, 7.5, 0, Math.PI * 2)
    context.fill()
    context.stroke()
}
