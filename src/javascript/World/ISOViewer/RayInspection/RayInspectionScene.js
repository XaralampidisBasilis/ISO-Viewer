import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { appendBox, boxCrossingDistances } from './RayInspectionGeometry'
import { bernsteinRejectedColor, candidateColor, crossingColor, hitColor, hitRingColor, pathColor, rayColor, skipColor, skipStartColor, spanColors, testedColor } from './RayInspectionColors'

const spanRGB = Object.fromEntries(Object.entries(spanColors).map(([kind, color]) =>
    [kind, new THREE.Color(color).toArray()]))
const skipBlockRGB = new THREE.Color(skipStartColor).toArray()
const boundaryTolerance = 1e-5

function useScreenSpaceDashes(material)
{
    material.dashed = true
    material.dashSize = 6
    material.gapSize = 4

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
    constructor(mesh, layerNames)
    {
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

    draw(ray, dimensions)
    {
        this.dimensions = dimensions
        const pointAt = distance => this.local(ray.origin.clone().addScaledVector(ray.direction, distance))

        const emptyBlocks = this.drawWireframes(ray)
        this.drawPath(ray, pointAt)
        this.drawMarkers(ray, pointAt, emptyBlocks)
    }

    drawWireframes(ray)
    {
        const gridSize = this.dimensions.toArray()
        const boxPositions = (regions, edges) =>
        {
            const positions = []
            for (const { minimum, maximum } of regions) appendBox(positions, minimum, maximum, gridSize, edges)
            return positions
        }

        this.addBoxFill('skipRegionFill', ray.skipRegions, skipColor, 0.06)
        this.addBoxFill('candidateBlockFill', ray.uniqueBlocks, candidateColor, 0.06)
        this.addBoxFill('testedCellFill', ray.uniqueCells, testedColor, 0.08)
        this.addLines('skipRegions', boxPositions(ray.skipRegions), skipColor, 1.25, 10, 0.8)

        // Keep single-block skips separate so visibility can suppress a duplicate outline.
        const skipStartBlocks = [], coincidentSkipBlocks = []
        for (const { coords, minimum, maximum } of ray.skipRegions)
        {
            const startMinimum = coords.map((coord, axis) => THREE.MathUtils.clamp(coord * ray.blockSize - 0.5, 0, gridSize[axis]))
            const startMaximum = coords.map((coord, axis) => THREE.MathUtils.clamp((coord + 1) * ray.blockSize - 0.5, 0, gridSize[axis]))
            const coincident = startMinimum.every((value, axis) => value === minimum[axis] && startMaximum[axis] === maximum[axis])
            const blocks = coincident ? coincidentSkipBlocks : skipStartBlocks
            blocks.push({ minimum: startMinimum, maximum: startMaximum })
        }
        this.addBoxFill('skipStartBlockFill', skipStartBlocks, skipStartColor, 0.08)
        this.addLines('skipStartBlocks', boxPositions(skipStartBlocks), skipStartColor, 1.25, 10.25, 0.9)
        this.addBoxFill('coincidentSkipBlockFill', coincidentSkipBlocks, skipStartColor, 0.08)
        this.addLines('coincidentSkipBlocks', boxPositions(coincidentSkipBlocks), skipStartColor, 1.25, 10.25, 0.9)
        this.addLines('candidateBlocks', boxPositions(ray.uniqueBlocks), candidateColor, 1.5, 10, 0.8)
        this.addLines('testedCells', boxPositions(ray.uniqueCells, new Set()), testedColor, 1.25, 10.5)

        if (ray.bernsteinEnabled)
        {
            const rootTested = ray.uniqueCells.filter(cell => !cell.bernsteinRejected)
            const rejected = ray.uniqueCells.filter(cell => cell.bernsteinRejected)
            // Pink owns the edges shared by accepted and rejected neighboring cells.
            const cellEdges = new Set()
            this.addLines('rootTestedCells', boxPositions(rootTested, cellEdges), testedColor, 1.25, 10.5)
            this.addLines('bernsteinRejectedCells', boxPositions(rejected, cellEdges), bernsteinRejectedColor, 1.25, 10.5)
            this.addBoxFill('rootTestedFill', rootTested, testedColor, 0.08)
            this.addBoxFill('bernsteinRejectedFill', rejected, bernsteinRejectedColor, 0.06)
        }

        return [...skipStartBlocks, ...coincidentSkipBlocks]
    }

    drawPath(ray, pointAt)
    {
        const pathPositions = [], pathColors = []
        for (const { entry, exit, kind } of ray.spans)
        {
            const rgb = kind === 'skipped' && ray.occupancySkipping ? skipBlockRGB : spanRGB[kind]
            pathPositions.push(...pointAt(entry).toArray(), ...pointAt(exit).toArray())
            pathColors.push(...rgb, ...rgb)
        }
        this.addLines('path', pathPositions, rayColor, 2, 11, 1, pathColors)
        const extension = []
        for (const [start, end] of [[ray.volumeEntry, ray.start], [ray.end, ray.volumeExit]])
            if (end > start) extension.push(...pointAt(start).toArray(), ...pointAt(end).toArray())
        const dashed = this.addLines('extension', extension, pathColor, 2, 11, 0.22)
        if (dashed) useScreenSpaceDashes(dashed.material)
    }

    drawMarkers(ray, pointAt, emptyBlocks)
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
        this.addCrossings('skipBlockCrossings', crossingPoints(emptyBlocks.flatMap(block =>
            boxCrossingDistances(ray.origin, ray.direction, block))))

        if (ray.uniformStepping)
            this.addCrossings('traceSamples', ray.traceSamples.map(({ position }) => this.local(position)), testedColor)
        if (ray.usesCells)
        {
            const points = crossingPoints(ray.testedCells.map(({ exit }) => exit))
            this.addCrossings('cellCrossings', points)
        }

        if (ray.bounds) this.addCrossings('clippingBounds', [pointAt(ray.bounds.start), pointAt(ray.bounds.end)])
        const entry = pointAt(ray.volumeEntry)
        const exit = pointAt(ray.volumeExit)
        this.addEndpointMarkers([entry, exit])
        this.addLabel('labels', entry, 'Entry', -16)
        this.addLabel('labels', exit, 'Exit', 16)
        if (ray.hitState === 1)
        {
            const hit = this.local(ray.hit)
            this.addPoints('hit', [hit], hitColor, 13, 16, { centerSize: 10, rimColor: hitRingColor })
            this.addLabel('hitLabel', hit, 'Hit', 0, 18)
        }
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

    addCrossings(layer, positions, color = crossingColor)
    {
        this.addPoints(layer, positions, color, 9, 14, { centerSize: 6 })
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
        this.addPoints('bounds', positions, rayColor, 11, 15, { map: this.endpointTexture })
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
        for (const layer of Object.values(this.layers))
        {
            for (const child of [...layer.children])
            {
                child.geometry.dispose()
                if (child.material.map !== this.endpointTexture) child.material.map?.dispose()
                child.material.dispose()
                child.dispose?.()
            }
            layer.clear()
        }
    }

    destroy()
    {
        this.clear()
        this.group.removeFromParent()
        this.endpointTexture?.dispose()
    }
}
