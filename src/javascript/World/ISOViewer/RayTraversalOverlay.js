import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import fragmentShader from '../../../shaders/iso_viewer/capture.glsl'
import profileShader from '../../../shaders/iso_viewer/profile.glsl'
import { appendBox } from './RayInspectionGeometry'
import { drawRayProfile } from './RayIntensityProfile'

const chooseRay = 'Select ray, then click the scan. Orbit to inspect the path from the side.'
export const rayColor = '#ffffff'
export const skipColor = '#53c9f4'
export const candidateColor = '#ffbd57'
const hitColor = '#ff88a1'
const boundaryTolerance = 1e-5
const profileSamples = 320
const testedCellKind = 4
const traceSampleKind = 5
const cellBoundaryKind = 6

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

const vertexShader = `
    uniform vec3 u_capture_origin;
    uniform vec3 u_capture_direction;
    uniform vec3 u_capture_camera_direction;
    out vec3 v_position;
    out vec3 v_camera_position;
    out vec3 v_camera_direction;
    out vec3 v_ray_direction;

    void main()
    {
        v_camera_position = u_capture_origin;
        v_camera_direction = u_capture_camera_direction;
        v_ray_direction = u_capture_direction;
        v_position = u_capture_origin + u_capture_direction;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`

/** Inspect one frozen camera ray using the renderer's GLSL traversal and current maps. */
export default class RayTraversalOverlay
{
    constructor(viewer, experience)
    {
        this.viewer = viewer
        this.experience = experience
        this.group = new THREE.Group()
        this.group.visible = false
        viewer.mesh.add(this.group)
        this.selection = null
        this.captureKey = null
        this.dirty = false
        this.selecting = false
        this.button = document.getElementById('select-ray')
        this.status = document.getElementById('ray-inspection-status')
        this.panel = document.getElementById('ray-inspection')
        this.elements = experience.gui.elements
        this.results = this.elements['ray-results']
        const { canvas, abort } = experience
        const options = { signal: abort.signal }

        this.button.addEventListener('click', () => this.setSelecting(!this.selecting), options)
        this.elements['toggle-ray-results'].addEventListener('click', () =>
            this.setResultsExpanded(this.elements['ray-results-body'].hidden), options)
        canvas.addEventListener('pointerdown', event =>
        {
            if (!this.selecting || !event.isPrimary || event.button !== 0) return
            if (experience.loading || experience.applying || experience.pending.size) return

            // Consume the selection gesture before orbit/fly controls receive it.
            event.preventDefault()
            event.stopImmediatePropagation()
            this.select(event.clientX, event.clientY)
        }, { ...options, capture: true })
        canvas.addEventListener('keydown', event =>
        {
            if (!this.selecting || event.key !== 'Enter') return
            if (experience.loading || experience.applying || experience.pending.size) return

            event.preventDefault()
            const bounds = canvas.getBoundingClientRect()
            this.select(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
        }, options)
        document.addEventListener('keydown', event =>
        {
            if (event.key !== 'Escape' || !this.selecting) return
            event.preventDefault()
            this.setSelecting(false)
            this.button.focus()
        }, options)
    }

    setSelecting(selecting)
    {
        if (selecting) this.previousStatus = this.status.textContent
        this.selecting = selecting
        this.button.textContent = selecting ? 'Cancel selection' : 'Select ray'
        this.button.setAttribute('aria-pressed', String(selecting))
        this.experience.canvas.classList.toggle('ray-selecting', selecting)
        if (selecting)
        {
            this.status.textContent = 'Click the scan or press Enter. Escape cancels.'
            this.experience.canvas.focus({ preventScroll: true })
        }
        else this.status.textContent = this.previousStatus ?? this.status.textContent
    }

    setResultsExpanded(expanded)
    {
        const toggle = this.elements['toggle-ray-results']
        const label = expanded ? 'Collapse ray results' : 'Expand ray results'
        this.results.classList.toggle('is-collapsed', !expanded)
        this.elements['ray-results-body'].hidden = !expanded
        toggle.setAttribute('aria-expanded', String(expanded))
        toggle.setAttribute('aria-label', label)
        toggle.title = label
        toggle.textContent = expanded ? '▸' : '◂'
    }

    reset()
    {
        this.setSelecting(false)
        this.selection = null
        this.dirty = false
        this.clear()
        this.status.textContent = chooseRay
        this.experience.invalidate()
    }

    /** Freeze the ray in proxy-local coordinates so it follows the scan in either display space. */
    select(clientX, clientY)
    {
        const { canvas, camera } = this.experience
        camera.interruptAlignment()
        const bounds = canvas.getBoundingClientRect()
        const pointer = new THREE.Vector2(
            (clientX - bounds.left) / bounds.width * 2 - 1,
            1 - (clientY - bounds.top) / bounds.height * 2,
        )
        camera.instance.updateMatrixWorld()
        const raycaster = new THREE.Raycaster()
        raycaster.setFromCamera(pointer, camera.instance)
        const size = this.viewer.size
        this.selection = {
            origin: raycaster.ray.origin.clone().divide(size),
            direction: raycaster.ray.direction.clone().divide(size),
            cameraDirection: camera.instance.getWorldDirection(new THREE.Vector3()).divide(size),
        }
        this.setSelecting(false)
        this.setResultsExpanded(true)
        this.dirty = true
        this.experience.invalidate()
    }

    sync()
    {
        const { configs, computes } = this.experience
        const enabled = configs.rayInspectionVisible
        this.panel.hidden = !enabled
        this.group.visible = enabled
        this.results.hidden = !enabled || !this.captureResult || this.captureResult.hitState < 0
        if (!enabled && (this.selecting || this.selection)) this.reset()

        if (this.volume !== computes.volume)
        {
            this.volume = computes.volume
            this.reset()
        }

        const { defines, uniforms } = this.viewer.material
        const key = JSON.stringify([
            computes.interpolationMap.texture.uuid,
            computes.occupancyMap.texture.version,
            computes.distanceMap?.texture.uuid,
            computes.distanceMap?.texture.version,
            configs.isosurfaceValue,
            configs.boundingBoxEnabled || configs.boundingBoxVisible,
            ...['MARCHING_METHOD', 'INTERPOLATION_METHOD', 'INTERSECTION_TEST', 'SKIPPING_STRATEGY',
                'SKIPPING_METHOD', 'SKIPPING_ENABLED', 'BBOX_ENABLED', 'BERNSTEIN_ENABLED',
                'VARIATION_METHOD', 'MAX_CELLS', 'MAX_BLOCKS'].map(name => defines[name]),
            uniforms.u_volume.value.block_size,
        ])
        if (key !== this.captureKey)
        {
            this.captureKey = key
            this.dirty = Boolean(this.selection)
        }
    }

    /** Run only after map updates finish, outside preprocessing measurements and ordinary frames. */
    update()
    {
        const { loading, applying, configs } = this.experience
        if (!this.dirty || loading || applying || !this.selection) return
        if (!configs.rayInspectionVisible) return
        this.dirty = false

        try
        {
            const capture = this.capture()
            this.draw(capture)
        }
        catch (error)
        {
            this.clear()
            this.status.textContent = error.message || 'Could not inspect the selected ray.'
            console.error(error)
        }
    }

    prepareCapture()
    {
        if (this.captureMaterial) return

        const renderer = this.experience.renderer.instance
        if (!renderer.extensions.has('EXT_color_buffer_float'))
            throw new Error('Ray inspection requires floating-point render targets on this GPU.')

        this.captureMaterial = new THREE.ShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader,
            fragmentShader,
            uniforms: {
                ...this.viewer.material.uniforms,
                u_capture_origin: new THREE.Uniform(new THREE.Vector3()),
                u_capture_direction: new THREE.Uniform(new THREE.Vector3()),
                u_capture_camera_direction: new THREE.Uniform(new THREE.Vector3()),
            },
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
        })
        this.captureScene = new THREE.Scene()
        this.captureMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.captureMaterial)
        this.captureMesh.frustumCulled = false
        this.captureScene.add(this.captureMesh)
        this.captureCamera = new THREE.Camera()
        this.target = new THREE.WebGLRenderTarget(128, 4, {
            type: THREE.FloatType,
            format: THREE.RGBAFormat,
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            depthBuffer: false,
        })
        this.profileMaterial = new THREE.ShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
            fragmentShader: profileShader,
            uniforms: {
                u_volume: this.viewer.material.uniforms.u_volume,
                u_textures: this.viewer.material.uniforms.u_textures,
                u_profile_start: new THREE.Uniform(new THREE.Vector3()),
                u_profile_end: new THREE.Uniform(new THREE.Vector3()),
                u_profile_hit: new THREE.Uniform(new THREE.Vector3()),
                u_profile_steps: new THREE.Uniform(profileSamples - 1),
            },
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
        })
        this.profileTarget = new THREE.WebGLRenderTarget(profileSamples + 1, 1, {
            type: THREE.FloatType,
            format: THREE.RGBAFormat,
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            depthBuffer: false,
        })
    }

    /**
     * Event rows hold [min,kind], [max,entry], and [block coords,exit].
     * Columns 0–1 hold the ray, volume and occupied-box endpoints, hit, and traversal counters.
     */
    capture()
    {
        this.prepareCapture()
        const { dimensions } = this.experience.computes.volumeMap
        const { uniforms } = this.captureMaterial
        uniforms.u_capture_origin.value.copy(this.selection.origin).addScalar(0.5).multiply(dimensions)
        uniforms.u_capture_direction.value.copy(this.selection.direction).multiply(dimensions).normalize()
        uniforms.u_capture_camera_direction.value.copy(this.selection.cameraDirection).multiply(dimensions).normalize()
        const defines = {
            ...this.viewer.material.defines,
            RAY_CAPTURE: 1,
            DEBUG_ENABLED: 1,
            DISCARDING_ENABLED: 1,
            WRITE_SURFACE_DEPTH: 0,
            OCCUPANCY_VIEW: 0,
            OCCUPANCY_WIREFRAME: 0,
        }
        const key = JSON.stringify(defines)
        if (key !== this.shaderKey)
        {
            this.shaderKey = key
            this.captureMaterial.defines = defines
            this.captureMaterial.needsUpdate = true
        }

        const renderer = this.experience.renderer.instance
        const previousTarget = renderer.getRenderTarget()
        const previousFace = renderer.getActiveCubeFace()
        const previousLevel = renderer.getActiveMipmapLevel()
        const previousColor = renderer.getClearColor(new THREE.Color())
        const previousAlpha = renderer.getClearAlpha()
        let data

        try
        {
            renderer.setClearColor(0, 0)
            // Grow only if the first readback reports more events than fit.
            for (let pass = 0; pass < 2; pass++)
            {
                renderer.setRenderTarget(this.target)
                const gl = renderer.getContext()
                if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                    throw new Error('The GPU could not allocate the floating-point inspection target.')
                renderer.render(this.captureScene, this.captureCamera)
                data = new Float32Array(this.target.width * 4 * 4).fill(NaN)
                renderer.readRenderTargetPixels(this.target, 0, 0, this.target.width, 4, data)
                if (data[this.target.width * 12 + 3] !== 1 || !Number.isInteger(data[4]) || data[4] < 0)
                    throw new Error('The GPU could not capture the selected ray.')
                const required = data[4] + 2
                if (required <= this.target.width) break
                if (required > renderer.capabilities.maxTextureSize)
                    throw new Error('This ray has too many traversal events to inspect on this GPU.')
                this.target.setSize(required, 4)
            }
        }
        finally
        {
            renderer.setRenderTarget(previousTarget, previousFace, previousLevel)
            renderer.setClearColor(previousColor, previousAlpha)
        }

        const width = this.target.width
        const directionLength = Math.hypot(...data.subarray(width * 4, width * 4 + 3))
        if (!Number.isFinite(directionLength) || Math.abs(directionLength - 1) > 0.001 || data[width * 12 + 3] !== 1)
            throw new Error('The GPU could not capture the selected ray.')

        return { data, width }
    }

    /** Convert grid coordinates to the proxy's centered unit cube, shared by every overlay child. */
    local(point)
    {
        return point.clone().divide(this.experience.computes.volumeMap.dimensions).subScalar(0.5)
    }

    draw({ data, width })
    {
        this.clear()
        const read = (column, row) =>
        {
            const offset = (row * width + column) * 4
            return new THREE.Vector3().fromArray(data, offset)
        }
        const origin = read(0, 0)
        const direction = read(0, 1)
        const hit = read(0, 2)
        const hitState = data[width * 8 + 3]
        const start = data[3]
        const end = hitState === 1 ? data[width * 12 + 2] : data[width * 4 + 3]
        const skippingEnabled = this.captureMaterial.defines.SKIPPING_ENABLED === 1
        const uniformStepping = this.captureMaterial.defines.MARCHING_METHOD === 1
        const volumeEntry = data[width * 12]
        const volumeExit = data[width * 12 + 1]
        const boundsOffset = (width * 2 + 1) * 4
        const bounds = data[boundsOffset + 2] === 1
            ? { start: data[boundsOffset], end: data[boundsOffset + 1] }
            : null
        const count = Math.round(data[4])
        const stats = {
            cells: data[5], traces: data[6], blocks: data[7],
            fetches: data[width * 4 + 4] + data[width * 4 + 5] + data[width * 4 + 6],
        }
        const ray = {
            origin, direction, hit, hitState, start, end, volumeEntry, volumeExit, bounds, stats, skippingEnabled,
            uniformStepping, events: [], traceSamples: [], cellBoundaries: [],
        }
        this.captureResult = ray

        if (hitState < 0)
        {
            this.status.textContent = 'The selected ray misses the volume or clipped bounds. Select another ray.'
            return
        }

        for (let index = 2; index < count + 2; index++)
        {
            const kind = data[index * 4 + 3]
            const entry = data[(width + index) * 4 + 3]
            if (kind === traceSampleKind)
            {
                ray.traceSamples.push(read(index, 0))
                continue
            }
            if (kind === cellBoundaryKind)
            {
                ray.cellBoundaries.push({ position: read(index, 0), distance: entry })
                continue
            }

            const exit = data[(width * 2 + index) * 4 + 3]
            const cellAtHit = skippingEnabled && kind === testedCellKind && hitState === 1 && entry === end
            if ((entry >= end && !cellAtHit) || exit <= start) continue
            const minimum = read(index, 0)
            const maximum = read(index, 1)
            const coords = read(index, 2).toArray()
            ray.events.push({ kind, minimum, maximum, entry, exit: Math.min(exit, end), coords })
        }
        this.drawGeometry(this.captureResult)
        this.showSummary(this.captureResult)
        this.status.textContent = hitState === 1 ? '' : 'The ray exits the traversal bounds without a surface hit.'

        try
        {
            this.showProfile(this.sampleProfile(this.captureResult))
        }
        catch (error)
        {
            const message = this.elements['ray-profile-unavailable']
            message.textContent = error.message || 'Could not sample the ray intensity profile.'
            message.hidden = false
        }
        this.sync()
    }

    /** Sample the active interpolant across the full volume interval, plus the exact GPU hit. */
    sampleProfile(ray)
    {
        const { uniforms } = this.profileMaterial
        uniforms.u_profile_start.value.copy(ray.origin).addScaledVector(ray.direction, ray.volumeEntry)
        uniforms.u_profile_end.value.copy(ray.origin).addScaledVector(ray.direction, ray.volumeExit)
        uniforms.u_profile_hit.value.copy(ray.hit)
        const interpolation = this.viewer.material.defines.INTERPOLATION_METHOD
        if (this.profileMaterial.defines.INTERPOLATION_METHOD !== interpolation)
        {
            this.profileMaterial.defines = { INTERPOLATION_METHOD: interpolation, DEBUG_ENABLED: 0 }
            this.profileMaterial.needsUpdate = true
        }

        const renderer = this.experience.renderer.instance
        const previousTarget = renderer.getRenderTarget()
        const previousFace = renderer.getActiveCubeFace()
        const previousLevel = renderer.getActiveMipmapLevel()
        const previousMaterial = this.captureMesh.material
        const data = new Float32Array((profileSamples + 1) * 4).fill(NaN)

        try
        {
            this.captureMesh.material = this.profileMaterial
            renderer.setRenderTarget(this.profileTarget)
            const gl = renderer.getContext()
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                throw new Error('The GPU could not allocate the intensity profile target.')
            renderer.render(this.captureScene, this.captureCamera)
            renderer.readRenderTargetPixels(this.profileTarget, 0, 0, profileSamples + 1, 1, data)
        }
        finally
        {
            this.captureMesh.material = previousMaterial
            renderer.setRenderTarget(previousTarget, previousFace, previousLevel)
        }

        const values = Array.from({ length: profileSamples }, (_, index) => data[index * 4])
        const hitValue = data[profileSamples * 4]
        if (!values.every(Number.isFinite) || !Number.isFinite(hitValue) || data[3] !== 1)
            throw new Error('The GPU could not read back the intensity profile.')

        const mmPerStep = ray.direction.clone().multiply(this.experience.computes.volumeMap.spacing).length() * 1000
        return {
            values, hitValue, mmPerStep,
            length: (ray.volumeExit - ray.volumeEntry) * mmPerStep,
            hitDistance: (ray.end - ray.volumeEntry) * mmPerStep,
            isovalue: this.viewer.material.uniforms.u_volume.value.isovalue,
        }
    }

    showProfile(profile)
    {
        const canvas = this.elements['ray-profile']
        drawRayProfile(canvas, profile, this.captureResult)

        const skipped = this.captureResult.skippingEnabled ? ' Cyan shading marks skipped intervals.' : ''
        const guide = `Isovalue ${profile.isovalue.toFixed(3)}. Amber shading marks candidate intervals.${skipped}`
        const hit = this.captureResult.hitState === 1
            ? ` Pink marks the first hit at ${profile.hitDistance.toFixed(2)} mm with value ${profile.hitValue.toFixed(6)}.`
            : ' No surface hit.'
        canvas.setAttribute('aria-label', `Normalized intensity from volume entry to exit. ${guide}${hit}`)
        this.elements['profile-panel'].hidden = false
    }

    drawGeometry(ray)
    {
        const at = distance => this.local(ray.origin.clone().addScaledVector(ray.direction, distance))
        const dimensions = this.experience.computes.volumeMap.dimensions.toArray()
        const skipped = [], occupied = [], cells = [], path = [], colors = []
        const cellEdges = new Set()
        const cellExits = new Set()
        const nestedCells = ray.skippingEnabled && !ray.uniformStepping
        const skipIntervals = []
        const testedColor = ray.uniformStepping ? rayColor : candidateColor
        const intersections = []
        const visited = new Set()
        const addSpan = (start, end, color) =>
        {
            if (end <= start) return
            path.push(...at(start).toArray(), ...at(end).toArray())
            const rgb = new THREE.Color(color).toArray()
            colors.push(...rgb, ...rgb)
        }
        const addIntersection = distance =>
        {
            if (distance <= ray.start + boundaryTolerance || distance >= ray.end - boundaryTolerance) return
            if (intersections.length && Math.abs(distance - intersections.at(-1)) <= boundaryTolerance) return
            intersections.push(distance)
        }

        let covered = ray.start
        for (const event of ray.events)
        {
            if (nestedCells && event.kind === testedCellKind)
            {
                appendBox(cells, event.minimum.toArray(), event.maximum.toArray(), dimensions, cellEdges)
                if (event.exit < ray.end - boundaryTolerance) cellExits.add(event.exit)
                continue
            }

            const start = Math.max(covered, event.entry)
            const end = Math.min(ray.end, event.exit)
            if (end <= start) continue

            if (ray.skippingEnabled)
            {
                addSpan(covered, start, rayColor)
                addSpan(start, end, event.kind === 1 ? skipColor : testedColor)
            }
            covered = end
            if (!ray.uniformStepping || event.kind === 1)
            {
                addIntersection(start)
                addIntersection(end)
            }

            if (event.kind === 1)
            {
                appendBox(skipped, event.minimum.toArray(), event.maximum.toArray(), dimensions)
                skipIntervals.push([start, end])
            }
            else if (!ray.uniformStepping && !visited.has(event.coords.join(',')))
            {
                visited.add(event.coords.join(','))
                appendBox(occupied, event.minimum.toArray(), event.maximum.toArray(), dimensions)
            }
        }
        if (ray.skippingEnabled) addSpan(covered, ray.end, rayColor)
        else addSpan(ray.start, ray.end, testedColor)

        this.addLines(skipped, skipColor, 1.5, 10, 0.8)
        this.addLines(occupied, candidateColor, 1.5, 10, 0.8)
        this.addLines(cells, hitColor, 1.25, 10.5)
        const untraversed = []
        for (const [start, end] of [[ray.volumeEntry, ray.start], [ray.end, ray.volumeExit]])
            if (end > start) untraversed.push(...at(start).toArray(), ...at(end).toArray())
        const untraversedLines = this.addLines(untraversed, rayColor, 2, 11, 0.22)
        if (untraversedLines) useScreenSpaceDashes(untraversedLines.material)
        this.addLines(path, rayColor, 2, 11, 1, colors)

        const visitPoints = intersections.map(at)
        const crossings = ray.skippingEnabled ? visitPoints : []
        if (!ray.skippingEnabled) this.addPoints(visitPoints, '#ffd18a', 2, 14)

        const inSkippedSpace = distance => skipIntervals.some(([start, end]) =>
            distance > start + boundaryTolerance && distance < end - boundaryTolerance)
        if (ray.uniformStepping)
        {
            const cellPoints = ray.cellBoundaries
                .filter(({ distance }) => distance > ray.start + boundaryTolerance && !inSkippedSpace(distance))
                .map(({ position }) => this.local(position))
            this.addPoints(cellPoints, '#211d20', 4, 12)
            this.addPoints(cellPoints, rayColor, 2, 13)
            this.addPoints(ray.traceSamples.map(position => this.local(position)), candidateColor, 4, 14)
        }
        else if (nestedCells)
        {
            const cellPoints = [...cellExits]
                .filter(distance => !inSkippedSpace(distance) &&
                    !intersections.some(boundary => Math.abs(boundary - distance) <= boundaryTolerance))
                .map(at)
            crossings.push(...cellPoints)
        }

        const { boundingBoxEnabled, boundingBoxVisible } = this.experience.configs
        if (ray.bounds && (boundingBoxEnabled || boundingBoxVisible))
            crossings.push(at(ray.bounds.start), at(ray.bounds.end))

        this.addPoints(crossings, '#211d20', 8, 13)
        this.addPoints(crossings, rayColor, 5, 14)
        this.addMarker([at(ray.volumeEntry), at(ray.volumeExit)], rayColor, 10, 15)
        this.addEndpointLabel(at(ray.volumeEntry), 'Entry', -16)
        this.addEndpointLabel(at(ray.volumeExit), 'Exit', 16)

        if (ray.hitState === 1) this.addMarker([this.local(ray.hit)], hitColor, 10, 16)
    }

    showSummary(ray)
    {
        this.elements['ray-skipped-regions'].parentElement.hidden = !ray.skippingEnabled
        this.elements['ray-blocks'].parentElement.hidden = !ray.skippingEnabled
        this.elements['ray-occupied-blocks'].parentElement.hidden = ray.uniformStepping && !ray.skippingEnabled
        this.elements['ray-candidate-label'].textContent = ray.skippingEnabled ? 'Candidate blocks' : 'Candidate cells'
        this.elements['ray-traces-label'].textContent = ray.uniformStepping ? 'Trace samples' : 'Traces'
        const events = ray.events
        const count = value => value.toLocaleString()
        const candidateKind = ray.skippingEnabled ? 3 : testedCellKind
        const values = {
            'ray-skipped-regions': count(events.filter(event => event.kind === 1).length),
            'ray-occupied-blocks': count(new Set(events.filter(event => event.kind === candidateKind).map(event => event.coords.join(','))).size),
            'ray-blocks': count(ray.stats.blocks),
            'ray-cells': count(ray.stats.cells),
            'ray-traces': count(ray.uniformStepping ? ray.traceSamples.length : ray.stats.traces),
            'ray-fetches': count(ray.stats.fetches),
        }
        for (const [id, value] of Object.entries(values)) this.elements[id].textContent = value
    }

    addLines(positions, color, linewidth, order, opacity = 1, colors)
    {
        if (!positions.length) return
        const geometry = new LineSegmentsGeometry().setPositions(positions)
        if (colors) geometry.setColors(colors)
        const material = new LineMaterial({
            color, linewidth, vertexColors: Boolean(colors), transparent: true, opacity, depthTest: false, depthWrite: false,
        })
        const lines = new LineSegments2(geometry, material)
        lines.renderOrder = order
        this.group.add(lines)
        return lines
    }

    addPoints(positions, color, size, order, map = null)
    {
        if (!positions.length) return
        const material = new THREE.PointsMaterial({
            color, size, map, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false,
        })
        if (!map) material.onBeforeCompile = shader =>
        {
            shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
                float radius = length(gl_PointCoord - vec2(0.5));
                diffuseColor.a *= 1.0 - smoothstep(0.5 - fwidth(radius), 0.5, radius);
                #include <alphatest_fragment>
            `)
        }
        const points = new THREE.Points(new THREE.BufferGeometry().setFromPoints(positions), material)
        points.renderOrder = order
        this.group.add(points)
    }

    addMarker(positions, color, size, order)
    {
        if (!this.hitMarkerTexture)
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
            this.hitMarkerTexture = new THREE.CanvasTexture(canvas)
            this.hitMarkerTexture.colorSpace = THREE.SRGBColorSpace
        }
        this.addPoints(positions, color, size, order, this.hitMarkerTexture)
    }

    addEndpointLabel(position, text, offsetY)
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
        context.strokeText(text, 32, 32 + offsetY)
        context.fillText(text, 32, 32 + offsetY)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        this.addPoints([position], rayColor, 64, 17, map)
    }

    clearGeometry()
    {
        for (const child of [...this.group.children])
        {
            child.geometry.dispose()
            if (child.material.map !== this.hitMarkerTexture) child.material.map?.dispose()
            child.material.dispose()
            child.removeFromParent()
        }
    }

    clear()
    {
        this.clearGeometry()
        this.captureResult = null
        this.elements['profile-panel'].hidden = true
        this.elements['ray-profile-unavailable'].hidden = true
        this.results.hidden = true
    }

    destroy()
    {
        this.setSelecting(false)
        this.clear()
        this.group.removeFromParent()
        this.target?.dispose()
        this.profileTarget?.dispose()
        this.profileMaterial?.dispose()
        this.hitMarkerTexture?.dispose()
        this.captureMesh?.geometry.dispose()
        this.captureMaterial?.dispose()
    }
}
