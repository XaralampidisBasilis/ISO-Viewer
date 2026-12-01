import { Color, Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { cubePalette } from './CubePalette'

const size = 104
const center = size / 2
const radius = 37
const markerRadius = 33
const fullTurn = 2 * Math.PI
const axisNames = ['X', 'Y', 'Z']
const axisColorKeys = ['xColor', 'yColor', 'zColor']

export const cameraSphereDefaults = Object.freeze({
    scale: 120,
    sphereColor: null,
    sphereOpacity: 80,
    pointRadius: 4.4,
    depthSize: 0,
    rearPointOpacity: 40,
    hitArea: 12,
    ringWidth: 1.4,
    frontRingOpacity: 60,
    rearRingOpacity: 60,
    highlightSize: 84,
    highlightGlow: 7,
    xColor: '#fb868b',
    yColor: '#82d59e',
    zColor: '#84b9ff',
    viewportFit: 100,
})

export const cameraPresetAxes = [
    new Vector3(1, 0, 0),
    new Vector3(-1, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(0, -1, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 0, -1),
]
for (const x of [-1, 1])
{
    for (const y of [-1, 1])
    {
        for (const z of [-1, 1]) cameraPresetAxes.push(new Vector3(x, y, z))
    }
}

const ringBases = axisNames.map((_, axis) =>
{
    const u = new Vector3().setComponent((axis + 1) % 3, 1)
    const v = new Vector3().setComponent((axis + 2) % 3, 1)
    return { u, v }
})

function ringArc(u, v, start, span)
{
    const path = new Path2D()
    const steps = span === fullTurn ? 64 : 32
    for (let step = 0; step <= steps; step++)
    {
        const angle = start + span * step / steps
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const x = center + radius * (u.x * cos + v.x * sin)
        const y = center - radius * (u.y * cos + v.y * sin)
        if (step === 0) path.moveTo(x, y)
        else path.lineTo(x, y)
    }
    return path
}

export default class CameraSphereArray
{
    constructor(canvas, align, signal)
    {
        this.canvas = canvas
        this.control = canvas.parentElement
        this.tuning = { ...cameraSphereDefaults }
        this.setTuning({})
        this.context = canvas.getContext('2d')
        this.context?.scale(canvas.width / size, canvas.height / size)
        this.rotation = new Quaternion()
        this.volumeSize = new Vector3()
        this.physicalSize = new Vector3()
        this.view = new Matrix3()
        this.projected = new Vector3()
        this.views = cameraPresetAxes.map(axes =>
        {
            const direction = new Vector3()
            const components = axes.toArray()
            const sides = components.flatMap((sign, axis) => sign ? [(sign > 0 ? '+' : '−') + axisNames[axis]] : [])
            const positiveAxis = sides.length === 1 ? components.indexOf(1) : -1
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'benchmark-camera-point'
            const name = sides.length === 3 ? 'Diagonal' : { '+Z': 'Top', '−Z': 'Bottom' }[sides[0]] ?? 'Face'
            button.title = `${name} view (${sides.join(', ')})`
            button.setAttribute('aria-label', button.title)
            button.addEventListener('click', event =>
            {
                if (!this.control.hidden && !button.hidden) align(direction, event.detail > 0)
            }, { signal })
            this.control.append(button)
            return { axes, direction, button, positiveAxis }
        })
    }

    setTuning(values)
    {
        Object.assign(this.tuning, values)
        const { scale, hitArea, highlightSize, highlightGlow } = this.tuning
        this.control.style.setProperty('--camera-sphere-scale', scale / 100)
        this.control.style.setProperty('--camera-sphere-hit-area', `${hitArea}%`)
        this.control.style.setProperty('--camera-sphere-highlight-inset', `${(100 - highlightSize) / 2}%`)
        this.control.style.setProperty('--camera-sphere-glow', `${highlightGlow}px`)
        this.needsUpdate = true
    }

    update(camera, volumeSize, physicalSize, visible, theme)
    {
        const wasHidden = this.control.hidden
        this.control.hidden = !visible || !volumeSize || !physicalSize || !this.context
        if (this.control.hidden) return

        const palette = cubePalette(theme)
        if (!wasHidden && !this.needsUpdate && this.palette === palette && this.volumeSize.equals(volumeSize) &&
            this.physicalSize.equals(physicalSize) && this.rotation.equals(camera.quaternion))
            return
        this.needsUpdate = false
        this.palette = palette
        this.volumeSize.copy(volumeSize)
        this.physicalSize.copy(physicalSize)
        this.rotation.copy(camera.quaternion)

        // Interpret the camera in the same physical frame as the globe's markers.
        const physicalFromDisplay = physicalSize.clone().divide(volumeSize)
        const outward = new Vector3(0, 0, 1).applyQuaternion(camera.quaternion).multiply(physicalFromDisplay).normalize()
        const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).multiply(physicalFromDisplay).normalize()
        const physicalRotation = new Matrix4().lookAt(outward, new Vector3(), up)
        this.view.setFromMatrix4(physicalRotation.transpose())
        this.drawGuide(palette)
        this.drawMarkers(palette)
    }

    drawGuide(palette)
    {
        const { context, view } = this
        context.clearRect(0, 0, size, size)
        const fill = context.createRadialGradient(center - 12, center - 14, 0, center, center, radius)
        const { sphereColor, sphereOpacity } = this.tuning
        if (sphereColor)
        {
            const edge = new Color(sphereColor).multiplyScalar(0.55)
            fill.addColorStop(0, sphereColor)
            fill.addColorStop(1, edge.getStyle())
        }
        else
        {
            fill.addColorStop(0, palette.faces[2])
            fill.addColorStop(1, palette.faces[0])
        }
        context.fillStyle = fill
        context.strokeStyle = palette.outline
        context.lineWidth = 1.05
        context.beginPath()
        context.arc(center, center, radius, 0, fullTurn)
        context.globalAlpha = sphereOpacity / 100
        context.fill()
        context.globalAlpha = 1
        context.stroke()

        const rings = ringBases.map(({ u, v }) =>
        {
            const tangent = u.clone().applyMatrix3(view)
            const bitangent = v.clone().applyMatrix3(view)
            if (Math.hypot(tangent.z, bitangent.z) < 1e-8)
                return { front: ringArc(tangent, bitangent, 0, fullTurn) }

            // Depth along the ring is u.z cos(angle) + v.z sin(angle).
            const start = Math.atan2(bitangent.z, tangent.z) - Math.PI / 2
            return {
                front: ringArc(tangent, bitangent, start, Math.PI),
                rear: ringArc(tangent, bitangent, start + Math.PI, Math.PI),
            }
        })

        const { ringWidth, frontRingOpacity, rearRingOpacity } = this.tuning
        context.lineWidth = ringWidth
        for (const [side, opacity] of [['rear', rearRingOpacity], ['front', frontRingOpacity]])
        {
            context.globalAlpha = opacity / 100
            for (const [axis, ring] of rings.entries())
            {
                if (!ring[side]) continue
                context.strokeStyle = this.tuning[axisColorKeys[axis]]
                context.stroke(ring[side])
            }
        }

        context.globalAlpha = 1
    }

    drawMarkers(palette)
    {
        const { context, projected, view, volumeSize, physicalSize } = this
        const markers = []
        for (const { axes, direction, button, positiveAxis } of this.views)
        {
            direction.copy(axes).multiply(volumeSize).normalize()
            projected.copy(axes).multiply(physicalSize).normalize().applyMatrix3(view)
            // Draw both hemispheres, with buttons only on the front and rim.
            button.hidden = projected.z < -1e-8
            const fill = this.tuning[axisColorKeys[positiveAxis]] ?? palette.label
            markers.push({ button, x: projected.x * markerRadius, y: -projected.y * markerRadius, depth: projected.z, fill })
        }
        markers.sort((a, b) => a.depth - b.depth)

        context.strokeStyle = palette.outline
        context.lineWidth = 0.8
        const { pointRadius, depthSize, rearPointOpacity } = this.tuning
        const minimumOpacity = rearPointOpacity / 100
        for (const [index, { button, x, y, depth, fill }] of markers.entries())
        {
            if (!button.hidden)
            {
                button.style.left = `${(center + x) * 100 / size}%`
                button.style.top = `${(center + y) * 100 / size}%`
                button.style.setProperty('--marker-depth', index + 1)
                button.style.setProperty('--marker-fill', fill)
            }
            context.globalAlpha = minimumOpacity + (1 - minimumOpacity) * (1 + depth) / 2
            context.fillStyle = fill
            context.beginPath()
            context.arc(center + x, center + y, pointRadius + depthSize * depth, 0, fullTurn)
            context.fill()
            context.stroke()
        }
        context.globalAlpha = 1
    }
}
