import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import fragmentShader from '../../../shaders/iso_viewer/capture.glsl'
import profileShader from '../../../shaders/iso_viewer/profile.glsl'
import { appendBox } from './RayInspectionGeometry'
import { decodeRayCapture } from './RayInspectionCapture'
import { drawRayProfile } from './RayIntensityProfile'
import { candidateColor, crossingColor, hitColor, hitRingColor, pathColor, skipColor, spanColors, testedColor } from './RayInspectionColors'

const chooseRay = 'Select ray, then click the scan. Orbit to inspect the path from the side.'
export const rayColor = '#ffffff'
export { candidateColor, skipColor }
const spanRGB = Object.fromEntries(Object.entries(spanColors).map(([kind, color]) =>
    [kind, new Float32Array(new THREE.Color(color).toArray())]))
const boundaryTolerance = 1e-5
const profileSamples = 320
const resultLayers = ['profile', 'shading', 'summary']
const fillOutlines = { candidateBlockFill: 'candidateBlocks', testedCellFill: 'testedCells', skipRegionFill: 'skipRegions' }
const presets = {
    full: [],
    coarse: ['testedCells', 'cellCrossings', 'traceSamples'],
    fine: ['candidateBlocks', 'skipRegions', 'blockCrossings', 'extension'],
}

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
        this.preset = this.elements['ray-preset']
        this.layerControls = Array.from(this.panel.querySelectorAll('[data-ray-layer]'))
        this.preferences = { uniformCandidateBlocks: false }
        this.layers = {}
        for (const { dataset: { rayLayer } } of this.layerControls)
        {
            this.preferences[rayLayer] = true
            if (resultLayers.includes(rayLayer)) continue
            const group = new THREE.Group()
            this.layers[rayLayer] = group
            this.group.add(group)
        }
        for (const layer of ['clippingBounds', 'skipCrossings', 'coarsePath', 'hitLabel'])
        {
            this.layers[layer] = new THREE.Group()
            this.group.add(this.layers[layer])
        }
        const { canvas, abort } = experience
        const options = { signal: abort.signal }

        this.button.addEventListener('click', () => this.setSelecting(!this.selecting), options)
        this.elements['toggle-ray-results'].addEventListener('click', () =>
            this.setResultsExpanded(this.elements['ray-results-body'].hidden), options)
        this.panel.addEventListener('change', ({ target }) =>
        {
            const layer = target.dataset.rayLayer
            const previousTestedCells = this.preferences.testedCells
            if (layer)
            {
                this.preferences[this.preferenceKey(layer)] = target.checked
            }
            else if (target === this.preset && Object.hasOwn(presets, target.value))
            {
                for (const { dataset: { rayLayer } } of this.layerControls)
                {
                    if (resultLayers.includes(rayLayer) || fillOutlines[rayLayer] || !this.layerAvailable(rayLayer)) continue
                    this.preferences[this.preferenceKey(rayLayer)] = this.presetVisibility(target.value, rayLayer)
                }
            }
            this.syncLayers()
            if (this.profile && (layer === 'shading' || previousTestedCells !== this.preferences.testedCells))
                this.showProfile()
            this.experience.invalidate()
        }, options)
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
        if (!enabled && (this.selecting || this.selection)) this.reset()

        if (this.volume !== computes.volume)
        {
            this.volume = computes.volume
            this.reset()
        }

        const { defines, uniforms } = this.viewer.material
        const key = JSON.stringify([
            computes.interpolationMap.texture.uuid,
            computes.interpolationMap.texture.version,
            computes.occupancyMap.texture.uuid,
            computes.occupancyMap.texture.version,
            computes.distanceMap?.texture.uuid,
            computes.distanceMap?.texture.version,
            configs.isosurfaceValue,
            ...['MARCHING_METHOD', 'TRACE_SPACING', 'TRACE_STEPS_PER_CELL', 'INTERPOLATION_METHOD', 'INTERSECTION_TEST', 'SKIPPING_STRATEGY',
                'SKIPPING_METHOD', 'SKIPPING_ENABLED', 'BBOX_ENABLED', 'BERNSTEIN_ENABLED',
                'VARIATION_METHOD', 'MAX_CELLS', 'MAX_BLOCKS', 'MAX_CELLS_IN_BLOCK', 'MAX_TRACES',
                'MAX_TRACES_IN_BLOCK', 'MAX_GROUPS', 'MAX_BLOCKS_IN_GROUP'].map(name => defines[name]),
            uniforms.u_volume.value.block_size,
        ])
        if (key !== this.captureKey)
        {
            this.captureKey = key
            this.dirty = Boolean(this.selection)
        }
        this.syncLayers()
    }

    preferenceKey(layer)
    {
        const { MARCHING_METHOD, TRACE_SPACING } = this.viewer.material.defines
        return layer === 'candidateBlocks' && MARCHING_METHOD === 1 && TRACE_SPACING === 0
            ? 'uniformCandidateBlocks' : layer
    }

    layerAvailable(layer)
    {
        const { MARCHING_METHOD, TRACE_SPACING, SKIPPING_ENABLED } = this.viewer.material.defines
        const outline = fillOutlines[layer] ?? layer
        if (['candidateBlocks', 'skipRegions', 'blockCrossings'].includes(outline)) return SKIPPING_ENABLED === 1
        if (outline === 'testedCells' || layer === 'cellCrossings') return MARCHING_METHOD === 0 || TRACE_SPACING === 1
        if (layer === 'traceSamples') return MARCHING_METHOD === 1
        return true
    }

    presetVisibility(preset, layer)
    {
        if (preset === 'full' && this.preferenceKey(layer) === 'uniformCandidateBlocks') return false
        return !presets[preset].includes(layer)
    }

    syncLayers()
    {
        const { configs } = this.experience
        const ray = this.captureResult
        const candidateBlocks = this.preferences[this.preferenceKey('candidateBlocks')]
        const skipRegions = this.preferences.skipRegions
        const eligible = []
        for (const input of this.layerControls)
        {
            const layer = input.dataset.rayLayer
            const available = this.layerAvailable(layer)
            const outline = fillOutlines[layer]
            input.parentElement.hidden = !available
            input.checked = this.preferences[this.preferenceKey(layer)]
            if (outline) input.disabled = !this.preferences[this.preferenceKey(outline)]
            else if (layer === 'blockCrossings') input.disabled = !candidateBlocks && !skipRegions
            else if (layer === 'cellCrossings') input.disabled = !this.preferences.testedCells
            if (this.layers[layer]) this.layers[layer].visible = available && input.checked && !input.disabled
            if (available && !outline && !resultLayers.includes(layer)) eligible.push(input)
        }
        this.elements['ray-wireframe-options'].hidden =
            !['candidateBlocks', 'testedCells', 'skipRegions'].some(layer => this.layerAvailable(layer))
        const coarse = this.elements['ray-coarse-preset']
        coarse.disabled = !this.layerAvailable('skipRegions')
        this.preset.value = Object.keys(presets).find(preset =>
            (preset !== 'coarse' || !coarse.disabled) &&
            eligible.every(input => input.checked === this.presetVisibility(preset, input.dataset.rayLayer))) ?? 'custom'

        const blockCrossings = this.layerAvailable('blockCrossings') && this.preferences.blockCrossings
        this.layers.blockCrossings.visible = blockCrossings && candidateBlocks
        this.layers.skipCrossings.visible = blockCrossings && skipRegions
        const coarsePath = ray && this.displaySpans(ray) !== ray.spans
        this.layers.path.visible = this.preferences.path && !coarsePath
        this.layers.coarsePath.visible = this.preferences.path && Boolean(coarsePath)
        if (ray) this.syncPathColors(ray, candidateBlocks, skipRegions)
        this.layers.hitLabel.visible = this.preferences.labels && this.preferences.hit
        this.layers.clippingBounds.visible = this.preferences.bounds && (configs.boundingBoxEnabled || configs.boundingBoxVisible)
        this.results.hidden = !configs.rayInspectionVisible || !this.captureResult
        const validRay = this.captureResult?.hitState >= 0
        this.elements['profile-panel'].hidden = !this.preferences.profile || !this.profile
        this.elements['ray-profile-unavailable'].hidden = !this.preferences.profile || !this.profileError
        this.elements['ray-summary-panel'].hidden = !validRay || !this.preferences.summary
    }

    syncPathColors(ray, candidateBlocks, skipRegions)
    {
        const colorsByKind = {
            ...spanRGB,
            skipped: skipRegions ? spanRGB.skipped : spanRGB.unclassified,
            candidate: candidateBlocks ? spanRGB.candidate : spanRGB.unclassified,
        }
        for (const [layer, spans] of [['path', ray.spans], ['coarsePath', ray.coarseSpans]])
        {
            const line = this.layers[layer].children[0]
            if (!line) continue

            // Both endpoints share an interleaved RGB buffer.
            const colors = line.geometry.getAttribute('instanceColorStart').data
            const { array, stride } = colors
            let changed = false
            for (const [index, { kind }] of spans.entries())
            {
                const rgb = colorsByKind[kind]
                const offset = index * stride
                if (array[offset] === rgb[0] && array[offset + 1] === rgb[1] && array[offset + 2] === rgb[2]) continue
                array.set(rgb, offset)
                array.set(rgb, offset + 3)
                changed = true
            }
            if (changed) colors.needsUpdate = true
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
     * Interval rows hold [min,kind], [max,entry], and [grid coords,exit].
     * Point records hold [position,kind] and the ray distance in row 1.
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

    draw(capture)
    {
        this.clear()
        const { defines, uniforms } = this.captureMaterial
        const { spacing } = this.experience.computes.volumeMap
        const cellAlignedTraces = defines.TRACE_SPACING === 1
        const settings = {
            uniformStepping: defines.MARCHING_METHOD === 1,
            cellAlignedTraces,
            usesCells: defines.MARCHING_METHOD === 0 || cellAlignedTraces,
            skippingEnabled: defines.SKIPPING_ENABLED === 1,
            clippingEnabled: defines.BBOX_ENABLED === 1,
            skipMethod: this.elements.settings.querySelector('[data-config="skippingMethod"]').options[defines.SKIPPING_METHOD].text,
            interpolation: this.elements.settings.querySelector('[data-config="interpolationMethod"]').options[defines.INTERPOLATION_METHOD].text,
            blockSize: uniforms.u_volume.value.block_size,
            isovalue: uniforms.u_volume.value.isovalue,
        }
        const ray = decodeRayCapture(capture, settings, spacing)
        this.captureResult = ray
        this.elements['ray-hit-cell-note'].hidden = !ray.hitOutsideCandidateBlocks
        const description = [
            'Full traversal',
            ray.uniformStepping ? 'Uniform stepping' : 'DDA',
            ...(ray.uniformStepping ? [ray.cellAlignedTraces ? 'Equal steps per cell' : 'Fixed spacing'] : []),
            ray.interpolation,
            `Isovalue ${ray.isovalue.toFixed(3)}`,
            ray.skippingEnabled ? `${ray.skipMethod}, ${ray.blockSize} cells per side` : 'Skipping off',
            ray.clippingEnabled ? 'Clipping on' : 'Clipping off',
        ]
        this.elements['ray-capture-settings'].textContent = description.join(' · ')

        if (ray.hitState < 0)
        {
            const outcome = ray.volumeExit > ray.volumeEntry ? 'Ray misses the clipped bounds.' : 'Ray misses the volume.'
            this.elements['ray-outcome'].textContent = outcome
            this.status.textContent = outcome + ' Select another ray.'
            this.syncLayers()
            return
        }

        this.elements['ray-outcome'].textContent = ray.hitState === 1
            ? `First hit at ${ray.hitDistance.toFixed(2)} mm` : 'Exited bounds without a hit'
        this.status.textContent = ''
        this.drawGeometry(ray)
        this.showSummary(ray)
        try
        {
            this.profile = this.sampleProfile(ray)
            this.showProfile()
        }
        catch (error)
        {
            this.profile = null
            this.profileError = error.message || 'Could not sample the ray intensity profile.'
            this.elements['ray-profile-unavailable'].textContent = this.profileError
        }
        this.syncLayers()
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

        return {
            values, hitValue,
            length: (ray.volumeExit - ray.volumeEntry) * ray.mmPerStep,
        }
    }

    displaySpans(ray)
    {
        return this.preferences.testedCells ? ray.spans : ray.coarseSpans
    }

    showProfile()
    {
        const ray = this.captureResult
        const canvas = this.elements['ray-profile']
        const spans = this.preferences.shading ? this.displaySpans(ray) : []
        drawRayProfile(canvas, this.profile, ray, spans)

        const kinds = new Set(spans.map(({ kind }) => kind))
        const shading = [
            kinds.has('skipped') ? ' Blue shading marks skipped intervals.' : '',
            kinds.has('candidate') ? ' Amber shading marks candidate intervals.' : '',
            kinds.has('tested') ? ' Pink shading marks tested cell intervals.' : '',
        ].join('')
        const hit = ray.hitState === 1
            ? ` A rose point with a white ring marks the first hit at ${ray.hitDistance.toFixed(2)} mm with value ${this.profile.hitValue.toFixed(6)}.`
            : ' No surface hit.'
        canvas.setAttribute('aria-label',
            `Normalized intensity from volume entry to exit. Isovalue ${ray.isovalue.toFixed(3)}.${shading}${hit}`)
    }

    drawGeometry(ray)
    {
        const at = distance => this.local(ray.origin.clone().addScaledVector(ray.direction, distance))
        const dimensions = this.experience.computes.volumeMap.dimensions.toArray()
        const boxes = (regions, edges) =>
        {
            const positions = []
            for (const { minimum, maximum } of regions) appendBox(positions, minimum, maximum, dimensions, edges)
            return positions
        }
        this.addBoxFill('skipRegionFill', ray.skipRegions, skipColor, 0.06)
        this.addBoxFill('candidateBlockFill', ray.uniqueBlocks, candidateColor, 0.06)
        this.addBoxFill('testedCellFill', ray.uniqueCells, testedColor, 0.08)
        this.addLines('skipRegions', boxes(ray.skipRegions), skipColor, 1.25, 10, 0.8)
        this.addLines('candidateBlocks', boxes(ray.uniqueBlocks), candidateColor, 1.5, 10, 0.8)
        this.addLines('testedCells', boxes(ray.uniqueCells, new Set()), testedColor, 1.25, 10.5)

        const addPath = (layer, spans) =>
        {
            const positions = [], colors = []
            for (const { entry, exit, kind } of spans)
            {
                const rgb = spanRGB[kind]
                positions.push(...at(entry).toArray(), ...at(exit).toArray())
                colors.push(...rgb, ...rgb)
            }
            this.addLines(layer, positions, rayColor, 2, 11, 1, colors)
        }
        addPath('path', ray.spans)
        if (ray.coarseSpans !== ray.spans) addPath('coarsePath', ray.coarseSpans)
        const extension = []
        for (const [start, end] of [[ray.volumeEntry, ray.start], [ray.end, ray.volumeExit]])
            if (end > start) extension.push(...at(start).toArray(), ...at(end).toArray())
        const dashed = this.addLines('extension', extension, pathColor, 2, 11, 0.22)
        if (dashed) useScreenSpaceDashes(dashed.material)

        const crossings = distances =>
        {
            const points = []
            let previous = -Infinity
            for (const distance of distances.sort((a, b) => a - b))
            {
                if (distance <= ray.start + boundaryTolerance || distance >= ray.end - boundaryTolerance) continue
                if (distance - previous <= boundaryTolerance) continue
                points.push(at(distance))
                previous = distance
            }
            return points
        }
        this.addCrossings('blockCrossings', crossings(ray.candidateBlocks.flatMap(({ entry, exit }) => [entry, exit])))
        this.addCrossings('skipCrossings', crossings(ray.skipRegions.flatMap(({ entry, exit }) => [entry, exit])))

        if (ray.uniformStepping)
            this.addCrossings('traceSamples', ray.traceSamples.map(({ position }) => this.local(position)), testedColor)
        if (ray.usesCells)
        {
            const points = crossings(ray.testedCells.map(({ exit }) => exit))
            this.addCrossings('cellCrossings', points)
        }

        if (ray.bounds) this.addCrossings('clippingBounds', [at(ray.bounds.start), at(ray.bounds.end)])
        this.addMarker('bounds', [at(ray.volumeEntry), at(ray.volumeExit)], rayColor, 10, 15)
        this.addLabel('labels', at(ray.volumeEntry), 'Entry', -16)
        this.addLabel('labels', at(ray.volumeExit), 'Exit', 16)
        if (ray.hitState === 1)
        {
            const hit = this.local(ray.hit)
            this.addPoints('hit', [hit], hitColor, 12, 16, { centerSize: 9, rimColor: hitRingColor })
            this.addLabel('hitLabel', hit, 'Hit', 0, 18)
        }
    }

    showSummary(ray)
    {
        for (const id of ['ray-skipped-regions', 'ray-occupied-blocks', 'ray-blocks', 'ray-occupancy-fetches', 'ray-distance-fetches'])
            this.elements[id].parentElement.hidden = !ray.skippingEnabled
        for (const id of ['ray-cells', 'ray-cell-visits'])
            this.elements[id].parentElement.hidden = !ray.usesCells
        for (const id of ['ray-traces', 'ray-trace-steps'])
            this.elements[id].parentElement.hidden = !ray.uniformStepping

        const { blockVisits, cellVisits, traceSteps, volumeFetches, occupancyFetches, distanceFetches } = ray.stats
        const values = {
            'ray-skipped-regions': ray.skippedCount,
            'ray-occupied-blocks': ray.uniqueBlocks.length,
            'ray-blocks': blockVisits,
            'ray-cells': ray.uniqueCells.length,
            'ray-traces': ray.traceSamples.length,
            'ray-fetches': volumeFetches + occupancyFetches + distanceFetches,
            'ray-cell-visits': cellVisits,
            'ray-trace-steps': traceSteps,
            'ray-volume-fetches': volumeFetches,
            'ray-occupancy-fetches': occupancyFetches,
            'ray-distance-fetches': distanceFetches,
        }
        for (const [id, value] of Object.entries(values)) this.elements[id].textContent = value.toLocaleString()
    }

    addBoxFill(layer, regions, color, opacity)
    {
        if (!regions.length) return

        const geometry = new THREE.BoxGeometry(1, 1, 1)
        const material = new THREE.MeshBasicMaterial({
            color, opacity, transparent: true, depthTest: false, depthWrite: false,
        })
        const boxes = new THREE.InstancedMesh(geometry, material, regions.length)
        const { dimensions } = this.experience.computes.volumeMap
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
        this.addPoints(layer, positions, color, 8, 14, { centerSize: 5 })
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

    addMarker(layer, positions, color, size, order)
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
        this.addPoints(layer, positions, color, size, order, { map: this.hitMarkerTexture })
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

    clearGeometry()
    {
        for (const layer of Object.values(this.layers))
        {
            for (const child of [...layer.children])
            {
                child.geometry.dispose()
                if (child.material.map !== this.hitMarkerTexture) child.material.map?.dispose()
                child.material.dispose()
                child.dispose?.()
            }
            layer.clear()
        }
    }

    clear()
    {
        this.clearGeometry()
        this.captureResult = null
        this.profile = null
        this.profileError = null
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
