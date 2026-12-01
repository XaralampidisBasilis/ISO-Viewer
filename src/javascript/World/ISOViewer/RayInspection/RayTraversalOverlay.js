import * as THREE from 'three'
import RayInspectionGpu from './RayInspectionGpu'
import RayInspectionResults from './RayInspectionResults'
import RayInspectionScene from './RayInspectionScene'
import { decodeRayCapture } from './RayInspectionCapture'
import { defaultRayColors } from './RayInspectionColors'

export { candidateColor, rayColor, skipColor } from './RayInspectionColors'

const chooseRay = 'Select ray, then click the scan. Orbit to inspect the path from the side.'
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
        this.selection = null
        this.captureKey = null
        this.dirty = false
        this.selecting = false
        this.button = document.getElementById('select-ray')
        this.clearButton = document.getElementById('clear-ray')
        this.status = document.getElementById('ray-inspection-status')
        this.panel = document.getElementById('ray-inspection')
        this.elements = experience.gui.elements
        this.results = new RayInspectionResults(this.elements)
        this.gpu = new RayInspectionGpu(viewer, experience)
        this.displayControls = Array.from(this.panel.querySelectorAll('[data-ray-option]'))
        this.colorControls = Array.from(this.panel.querySelectorAll('[data-ray-color]'))
        this.colors = { ...defaultRayColors }
        this.syncColorControls()
        this.preferences = {
            blockSkipping: true,
            cellTraversal: true,
            traceSampling: true,
            fills: true,
            crossings: true,
            skipStartBlocks: false,
            highlightRejections: false,
        }

        this.scene = new RayInspectionScene(viewer.mesh, this.colors)

        this.bindControls()
    }

    bindControls()
    {
        const { canvas, abort } = this.experience
        const options = { signal: abort.signal }

        this.button.addEventListener('click', () => this.setSelecting(!this.selecting), options)
        this.clearButton.addEventListener('click', () =>
        {
            this.reset()
            this.button.focus()
        }, options)
        this.elements['toggle-ray-results'].addEventListener('click', () =>
            this.results.setExpanded(this.elements['ray-results-body'].hidden), options)
        this.elements['reset-ray-colors'].addEventListener('click', () =>
        {
            Object.assign(this.colors, defaultRayColors)
            this.syncColorControls()
            this.applyColors()
        }, options)
        this.panel.addEventListener('change', ({ target }) =>
        {
            const color = target.dataset.rayColor
            if (color)
            {
                this.colors[color] = target.value
                this.applyColors()
                return
            }

            const option = target.dataset.rayOption
            if (!option) return

            this.preferences[option] = target.checked
            this.syncLayers()
            if (option === 'cellTraversal' && this.profile) this.showProfile()
            this.experience.invalidate()
        }, options)
        canvas.addEventListener('pointerdown', event =>
        {
            if (!this.selecting || !event.isPrimary || event.button !== 0) return
            if (this.selectionBlocked()) return

            // Consume the selection gesture before orbit/fly controls receive it.
            event.preventDefault()
            event.stopImmediatePropagation()
            this.select(event.clientX, event.clientY)
        }, { ...options, capture: true })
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

    setSelecting(selecting)
    {
        if (selecting) this.previousStatus = this.status.textContent
        this.selecting = selecting
        this.button.textContent = selecting ? 'Cancel' : 'Select ray'
        this.button.setAttribute('aria-pressed', String(selecting))
        this.experience.canvas.classList.toggle('ray-selecting', selecting)
        if (selecting)
        {
            this.status.textContent = 'Click the scan or press Enter. Escape cancels.'
            this.experience.canvas.focus({ preventScroll: true })
        }
        else this.status.textContent = this.previousStatus ?? this.status.textContent
    }

    reset()
    {
        this.setSelecting(false)
        this.selection = null
        this.clearButton.disabled = true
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
        this.clearButton.disabled = false
        this.results.setExpanded(true)
        this.dirty = true
        this.experience.invalidate()
    }

    sync()
    {
        const { configs, computes } = this.experience
        const enabled = configs.rayInspectionVisible
        this.panel.hidden = !enabled
        this.scene.group.visible = enabled
        if (!enabled && (this.selecting || this.selection)) this.reset()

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
            this.dirty = Boolean(this.selection)
        }
        this.syncLayers()
    }

    syncLayers()
    {
        const { configs } = this.experience
        const { layers } = this.scene
        const { MARCHING_METHOD, TRACE_SPACING, SKIPPING_ENABLED, SKIPPING_METHOD, BERNSTEIN_ENABLED } = this.viewer.material.defines
        const dda = MARCHING_METHOD === 0
        const hasBlocks = SKIPPING_ENABLED === 1
        const hasCells = dda || TRACE_SPACING === 1
        const hasStartBlocks = hasBlocks && SKIPPING_METHOD !== 0
        const blocks = hasBlocks && this.preferences.blockSkipping
        const cells = hasCells && this.preferences.cellTraversal
        const clippingBounds = configs.boundingBoxEnabled || configs.boundingBoxVisible
        const available = {
            blockSkipping: hasBlocks,
            cellTraversal: hasCells,
            traceSampling: MARCHING_METHOD === 1,
            fills: blocks || cells,
            crossings: hasBlocks || hasCells || clippingBounds,
            skipStartBlocks: hasStartBlocks,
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
        const { fills, crossings } = this.preferences
        layers.skipRegions.visible = layers.candidateBlocks.visible = blocks
        layers.skipRegionFill.visible = layers.candidateBlockFill.visible = fills && blocks
        layers.skipStartBlocks.visible = startWireframes
        layers.skipStartBlockFill.visible = fills && startWireframes
        layers.testedCells.visible = layers.rejectedCells.visible = cells
        layers.testedCellFill.visible = layers.rejectedCellFill.visible = fills && cells
        layers.blockCrossings.visible = layers.skipCrossings.visible = crossings && hasBlocks
        layers.skipBlockCrossings.visible = crossings && starts
        layers.cellCrossings.visible = crossings && hasCells
        layers.clippingBounds.visible = crossings && clippingBounds
        layers.traceSamples.visible = available.traceSampling && this.preferences.traceSampling
        this.scene.styleHighlights(starts, available.highlightRejections && this.preferences.highlightRejections)
        this.results.syncVisibility({
            visible: configs.rayInspectionVisible && Boolean(this.captureResult),
            profile: Boolean(this.profile),
            profileError: Boolean(this.profileError),
        })
    }

    /** Run after map updates and only when a selected ray needs capture. */
    update()
    {
        const { loading, applying, configs } = this.experience
        if (!this.dirty || loading || applying || !this.selection) return
        if (!configs.rayInspectionVisible) return
        this.dirty = false

        try
        {
            const capture = this.gpu.capture(this.selection)
            this.draw(capture)
        }
        catch (error)
        {
            this.clear()
            this.status.textContent = error.message || 'Could not inspect the selected ray.'
            console.error(error)
        }
    }

    draw(capture)
    {
        this.clear()
        const { defines, uniforms } = this.viewer.material
        const { spacing } = this.experience.computes.volumeMap
        const cellAlignedTraces = defines.TRACE_SPACING === 1
        const settings = {
            uniformStepping: defines.MARCHING_METHOD === 1,
            usesCells: defines.MARCHING_METHOD === 0 || cellAlignedTraces,
            bernsteinEnabled: defines.BERNSTEIN_ENABLED === 1,
            skippingEnabled: defines.SKIPPING_ENABLED === 1,
            blockSize: uniforms.u_volume.value.block_size,
            isovalue: uniforms.u_volume.value.isovalue,
        }
        const ray = decodeRayCapture(capture, settings, spacing)
        this.captureResult = ray
        this.status.textContent = this.results.showRay(ray)
        if (ray.hitState < 0)
        {
            this.syncLayers()
            return
        }

        this.scene.draw(ray, this.experience.computes.volumeMap.dimensions)
        try
        {
            this.profile = this.gpu.sampleProfile(ray)
            this.showProfile()
        }
        catch (error)
        {
            this.profile = null
            this.profileError = error.message || 'Could not sample the ray intensity profile.'
            this.results.showProfileError(this.profileError)
        }
        this.syncLayers()
    }

    showProfile()
    {
        const ray = this.captureResult
        const spans = this.preferences.cellTraversal ? ray.spans : ray.coarseSpans
        this.results.showProfile(ray, this.profile, spans, this.colors)
    }

    syncColorControls()
    {
        for (const input of this.colorControls) input.value = this.colors[input.dataset.rayColor]
    }

    applyColors()
    {
        this.results.setColors(this.colors)
        const ray = this.captureResult
        if (ray && ray.hitState >= 0)
        {
            // Reuse the frozen capture and profile. A palette change only redraws the display.
            this.scene.clear()
            this.scene.draw(ray, this.experience.computes.volumeMap.dimensions)
            this.syncLayers()
            if (this.profile) this.showProfile()
            this.experience.invalidate()
        }
    }

    clear()
    {
        this.scene.clear()
        this.captureResult = null
        this.profile = null
        this.profileError = null
        this.results.syncVisibility({ visible: false, profile: false, profileError: false })
    }

    destroy()
    {
        this.setSelecting(false)
        this.results.syncVisibility({ visible: false, profile: false, profileError: false })
        this.scene.destroy()
        this.gpu.destroy()
    }
}
