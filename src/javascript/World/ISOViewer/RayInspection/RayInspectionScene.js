import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { appendBox, boxCrossingDistances, splitPathSpans } from './RayInspectionGeometry'
import { rayColor, spanColorKeys } from './RayInspectionColors'

const boundaryTolerance = 1e-5
const layerNames = [
    'skipRegions', 'skipRegionFill', 'singleBlockSkips', 'singleBlockSkipFill', 'skipStartBlocks', 'skipStartBlockFill',
    'candidateBlocks', 'candidateBlockFill', 'testedCells', 'testedCellFill', 'rejectedCells', 'rejectedCellFill',
    'blockCrossings', 'skipCrossings', 'skipBlockCrossings', 'cellCrossings', 'clippingBounds', 'traceSamples',
    'path', 'extension', 'bounds', 'hit', 'hitLabel', 'labels', 'rayLabel', 'step',
]

function useScreenSpaceDashes(material, { dashSize, gapSize })
{
    material.dashed = true
    material.dashSize = dashSize
    material.gapSize = gapSize

    // Use the projected length after near-plane trimming. Multiplying by clip.w
    // and undoing it in the fragment keeps the pattern linear under perspective.
    material.vertexShader = material.vertexShader
        .replace('vLineDistance = ( position.y < 0.5 ) ? dashScale * instanceDistanceStart : dashScale * instanceDistanceEnd;', '')
        .replace('gl_Position = clip;', `
            #ifdef USE_DASH
                vec2 screenSpan = (ndcEnd.xy - ndcStart.xy) * resolution * 0.5;
                vLineDistance = position.y < 0.5 ? 0.0 : length(screenSpan) * clip.w;
            #endif
            gl_Position = clip;
        `)
    material.fragmentShader = material.fragmentShader
        .replace('vLineDistance + dashOffset', 'vLineDistance * gl_FragCoord.w + dashOffset')
}

/** Creates and disposes the viewport geometry for a decoded ray. */
export default class RayInspectionScene
{
    constructor(mesh, tuning)
    {
        this.tuning = tuning
        this.group = new THREE.Group()
        this.group.visible = false
        this.layers = {}
        for (const layer of layerNames)
        {
            const group = new THREE.Group()
            this.layers[layer] = group
            this.group.add(group)
        }
        mesh.add(this.group)
    }

    /** Grid coordinates are converted to the centered unit cube of the viewer's mesh. */
    local(point)
    {
        return point.clone().divide(this.dimensions).subScalar(0.5)
    }

    localAt(ray, distance)
    {
        return this.local(ray.origin.clone().addScaledVector(ray.direction, distance))
    }

    draw(ray, dimensions, { comparison = false, number = null } = {})
    {
        this.dimensions = dimensions
        const pointAt = distance => this.localAt(ray, distance)

        const emptyBlocks = this.skipStartBlocks(ray)
        const pathOrder = comparison ? 10.75 : 11
        if (!comparison) this.drawWireframes(ray, emptyBlocks)
        this.drawPath(ray, pointAt, emptyBlocks, pathOrder)
        this.drawExtension(pointAt, [[ray.volumeEntry, ray.start], [ray.end, ray.volumeExit]], pathOrder)
        if (comparison) this.drawHit(ray, 0.8, 15.5)
        else
        {
            this.drawCrossingPoints(ray, pointAt, emptyBlocks)
            this.drawMarkers(ray, pointAt)
        }

        if (number !== null)
        {
            const anchor = ray.hitState === 1 ? this.local(ray.hit) : pointAt((ray.start + ray.end) / 2)
            this.addLabel('rayLabel', anchor, `Ray ${number}`, -17)
        }
    }

