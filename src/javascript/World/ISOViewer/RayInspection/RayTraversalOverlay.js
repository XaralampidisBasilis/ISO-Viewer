import * as THREE from 'three'
import RayInspectionGpu from './RayInspectionGpu'
import RayInspectionResults from './RayInspectionResults'
import RayInspectionScene from './RayInspectionScene'
import { decodeRayCapture } from './RayInspectionCapture'
import setupRayInspectionTuning, { rayInspectionDefaults } from './RayInspectionTuning'

export { candidateColor, rayColor, skipColor } from './RayInspectionColors'

const chooseRay = 'Select ray, then click the scan. Rotate the view to inspect the path from the side.'
const maxRays = 5
const captureDefines = [
    'MARCHING_METHOD', 'TRACE_SPACING', 'TRACE_STEPS_PER_CELL', 'INTERPOLATION_METHOD', 'INTERSECTION_TEST',
    'SKIPPING_STRATEGY', 'SKIPPING_METHOD', 'SKIPPING_ENABLED', 'BBOX_ENABLED', 'BERNSTEIN_ENABLED',
    'VARIATION_METHOD', 'MAX_CELLS', 'MAX_BLOCKS', 'MAX_CELLS_IN_BLOCK', 'MAX_TRACES',
    'MAX_TRACES_IN_BLOCK', 'MAX_GROUPS', 'MAX_BLOCKS_IN_GROUP',
]

/** Coordinates ray selection, capture, and display for the inspector. */
export default class RayTraversalOverlay
{
    constructor(viewer, experience)
    {
        this.viewer = viewer
        this.experience = experience
        this.rays = Array(maxRays).fill(null)
        this.activeIndex = -1
        this.captureKey = null
        this.displayDirty = false
        this.selecting = false
        this.button = document.getElementById('select-ray')
        this.clearButton = document.getElementById('clear-ray')
        this.status = document.getElementById('ray-inspection-status')
        this.panel = document.getElementById('ray-inspection')
        this.elements = experience.gui.elements
        this.raySelect = this.elements['active-ray']
        this.results = new RayInspectionResults(this.elements)
        this.gpu = new RayInspectionGpu(viewer, experience)
        this.displayControls = Array.from(this.panel.querySelectorAll('[data-ray-option]'))
        this.tuning = { ...rayInspectionDefaults }
        this.preferences = {
            showOtherRays: false,
            blockSkipping: true,
            cellTraversal: true,
            traceSampling: true,
            crossings: true,
            skipStartBlocks: false,
            highlightRejections: false,
        }

        this.scenes = this.rays.map(() => new RayInspectionScene(viewer.mesh, this.tuning))
        setupRayInspectionTuning(this.elements['ray-inspection-tuning-panel'], this.tuning, changes =>
        {
            Object.assign(this.tuning, changes)
            this.displayDirty = true
            experience.invalidate()
        }, experience.abort.signal)

        this.bindControls()
    }

