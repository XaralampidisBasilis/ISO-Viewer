import * as THREE from 'three'
import RayInspectionGpu from './RayInspectionGpu'
import RayInspectionResults from './RayInspectionResults'
import RayInspectionScene from './RayInspectionScene'
import { decodeRayCapture } from './RayInspectionCapture'

export { candidateColor, rayColor, skipColor } from './RayInspectionColors'

const chooseRay = 'Select ray, then click the scan. Orbit to inspect the path from the side.'
const controlsWithoutGeometry = ['profile', 'shading', 'summary', 'bernsteinOutcomes']
const optionalLayers = ['skipStartBlocks', 'bernsteinOutcomes']
const captureDefines = [
    'MARCHING_METHOD', 'TRACE_SPACING', 'TRACE_STEPS_PER_CELL', 'INTERPOLATION_METHOD', 'INTERSECTION_TEST',
    'SKIPPING_STRATEGY', 'SKIPPING_METHOD', 'SKIPPING_ENABLED', 'BBOX_ENABLED', 'BERNSTEIN_ENABLED',
    'VARIATION_METHOD', 'MAX_CELLS', 'MAX_BLOCKS', 'MAX_CELLS_IN_BLOCK', 'MAX_TRACES',
    'MAX_TRACES_IN_BLOCK', 'MAX_GROUPS', 'MAX_BLOCKS_IN_GROUP',
]
const fillOutlines = {
    candidateBlockFill: 'candidateBlocks',
    testedCellFill: 'testedCells',
    skipRegionFill: 'skipRegions',
    skipStartBlockFill: 'skipStartBlocks',
}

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
        this.layerControls = Array.from(this.panel.querySelectorAll('[data-ray-layer]'))
        this.preferences = { uniformCandidateBlocks: true, occupancySkipBlocks: true }
        const viewportLayers = []
        for (const { dataset: { rayLayer } } of this.layerControls)
        {
            this.preferences[rayLayer] = !optionalLayers.includes(rayLayer)
            if (!controlsWithoutGeometry.includes(rayLayer)) viewportLayers.push(rayLayer)
        }

        this.scene = new RayInspectionScene(viewer.mesh, [
            ...viewportLayers, 'clippingBounds', 'skipCrossings', 'skipBlockCrossings',
            'coincidentSkipBlocks', 'coincidentSkipBlockFill', 'rootTestedCells', 'rootTestedFill',
            'bernsteinRejectedCells', 'bernsteinRejectedFill', 'hitLabel', 'labels',
        ])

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
        this.panel.addEventListener('change', ({ target }) =>
        {
            const layer = target.dataset.rayLayer
            if (!layer) return

            const previousTestedCells = this.preferences.testedCells
            this.preferences[this.preferenceKey(layer)] = target.checked
            this.syncLayers()
            if (this.profile && (layer === 'shading' || previousTestedCells !== this.preferences.testedCells))
                this.showProfile()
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

    preferenceKey(layer)
    {
        const { MARCHING_METHOD, TRACE_SPACING, SKIPPING_METHOD } = this.viewer.material.defines
        if (layer === 'skipStartBlocks' && SKIPPING_METHOD === 0) return 'occupancySkipBlocks'
        return layer === 'candidateBlocks' && MARCHING_METHOD === 1 && TRACE_SPACING === 0
            ? 'uniformCandidateBlocks' : layer
    }

    layerAvailable(layer)
    {
        const { MARCHING_METHOD, TRACE_SPACING, SKIPPING_ENABLED, SKIPPING_METHOD, BERNSTEIN_ENABLED } = this.viewer.material.defines
        const outline = fillOutlines[layer] ?? layer
        if (outline === 'skipRegions') return SKIPPING_ENABLED === 1 && SKIPPING_METHOD !== 0
        if (['candidateBlocks', 'skipStartBlocks', 'blockCrossings'].includes(outline)) return SKIPPING_ENABLED === 1
        if (outline === 'testedCells' || layer === 'cellCrossings') return MARCHING_METHOD === 0 || TRACE_SPACING === 1
        if (layer === 'traceSamples') return MARCHING_METHOD === 1
        if (layer === 'bernsteinOutcomes') return MARCHING_METHOD === 0 && BERNSTEIN_ENABLED === 1
        return true
    }

    syncLayers()
    {
        const { configs } = this.experience
        const { layers } = this.scene
        const candidateBlocks = this.preferences[this.preferenceKey('candidateBlocks')]
        const skipRegions = this.layerAvailable('skipRegions') && this.preferences.skipRegions
        const skipBlocks = this.layerAvailable('skipStartBlocks') && this.preferences[this.preferenceKey('skipStartBlocks')]
        for (const input of this.layerControls)
        {
            const layer = input.dataset.rayLayer
            const available = this.layerAvailable(layer)
            const outline = fillOutlines[layer]
            let enabled = available
            if (outline) enabled &&= this.preferences[this.preferenceKey(outline)]
            else if (layer === 'blockCrossings') enabled &&= candidateBlocks || skipRegions || skipBlocks
            else if (layer === 'cellCrossings' || layer === 'bernsteinOutcomes') enabled &&= this.preferences.testedCells

            input.checked = available && this.preferences[this.preferenceKey(layer)]
            input.disabled = !enabled
            if (layers[layer]) layers[layer].visible = enabled && input.checked
        }

        const blockCrossings = this.layerAvailable('blockCrossings') && this.preferences.blockCrossings
        layers.blockCrossings.visible = blockCrossings && candidateBlocks
        layers.skipCrossings.visible = blockCrossings && skipRegions
        layers.skipBlockCrossings.visible = blockCrossings && skipBlocks

        // Prefer the mint appearance where a skipped region and its block coincide.
        layers.coincidentSkipBlocks.visible = skipBlocks && !skipRegions
        layers.coincidentSkipBlockFill.visible =
            skipBlocks && this.preferences.skipStartBlockFill && !layers.skipRegionFill.visible

        // Each cell uses either the ordinary pink geometry or its captured outcome layer.
        const showOutcomes = this.layerAvailable('bernsteinOutcomes') && this.preferences.bernsteinOutcomes
        const showTestedCells = layers.testedCells.visible
        const showTestedFill = layers.testedCellFill.visible
        layers.testedCells.visible = showTestedCells && !showOutcomes
        layers.testedCellFill.visible = showTestedFill && !showOutcomes
        layers.rootTestedCells.visible = layers.bernsteinRejectedCells.visible = showTestedCells && showOutcomes
        layers.rootTestedFill.visible = layers.bernsteinRejectedFill.visible = showTestedFill && showOutcomes
        layers.labels.visible = this.preferences.bounds
        layers.hitLabel.visible = this.preferences.hit
        layers.clippingBounds.visible = this.preferences.bounds && (configs.boundingBoxEnabled || configs.boundingBoxVisible)
        this.results.syncVisibility({
            visible: configs.rayInspectionVisible && Boolean(this.captureResult),
            summary: this.preferences.summary && Boolean(this.captureResult),
            profile: this.preferences.profile && Boolean(this.profile),
            profileError: this.preferences.profile && Boolean(this.profileError),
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
            cellAlignedTraces,
            usesCells: defines.MARCHING_METHOD === 0 || cellAlignedTraces,
            skippingEnabled: defines.SKIPPING_ENABLED === 1,
            occupancySkipping: defines.SKIPPING_METHOD === 0,
            bernsteinEnabled: defines.MARCHING_METHOD === 0 && defines.BERNSTEIN_ENABLED === 1,
            clippingEnabled: defines.BBOX_ENABLED === 1,
            skipMethod: this.elements.settings.querySelector('[data-config="skippingMethod"]').options[defines.SKIPPING_METHOD].text,
            interpolation: this.elements.settings.querySelector('[data-config="interpolationMethod"]').options[defines.INTERPOLATION_METHOD].text,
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
        const spans = this.preferences.testedCells ? ray.spans : ray.coarseSpans
        this.results.showProfile(ray, this.profile, this.preferences.shading ? spans : [])
    }

    clear()
    {
        this.scene.clear()
        this.captureResult = null
        this.profile = null
        this.profileError = null
        this.results.syncVisibility({ visible: false, summary: false, profile: false, profileError: false })
    }

    destroy()
    {
        this.setSelecting(false)
        this.results.syncVisibility({ visible: false, summary: false, profile: false, profileError: false })
        this.scene.destroy()
        this.gpu.destroy()
    }
}