    drawWireframes(ray, skipStartBlocks)
    {
        const tuning = this.tuning
        const { candidateColor, skipColor, skipStartColor, testedColor } = tuning
        const gridSize = this.dimensions.toArray()
        const boxPositions = (regions, edges) =>
        {
            const positions = []
            for (const { minimum, maximum } of regions) appendBox(positions, minimum, maximum, gridSize, edges)
            return positions
        }

        const coincidentRegions = new Set(skipStartBlocks.map(block => block.coincidentRegion))
        const singleBlockSkips = ray.skipRegions.filter(region => coincidentRegions.has(region))
        const largerSkips = ray.skipRegions.filter(region => !coincidentRegions.has(region))
        this.addBoxFill('skipRegionFill', largerSkips, skipColor, tuning.skipFill / 100)
        this.addBoxFill('singleBlockSkipFill', singleBlockSkips, skipColor, tuning.skipFill / 100)
        this.addBoxFill('candidateBlockFill', ray.uniqueBlocks, candidateColor, tuning.candidateFill / 100)
        this.addBoxFill('testedCellFill', ray.uniqueTestedCells, testedColor, tuning.testedFill / 100)
        this.addBoxFill('rejectedCellFill', ray.uniqueRejectedCells, testedColor, tuning.testedFill / 100)
        this.addLines('skipRegions', boxPositions(largerSkips), skipColor, tuning.skipWidth, 10, tuning.skipOpacity / 100)
        this.addLines('singleBlockSkips', boxPositions(singleBlockSkips), skipColor, tuning.skipWidth, 10, tuning.skipOpacity / 100)

        this.addBoxFill('skipStartBlockFill', skipStartBlocks, skipStartColor, tuning.skipStartFill / 100)
        this.addLines('skipStartBlocks', boxPositions(skipStartBlocks), skipStartColor, tuning.skipStartWidth, 10.25, tuning.skipStartOpacity / 100)
        this.addLines('candidateBlocks', boxPositions(ray.uniqueBlocks), candidateColor, tuning.candidateWidth, 10, tuning.candidateOpacity / 100)
        // Both outcomes are visible together. Give root-tested cells their shared edges.
        const cellEdges = new Set()
        this.addLines('testedCells', boxPositions(ray.uniqueTestedCells, cellEdges), testedColor, tuning.testedWidth, 10.5, tuning.testedOpacity / 100)
        this.addLines('rejectedCells', boxPositions(ray.uniqueRejectedCells, cellEdges), testedColor, tuning.testedWidth, 10.4)
    }

    skipStartBlocks(ray)
    {
        const gridSize = this.dimensions.toArray()
        const blocks = []
        for (const region of ray.skipRegions)
        {
            const { coords, minimum, maximum, entry, exit } = region
            const startMinimum = coords.map((coord, axis) => THREE.MathUtils.clamp(coord * ray.blockSize - 0.5, 0, gridSize[axis]))
            const startMaximum = coords.map((coord, axis) => THREE.MathUtils.clamp((coord + 1) * ray.blockSize - 0.5, 0, gridSize[axis]))
            const coincident = startMinimum.every((value, axis) => value === minimum[axis] && startMaximum[axis] === maximum[axis])
            blocks.push({ minimum: startMinimum, maximum: startMaximum, entry, exit, coincidentRegion: coincident ? region : null })
        }
        return blocks
    }

    styleHighlights(startBlocks, rejections)
    {
        const color = rejections ? this.tuning.rejectedColor : this.tuning.testedColor
        const outline = this.layers.rejectedCells.children[0]?.material
        const fill = this.layers.rejectedCellFill.children[0]?.material
        if (outline)
        {
            outline.color.set(color)
            outline.linewidth = rejections ? this.tuning.rejectedWidth : this.tuning.testedWidth
            outline.opacity = (rejections ? this.tuning.rejectedOpacity : this.tuning.testedOpacity) / 100
        }
        if (fill)
        {
            fill.color.set(color)
            fill.opacity = (rejections ? this.tuning.rejectedFill : this.tuning.testedFill) / 100
        }
        this.stylePathHighlight('startBlocks', startBlocks, 'skipColor', 'skipStartColor')
        this.stylePathHighlight('rejections', rejections, 'testedColor', 'rejectedColor')
    }

    stylePathHighlight(name, enabled, baseColor, highlightColor)
    {
        const highlight = this.pathHighlights?.[name]
        if (!highlight?.segments.length || highlight.enabled === enabled) return

        const { geometry } = this.layers.path.children[0]
        const start = geometry.getAttribute('instanceColorStart')
        const end = geometry.getAttribute('instanceColorEnd')
        const { r, g, b } = new THREE.Color(this.tuning[enabled ? highlightColor : baseColor])
        for (const index of highlight.segments)
        {
            start.setXYZ(index, r, g, b)
            end.setXYZ(index, r, g, b)
        }
        // The two attributes share the same interleaved buffer.
        start.data.needsUpdate = true
        highlight.enabled = enabled
    }