    bindControls()
    {
        const { canvas, abort } = this.experience
        const options = { signal: abort.signal }

        this.button.addEventListener('click', () => this.setSelecting(!this.selecting), options)
        this.clearButton.addEventListener('click', () =>
        {
            this.removeActiveRay()
            this.button.focus()
        }, options)
        this.raySelect.addEventListener('change', () => this.activateRay(Number(this.raySelect.value)), options)
        this.elements['toggle-ray-results'].addEventListener('click', () =>
        {
            this.stopPlayback()
            this.results.setExpanded(this.elements['ray-results-body'].hidden)
        }, options)
        this.elements['ray-steps'].addEventListener('toggle', () =>
        {
            if (!this.elements['ray-steps'].open) this.stopPlayback()
            this.syncStep()
            this.experience.invalidate()
        }, options)
        this.elements['ray-step-play'].addEventListener('click', () => this.togglePlayback(), options)
        const modeMenu = this.elements['ray-step-mode']
        this.playbackMode = modeMenu.querySelector('input:checked').value
        this.playbackDirection = 1
        const modeButton = modeMenu.querySelector('summary')
        const modeIcon = modeButton.querySelector('use')
        modeMenu.addEventListener('change', ({ target }) =>
        {
            this.playbackMode = target.value
            this.playbackDirection = 1
            modeIcon.setAttribute('href', '#ray-mode-icon-' + target.value)
            modeButton.title = 'Playback mode: ' + target.getAttribute('aria-label')
            modeButton.setAttribute('aria-label', modeButton.title)
        }, options)
        const speedMenu = this.elements['ray-step-speed']
        const speedButton = speedMenu.querySelector('summary')
        this.playbackSpeed = Number(speedMenu.querySelector('input:checked').value)
        speedMenu.addEventListener('change', ({ target }) =>
        {
            this.playbackSpeed = Number(target.value)
            const label = target.value + '×'
            speedButton.firstElementChild.textContent = label
            speedButton.setAttribute('aria-label', 'Playback speed: ' + label)
            if (this.playbackTimer !== undefined) this.startPlayback()
        }, options)
        for (const [menu, button] of [[modeMenu, modeButton], [speedMenu, speedButton]])
        {
            const close = () =>
            {
                menu.open = false
                button.focus()
            }
            menu.addEventListener('click', ({ target }) =>
            {
                if (target.type === 'radio') close()
            }, options)
            menu.addEventListener('keydown', event =>
            {
                const confirm = event.key === 'Enter' && event.target.type === 'radio'
                if (!menu.open || (event.key !== 'Escape' && !confirm)) return
                event.preventDefault()
                close()
                event.stopPropagation()
            }, options)
            document.addEventListener('click', ({ target }) =>
            {
                if (menu.open && !menu.contains(target)) menu.open = false
            }, options)
        }
        const seek = index =>
        {
            this.stopPlayback()
            this.setStep(index)
        }
        this.elements['ray-step-previous'].addEventListener('click', () => seek(this.activeRay?.stepIndex - 1), options)
        this.elements['ray-step-next'].addEventListener('click', () => seek(this.activeRay?.stepIndex + 1), options)
        this.elements['ray-step-scrubber'].addEventListener('input', ({ target }) => seek(target.valueAsNumber - 1), options)
        this.panel.addEventListener('change', ({ target }) =>
        {
            const option = target.dataset.rayOption
            if (!option) return

            this.preferences[option] = target.checked
            this.syncLayers()
            if (option === 'cellTraversal' && this.activeRay?.profile) this.showProfile(this.activeRay)
            this.experience.invalidate()
        }, options)
        canvas.addEventListener('pointerdown', event =>
        {
            this.pickStart = null
            if (!event.isPrimary || event.button !== 0) return
            if (this.selectionBlocked()) return
            if (!this.selecting)
            {
                if (this.activeRay) this.pickStart = [event.clientX, event.clientY]
                return
            }

            // Consume the selection gesture before the camera controls receive it.
            event.preventDefault()
            event.stopImmediatePropagation()
            this.select(event.clientX, event.clientY)
        }, { ...options, capture: true })
        canvas.addEventListener('pointermove', event =>
        {
            if (this.pickStart && Math.hypot(event.clientX - this.pickStart[0], event.clientY - this.pickStart[1]) > 4)
                this.pickStart = null
        }, options)
        canvas.addEventListener('pointercancel', () => { this.pickStart = null }, options)
        canvas.addEventListener('click', event =>
        {
            const start = this.pickStart
            this.pickStart = null
            if (!start || !this.experience.configs.rayInspectionVisible || this.selectionBlocked()) return
            if (Math.hypot(event.clientX - start[0], event.clientY - start[1]) <= 4)
                this.pickRay(event.clientX, event.clientY)
        }, options)
        canvas.addEventListener('keydown', event =>
        {
            if (!this.selecting || event.key !== 'Enter') return
            if (this.selectionBlocked()) return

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

    selectionBlocked()
    {
        const { loading, applying, pending } = this.experience
        return loading || applying || pending.size > 0
    }

    get activeRay()
    {
        return this.rays[this.activeIndex]
    }

    setSelecting(selecting)
    {
        if (selecting && !this.rays.includes(null)) return
        this.selecting = selecting
        this.button.setAttribute('aria-pressed', String(selecting))
        this.experience.canvas.classList.toggle('ray-selecting', selecting)
        this.syncRayControls()
        if (selecting)
            this.experience.canvas.focus({ preventScroll: true })
    }

    syncRayControls()
    {
        const active = this.activeRay
        this.button.textContent = this.selecting ? 'Cancel' : active ? 'Add ray' : 'Select ray'
        this.button.disabled = !this.selecting && !this.rays.includes(null)
        this.clearButton.disabled = !active
        this.elements['ray-slots'].hidden = !active
        this.raySelect.replaceChildren(...this.rays.flatMap((slot, index) =>
            slot ? [new Option(`Ray ${index + 1}`, String(index))] : []))
        this.raySelect.value = active ? String(this.activeIndex) : ''
        this.status.textContent = this.selecting ? 'Click the scan or press Enter. Escape cancels.' : active?.status ?? chooseRay
    }

    activateRay(index)
    {
        if (!this.rays[index] || index === this.activeIndex) return
        this.stopPlayback()
        this.activeIndex = index
        this.setSelecting(false)
        this.results.setExpanded(true)
        this.displayDirty = true
        this.experience.invalidate()
    }

    removeActiveRay()
    {
        if (!this.activeRay) return
        this.stopPlayback()
        this.rays[this.activeIndex] = null
        this.activeIndex = this.rays.findIndex(Boolean)
        this.setSelecting(false)
        this.displayDirty = true
        this.experience.invalidate()
    }

    reset()
    {
        this.stopPlayback()
        this.rays.fill(null)
        this.activeIndex = -1
        this.pickStart = null
        this.displayDirty = false
        this.setSelecting(false)
        for (const scene of this.scenes) scene.clear()
        this.elements['ray-steps'].open = false
        this.syncStep()
        this.results.syncVisibility({ visible: false, profile: false, profileError: false })
        this.experience.invalidate()
    }

    /** Freeze the ray in proxy-local coordinates so it follows the scan in either display space. */
    select(clientX, clientY)
    {
        const index = this.rays.indexOf(null)
        if (index < 0) return

        const { camera } = this.experience
        camera.interruptAlignment()
        const { ray } = this.raycasterAt(clientX, clientY)
        const size = this.viewer.size
        const selection = {
            origin: ray.origin.clone().divide(size),
            direction: ray.direction.clone().divide(size),
            cameraDirection: camera.instance.getWorldDirection(new THREE.Vector3()).divide(size),
        }
        this.rays[index] = { selection, dirty: true, status: 'Inspecting ray…' }
        this.activateRay(index)
    }

    raycasterAt(clientX, clientY)
    {
        const { canvas, camera } = this.experience
        const bounds = canvas.getBoundingClientRect()
        const pointer = new THREE.Vector2(
            (clientX - bounds.left) / bounds.width * 2 - 1,
            1 - (clientY - bounds.top) / bounds.height * 2,
        )
        camera.instance.updateMatrixWorld()
        const raycaster = new THREE.Raycaster()
        raycaster.setFromCamera(pointer, camera.instance)
        return raycaster
    }

    pickRay(clientX, clientY)
    {
        if (!this.preferences.showOtherRays || this.rays.filter(Boolean).length < 2) return
        const raycaster = this.raycasterAt(clientX, clientY)
        raycaster.params.Line2 = { threshold: 10 }
        const targets = new Map()
        for (const [index, scene] of this.scenes.entries())
        {
            if (index === this.activeIndex || !this.rays[index]?.capture) continue
            for (const line of [...scene.layers.path.children, ...scene.layers.extension.children])
                if (line.material.opacity > 0) targets.set(line, index)
        }
        const [hit] = raycaster.intersectObjects([...targets.keys()], false)
        if (hit) this.activateRay(targets.get(hit.object))
    }

    sync()
    {
        const { configs, computes } = this.experience
        const enabled = configs.rayInspectionVisible
        this.panel.hidden = !enabled
        if (!enabled && (this.selecting || this.activeRay)) this.reset()

        if (this.volume !== computes.volume)
        {
            this.volume = computes.volume
            this.reset()
        }

        // The frozen ray follows camera movement without replaying on the GPU.
        // Only settings and textures that affect its captured traversal enter this key.
        const { defines, uniforms } = this.viewer.material
        const textures = [computes.interpolationMap.texture, computes.occupancyMap.texture, computes.distanceMap?.texture]
        const key = JSON.stringify([
            ...textures.flatMap(texture => [texture?.uuid, texture?.version]),
            configs.isosurfaceValue,
            ...captureDefines.map(name => defines[name]),
            uniforms.u_volume.value.block_size,
        ])
        if (key !== this.captureKey)
        {
            this.captureKey = key
            for (const slot of this.rays)
                if (slot) slot.dirty = true
            this.displayDirty ||= Boolean(this.activeRay)
        }
        this.syncLayers()
    }

    syncLayers()
    {
        const { configs } = this.experience
        const { MARCHING_METHOD, TRACE_SPACING, SKIPPING_ENABLED, BERNSTEIN_ENABLED } = this.viewer.material.defines
        const dda = MARCHING_METHOD === 0
        const hasBlocks = SKIPPING_ENABLED === 1
        const hasCells = dda || TRACE_SPACING === 1
        const blocks = hasBlocks && this.preferences.blockSkipping
        const cells = hasCells && this.preferences.cellTraversal
        const clippingBounds = configs.boundingBoxEnabled || configs.boundingBoxVisible
        const available = {
            showOtherRays: this.rays.filter(Boolean).length > 1,
            blockSkipping: hasBlocks,
            cellTraversal: hasCells,
            traceSampling: MARCHING_METHOD === 1,
            crossings: hasBlocks || hasCells || clippingBounds,
            skipStartBlocks: hasBlocks,
            highlightRejections: dda && BERNSTEIN_ENABLED === 1,
        }
        for (const input of this.displayControls)
        {
            const option = input.dataset.rayOption
            input.checked = this.preferences[option]
            input.disabled = !available[option]
        }

        const starts = available.skipStartBlocks && this.preferences.skipStartBlocks
        const startWireframes = blocks && starts
        const { crossings } = this.preferences
        const layers = this.scenes[this.activeIndex]?.layers
        if (layers)
        {
            layers.skipRegions.visible = layers.candidateBlocks.visible = blocks
            layers.skipRegionFill.visible = layers.candidateBlockFill.visible = blocks
            layers.singleBlockSkips.visible = blocks && !starts
            layers.singleBlockSkipFill.visible = layers.singleBlockSkips.visible
            layers.skipStartBlocks.visible = startWireframes
            layers.skipStartBlockFill.visible = startWireframes
            layers.testedCells.visible = layers.rejectedCells.visible = cells
            layers.testedCellFill.visible = layers.rejectedCellFill.visible = cells
            layers.blockCrossings.visible = layers.skipCrossings.visible = crossings && hasBlocks
            layers.skipBlockCrossings.visible = crossings && starts
            layers.cellCrossings.visible = crossings && hasCells
            layers.clippingBounds.visible = crossings && clippingBounds
            layers.traceSamples.visible = available.traceSampling && this.preferences.traceSampling
        }
        for (const [index, scene] of this.scenes.entries())
        {
            scene.group.visible = configs.rayInspectionVisible && Boolean(this.rays[index]) &&
                (index === this.activeIndex || this.preferences.showOtherRays)
            scene.styleHighlights(starts, available.highlightRejections && this.preferences.highlightRejections)
        }

        const active = this.activeRay
        this.results.syncVisibility({
            visible: configs.rayInspectionVisible && Boolean(active?.capture),
            profile: Boolean(active?.profile),
            profileError: Boolean(active?.profileError),
        })
    }

    /** Read pending traversals once and reuse each ray's cached profile on selection. */
    update()
    {
        const { loading, applying, configs } = this.experience
        if (!this.displayDirty || loading || applying || !configs.rayInspectionVisible) return
        this.displayDirty = false

        for (const slot of this.rays)
            if (slot?.dirty) this.captureRay(slot)

        const active = this.activeRay
        if (active?.capture?.hitState >= 0 && !active.profile && !active.profileError)
        {
            try
            {
                active.profile = this.gpu.sampleProfile(active.capture)
            }
            catch (error)
            {
                active.profileError = error.message || 'Could not sample the ray intensity profile.'
                console.error(error)
            }
        }
        this.redraw()
    }

    captureRay(slot)
    {
        if (slot === this.activeRay) this.stopPlayback()
        slot.dirty = false
        slot.capture = null
        slot.profile = null
        slot.profileError = null
        slot.stepIndex = 0
        const { defines, uniforms } = this.viewer.material
        const { spacing } = this.experience.computes.volumeMap
        const settings = {
            uniformStepping: defines.MARCHING_METHOD === 1,
            usesCells: defines.MARCHING_METHOD === 0 || defines.TRACE_SPACING === 1,
            bernsteinEnabled: defines.BERNSTEIN_ENABLED === 1,
            skippingEnabled: defines.SKIPPING_ENABLED === 1,
            blockSize: uniforms.u_volume.value.block_size,
            isovalue: uniforms.u_volume.value.isovalue,
        }
        try
        {
            slot.capture = decodeRayCapture(this.gpu.capture(slot.selection), settings, spacing)
        }
        catch (error)
        {
            slot.status = error.message || 'Could not inspect the selected ray.'
            console.error(error)
        }
    }

    redraw()
    {
        const { dimensions } = this.experience.computes.volumeMap
        const multiple = this.rays.filter(Boolean).length > 1
        for (const [index, scene] of this.scenes.entries())
        {
            scene.clear()
            const ray = this.rays[index]?.capture
            if (ray?.hitState >= 0)
                scene.draw(ray, dimensions, { comparison: index !== this.activeIndex, number: multiple ? index + 1 : null })
        }

        const active = this.activeRay
        if (active?.capture)
        {
            this.elements['ray-results-title'].textContent = multiple ? 'Ray results · Ray ' + (this.activeIndex + 1) : 'Ray results'
            active.status = this.results.showRay(active.capture, this.tuning)
            if (active.profile) this.showProfile(active)
            if (active.profileError) this.results.showProfileError(active.profileError)
        }
        this.syncStep()
        this.syncRayControls()
        this.syncLayers()
    }

    showProfile({ capture, profile })
    {
        const spans = this.preferences.cellTraversal ? capture.spans : capture.coarseSpans
        this.results.showProfile(capture, profile, spans, this.tuning)
    }

    togglePlayback()
    {
        if (this.playbackTimer !== undefined) this.stopPlayback()
        else this.startPlayback()
    }

    startPlayback()
    {
        const ray = this.activeRay
        const last = (ray?.capture?.steps.length ?? 0) - 1
        if (last < 1) return
        if (ray.stepIndex === last && this.playbackTimer === undefined && this.playbackMode !== 'bounce') this.setStep(0)

        const button = this.elements['ray-step-play']
        button.toggleAttribute('data-playing', true)
        button.title = 'Pause traversal'
        button.setAttribute('aria-label', button.title)
        clearInterval(this.playbackTimer)
        this.playbackTimer = setInterval(() =>
        {
            const mode = this.playbackMode
            if (mode === 'bounce')
            {
                if (ray.stepIndex === 0) this.playbackDirection = 1
                if (ray.stepIndex === last) this.playbackDirection = -1
                this.setStep(ray.stepIndex + this.playbackDirection)
                return
            }

            const wrap = mode === 'repeat' && ray.stepIndex === last
            this.setStep(wrap ? 0 : ray.stepIndex + 1)
            if (ray.stepIndex === last && mode === 'once') this.stopPlayback()
        }, 250 / this.playbackSpeed)
    }

    stopPlayback()
    {
        clearInterval(this.playbackTimer)
        this.playbackTimer = undefined
        const button = this.elements['ray-step-play']
        button.toggleAttribute('data-playing', false)
        button.title = 'Play traversal'
        button.setAttribute('aria-label', button.title)
    }

    setStep(index)
    {
        const active = this.activeRay
        const count = active?.capture?.steps.length
        if (!count || !Number.isInteger(index)) return
        const next = THREE.MathUtils.clamp(index, 0, count - 1)
        if (next === active.stepIndex) return

        active.stepIndex = next
        this.syncStep()
        this.experience.invalidate()
    }

    syncStep()
    {
        const active = this.activeRay
        const ray = active?.capture
        const step = this.results.showTraversalStep(ray, active?.stepIndex ?? 0)
        this.elements['ray-step-play'].disabled = !step || ray.steps.length < 2
        this.scenes[this.activeIndex]?.showStep(ray, step)
    }

    destroy()
    {
        this.stopPlayback()
        this.setSelecting(false)
        this.results.syncVisibility({ visible: false, profile: false, profileError: false })
        for (const scene of this.scenes) scene.destroy()
        this.gpu.destroy()
    }
}