    drawPath(ray, pointAt, startBlocks, order)
    {
        const startIntervals = []
        for (const block of startBlocks)
        {
            const [entry, exit] = boxCrossingDistances(ray.origin, ray.direction, block)
            if (entry === undefined) continue
            const start = Math.max(entry, block.entry)
            const end = Math.min(exit, block.exit)
            if (start < end) startIntervals.push({ entry: start, exit: end })
        }

        // Use the GPU distances for rejected cells so their colors meet at exact captured boundaries.
        const rejectedCoords = new Set(ray.uniqueRejectedCells.map(cell => cell.coords.join(',')))
        const rejectedIntervals = ray.testedCells.filter(cell => rejectedCoords.has(cell.coords.join(',')))
        let spans = splitPathSpans(ray.spans, 'skipped', startIntervals, 'startBlocks')
        spans = splitPathSpans(spans, 'tested', rejectedIntervals, 'rejections')
        this.pathHighlights = {
            startBlocks: { enabled: false, segments: [] },
            rejections: { enabled: false, segments: [] },
        }

        const spanRGB = Object.fromEntries(Object.entries(spanColorKeys).map(([kind, key]) =>
            [kind, new THREE.Color(this.tuning[key]).toArray()]))
        const pathPositions = [], pathColors = []
        for (const [index, { entry, exit, kind, highlight }] of spans.entries())
        {
            const rgb = spanRGB[kind]
            pathPositions.push(...pointAt(entry).toArray(), ...pointAt(exit).toArray())
            pathColors.push(...rgb, ...rgb)
            if (highlight) this.pathHighlights[highlight].segments.push(index)
        }
        this.addLines('path', pathPositions, rayColor, this.tuning.pathWidth, order, this.tuning.pathOpacity / 100, pathColors)
    }

    drawExtension(pointAt, intervals, order)
    {
        const extension = []
        for (const [start, end] of intervals)
            if (end > start) extension.push(...pointAt(start).toArray(), ...pointAt(end).toArray())
        const dashed = this.addLines('extension', extension, this.tuning.pathColor, this.tuning.extensionWidth, order, this.tuning.extensionOpacity / 100)
        if (dashed) useScreenSpaceDashes(dashed.material, this.tuning)
    }

    drawCrossingPoints(ray, pointAt, emptyBlocks)
    {
        // Entry, exit and hit have dedicated markers. Collapse duplicate internal faces.
        const crossingPoints = distances =>
        {
            const points = []
            let previous = -Infinity
            for (const distance of distances.sort((a, b) => a - b))
            {
                if (distance <= ray.start + boundaryTolerance || distance >= ray.end - boundaryTolerance) continue
                if (distance - previous <= boundaryTolerance) continue
                points.push(pointAt(distance))
                previous = distance
            }
            return points
        }
        this.addCrossings('blockCrossings', crossingPoints(ray.candidateBlocks.flatMap(({ entry, exit }) => [entry, exit])))
        this.addCrossings('skipCrossings', crossingPoints(ray.skipRegions.flatMap(({ entry, exit }) => [entry, exit])))
        this.addCrossings('skipBlockCrossings', crossingPoints(emptyBlocks.filter(block => !block.coincidentRegion).flatMap(block =>
            boxCrossingDistances(ray.origin, ray.direction, block))))

        if (ray.usesCells)
        {
            const points = crossingPoints(ray.testedCells.map(({ exit }) => exit))
            this.addCrossings('cellCrossings', points)
        }

        if (ray.bounds) this.addCrossings('clippingBounds', [pointAt(ray.bounds.start), pointAt(ray.bounds.end)])
    }

    drawMarkers(ray, pointAt)
    {
        if (ray.uniformStepping)
            this.addCrossings('traceSamples', ray.traceSamples.map(({ position }) => this.local(position)), this.tuning.traceColor, 13, this.tuning.traceSize)

        const entry = pointAt(ray.volumeEntry)
        const exit = pointAt(ray.volumeExit)
        this.addEndpointMarkers([entry, exit])
        this.addLabel('labels', entry, 'Entry', -16)
        this.addLabel('labels', exit, 'Exit', 16)
        if (ray.hitState === 1)
        {
            this.drawHit(ray, 1, 16)
            this.addLabel('hitLabel', this.local(ray.hit), 'Hit', 0, 18)
        }
    }

    drawHit(ray, scale, order)
    {
        if (ray.hitState !== 1) return
        const { hitColor, hitSize, hitRingColor } = this.tuning
        const size = hitSize * scale
        this.addPoints('hit', [this.local(ray.hit)], hitColor, size, order, { centerSize: size * 10 / 13, rimColor: hitRingColor })
    }

    showStep(ray, step)
    {
        this.clearLayer(this.layers.step)
        if (!step) return

        const positions = []
        if (step.minimum) appendBox(positions, step.minimum, step.maximum, this.dimensions.toArray())
        const start = step.distance ?? step.entry
        if (step.exit > start)
        {
            positions.push(...this.localAt(ray, start).toArray(), ...this.localAt(ray, step.exit).toArray())
        }
        else
        {
            const point = step.position ? this.local(step.position) : this.localAt(ray, start)
            this.addPoints('step', [point], rayColor, 16, 20, { centerSize: 10 })
        }
        this.addLines('step', positions, '#211d20', 4.5, 18)
        this.addLines('step', positions, rayColor, 2.5, 19)
    }

    addBoxFill(layer, regions, color, opacity)
    {
        if (!regions.length) return

        const geometry = new THREE.BoxGeometry(1, 1, 1)
        const material = new THREE.MeshBasicMaterial({
            color, opacity, transparent: true, depthTest: false, depthWrite: false,
        })
        const boxes = new THREE.InstancedMesh(geometry, material, regions.length)
        const { dimensions } = this
        const matrix = new THREE.Matrix4()
        const lo = new THREE.Vector3()
        const hi = new THREE.Vector3()
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        regions.forEach(({ minimum, maximum }, index) =>
        {
            lo.fromArray(minimum).divide(dimensions)
            hi.fromArray(maximum).divide(dimensions)
            size.subVectors(hi, lo)
            center.lerpVectors(lo, hi, 0.5).subScalar(0.5)
            matrix.makeScale(size.x, size.y, size.z).setPosition(center)
            boxes.setMatrixAt(index, matrix)
        })
        boxes.renderOrder = 9
        this.layers[layer].add(boxes)
    }

    addCrossings(layer, positions, color = this.tuning.crossingColor, order = 14, size = this.tuning.crossingSize)
    {
        this.addPoints(layer, positions, color, size, order, { centerSize: size * 2 / 3 })
    }

    addLines(layer, positions, color, linewidth, order, opacity = 1, colors)
    {
        if (!positions.length) return
        const geometry = new LineSegmentsGeometry().setPositions(positions)
        if (colors) geometry.setColors(colors)
        const material = new LineMaterial({
            color, linewidth, vertexColors: Boolean(colors), transparent: true, opacity, depthTest: false, depthWrite: false,
        })
        const lines = new LineSegments2(geometry, material)
        lines.renderOrder = order
        this.layers[layer].add(lines)
        return lines
    }

    addPoints(layer, positions, color, size, order, { map = null, centerSize = size, rimColor = '#211d20' } = {})
    {
        if (!positions.length) return
        const material = new THREE.PointsMaterial({
            color, size, map, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false,
        })
        if (!map)
        {
            const centerRadius = 0.5 * centerSize / size
            // Draw each fill and outline together so closely spaced samples
            // retain their rims when the points overlap on screen.
            const outline = centerSize < size ? `
                float rim = smoothstep(${centerRadius} - edgeWidth, ${centerRadius}, radius);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${new THREE.Color(rimColor).toArray().join(', ')}), rim);
            ` : ''
            material.customProgramCacheKey = () => outline
            material.onBeforeCompile = shader =>
            {
                shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
                    float radius = length(gl_PointCoord - vec2(0.5));
                    float edgeWidth = fwidth(radius);
                    diffuseColor.a *= 1.0 - smoothstep(0.5 - edgeWidth, 0.5, radius);
                    ${outline}
                    #include <alphatest_fragment>
                `)
            }
        }
        const points = new THREE.Points(new THREE.BufferGeometry().setFromPoints(positions), material)
        points.renderOrder = order
        this.layers[layer].add(points)
    }

    addEndpointMarkers(positions)
    {
        if (!this.endpointTexture)
        {
            const canvas = document.createElement('canvas')
            canvas.width = canvas.height = 64
            const context = canvas.getContext('2d')
            context.beginPath()
            context.arc(32, 32, 28, 0, Math.PI * 2)
            context.fillStyle = '#ffffff'
            context.fill()
            context.strokeStyle = '#371f2a'
            context.lineWidth = 6
            context.stroke()
            this.endpointTexture = new THREE.CanvasTexture(canvas)
            this.endpointTexture.colorSpace = THREE.SRGBColorSpace
        }
        this.addPoints('bounds', positions, this.tuning.endpointColor, this.tuning.endpointSize, 15, { map: this.endpointTexture })
    }

    addLabel(layer, position, text, offsetY, offsetX = 0)
    {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 128
        const context = canvas.getContext('2d')
        context.scale(2, 2)
        context.font = '600 13px system-ui'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.lineWidth = 3
        context.lineJoin = 'round'
        context.strokeStyle = '#371f2a'
        context.fillStyle = rayColor
        context.strokeText(text, 32 + offsetX, 32 + offsetY)
        context.fillText(text, 32 + offsetX, 32 + offsetY)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        this.addPoints(layer, [position], rayColor, 64, 17, { map })
    }

    clear()
    {
        this.pathHighlights = null
        for (const layer of Object.values(this.layers)) this.clearLayer(layer)
    }

    clearLayer(layer)
    {
        for (const child of layer.children)
        {
            child.geometry.dispose()
            if (child.material.map !== this.endpointTexture) child.material.map?.dispose()
            child.material.dispose()
            child.dispose?.()
        }
        layer.clear()
    }

    destroy()
    {
        this.clear()
        this.group.removeFromParent()
        this.endpointTexture?.dispose()
    }
}
