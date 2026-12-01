import * as THREE from 'three'
import Configs from './Utils/Configs'
import Sizes from './Utils/Sizes'
import Time from './Utils/Time'
import Stats from './Utils/Stats'
import Camera from './Camera'
import Renderer from './Renderer'
import World from './World/World'
import Resources from './Utils/Resources'
import Computes from './Computes/Computes'
import { variantStages } from './Computes/Variants'
import sources from './sources'
import { measurePeakTextureMemory, setTensorflow } from './tensorflow'

// Keep other volumes within the tested high-detail CTA voxel budget.
const localVoxelBudget = 410 * 410 * 236

export default class Experience
{
    static instance = null

    constructor(canvas, context, gui)
    {
        if (Experience.instance) return Experience.instance
        Experience.instance = this
        window.experience = this

        this.canvas = canvas
        this.context = context
        this.gui = gui
        this.abort = new AbortController()
        this.dirty = true
        this.ready = false
        this.loading = false
        this.pending = new Map()
        this.maxTextureSize = context.getParameter(context.MAX_3D_TEXTURE_SIZE)

        const viewport = canvas.parentElement
        this.configs = new Configs()
        this.sizes = new Sizes(viewport)
        this.scene = new THREE.Scene()
        this.camera = new Camera()
        this.renderer = new Renderer()
        this.resources = new Resources()
        this.computes = new Computes()
        this.world = new World()
        this.stats = new Stats()
        this.time = new Time()

        this.sizes.on('resize', () =>
        {
            this.camera.resize()
            this.renderer.resize()
            this.invalidate()
        })
        this.time.on('tick', () => this.update())
        this.configs.on('change', event =>
        {
            const previous = this.pending.get(event.key)
            this.pending.set(event.key, previous ?? event.oldValue)
            this.renderer.benchmark.stop('Benchmark canceled because a viewer setting changed.')
        })
        const signal = this.abort.signal
        canvas.addEventListener('webglcontextlost', event =>
        {
            event.preventDefault()
            this.ready = false
            this.contextLost = true
            this.renderer.benchmark.stop('The browser lost the graphics context.')
            if (this.stats.active) this.stats.setActive(false)
            else this.stats.reset()
            this.gui.fail(new Error('The browser lost the graphics context. Reload to restart the viewer.'), true)
        }, { signal })
        document.addEventListener('visibilitychange', () =>
        {
            if (document.hidden) this.renderer.benchmark.stop('Benchmark canceled because the tab was hidden.')
            this.stats.reset()
            this.invalidate()
        }, { signal })
        window.addEventListener('pagehide', event =>
        {
            if (!event.persisted) this.destroy()
        }, { signal })

        gui.connect(this)
    }

    invalidate()
    {
        this.dirty = true
    }

    cameraChanged()
    {
        if (!this.ready) return
        if (this.configs.adaptiveResolution)
        {
            this.renderer.setInteractionScale(0.72)
            clearTimeout(this.settleTimer)
            this.settleTimer = setTimeout(() =>
            {
                this.renderer.setInteractionScale(1)
                this.invalidate()
            }, 160)
        }
        this.invalidate()
    }

    update()
    {
        if (document.hidden || this.contextLost || this.measuringVariants) return
        if (this.renderer.benchmark.run)
        {
            this.renderer.benchmark.update()
            return
        }

        this.camera.update()
        if (!this.ready) return

        if (this.pending.size && !this.loading && !this.applying) this.applySettings()
        const canMeasure = !this.loading && !this.applying
        if (!this.dirty && !(canMeasure && this.stats.active))
        {
            if (canMeasure) this.stats.idle()
            return
        }

        this.dirty = false
        this.renderer.update()
        if (canMeasure) this.stats.frame()
    }

    startGpuBenchmark()
    {
        if (!this.ready || this.loading || this.applying || this.pending.size || this.contextLost)
            throw new Error('Wait for the current viewer update to finish.')
        if (this.camera.alignment)
            throw new Error('Wait for the camera to finish moving.')

        const { configs } = this
        if (!configs.surfaceVisible || configs.effectiveDebugView || configs.propagationEnabled ||
            configs.occupancyWireframeVisible || configs.boundingBoxVisible || configs.volumeBoxVisible ||
            configs.rayInspectionVisible)
            throw new Error('Show the surface and turn off diagnostics, ray inspection, and wireframes.')

        const { width, height, pixelRatio } = this.sizes
        this.renderer.benchmark.start(this.camera.instance, Math.floor(width * pixelRatio), Math.floor(height * pixelRatio))
        this.invalidate()
    }

    validateGrid(volume, factor, blockSize, skippingMethod)
    {
        const dimensions = volume.dimensions.map(size => Math.ceil(size * factor))
        if (Math.max(...dimensions) > this.maxTextureSize)
            throw new Error('This graphics device cannot fit the selected volume detail.')

        const octantDepth = Math.ceil((dimensions[2] + 1) / blockSize) * 8
        if (octantDepth > this.maxTextureSize &&
            (skippingMethod === 'anisotropicDistance' || skippingMethod === 'extendedAnisotropicDistance'))
            throw new Error('Select isotropic distance or block occupancy to fit this GPU’s texture limit.')
    }

    loadQuality(quality = 'preview')
    {
        const source = Object.hasOwn(sources, quality) ? sources[quality] : null
        if (!source || this.quality === quality) return
        return this.loadScan(quality, source)
    }

    loadLocal(file)
    {
        return this.loadScan('local', null, file)
    }

    async loadScan(quality, source, file)
    {
        if (this.loading || this.applying || this.contextLost) return
        this.renderer.benchmark.stop('Benchmark canceled because a scan is loading.')

        const initial = !this.ready
        const reframe = initial || Boolean(file) || source.title !== this.scanTitle
        const signal = this.abort.signal
        const previousSkippingMethod = this.configs.skippingMethod
        const previousIsovalue = this.configs.isosurfaceValue
        this.loading = true
        this.stats.reset()
        this.gui.busy(true)
        const loadingLabel = file ? 'Reading the local volume' : source.loadingLabel ?? 'Downloading the benchmark'
        this.gui.startScanLoad(file ? 'Opening a volume from this device' : source.loadingDescription ?? source.title)
        const progress = (loaded, total) => this.gui.setProgress(true, loadingLabel, loaded, total)
        progress()

        try
        {
            this.backend ??= setTensorflow()
            const data = file
                ? this.resources.loadFile(file, progress, signal)
                : this.resources.loadVolume(source.path, progress, signal)
            const [volume] = await Promise.all([
                data,
                this.backend,
            ])

            const voxelCount = volume.dimensions.reduce((count, size) => count * size, 1)
            const factor = source?.factor ?? Math.min(1, Math.cbrt(localVoxelBudget / voxelCount),
                this.maxTextureSize / Math.max(...volume.dimensions))
            const range = source?.range
            const octantDepth = Math.ceil((Math.ceil(volume.dimensions[2] * factor) + 1) / this.configs.blockSize) * 8
            if (reframe && octantDepth > this.maxTextureSize &&
                (previousSkippingMethod === 'anisotropicDistance' || previousSkippingMethod === 'extendedAnisotropicDistance'))
                this.configs.skippingMethod = 'isotropicDistance'

            this.validateGrid(volume, factor, this.configs.blockSize, this.configs.skippingMethod)
            if (reframe && source?.isovalue !== undefined)
                this.configs.isosurfaceValue = source.isovalue
            else if (source && sources[this.quality]?.isovalue !== undefined && reframe)
                this.configs.isosurfaceValue = Configs.DefaultIsovalue
            await this.computes.rebuild(volume, factor, range, label => this.gui.setProgress(true, label), signal)
            if (this.contextLost || signal.aborted) return

            this.configs.downscaleFactor = factor
            this.quality = quality
            this.scanName = file?.name
            this.scanTitle = source?.title ?? 'Local volume'
            this.scanDescription = file?.name ?? source?.description ?? ''
            this.scanDetail = source?.label ?? 'Local volume'
            this.intensityRange = range
            if (initial) this.world.start()
            else this.world.change(reframe)
            if (reframe) this.camera.reset(this.world.viewer.size, this.world.viewer.unitsPerMeter, source?.view ?? null)

            this.renderer.update()
            this.renderer.benchmark.reset()
            this.ready = true
            this.gui.setIsovalueTiming(null)
            this.gui.ready()
        }
        catch (error)
        {
            this.configs.skippingMethod = previousSkippingMethod
            this.configs.isosurfaceValue = previousIsovalue
            if (!signal.aborted && !this.contextLost)
            {
                console.error(error)
                this.gui.fail(error, initial)
            }
        }
        finally
        {
            this.loading = false
        }
    }

    async applySettings()
    {
        const changes = this.pending
        this.pending = new Map()
        for (const [key, value] of changes)
            if (this.configs[key] === value) changes.delete(key)
        if (changes.delete('adaptiveResolution') && !this.configs.adaptiveResolution)
        {
            clearTimeout(this.settleTimer)
            this.renderer.setInteractionScale(1)
            this.invalidate()
        }
        if (!changes.size)
        {
            this.gui.sync()
            return
        }

        this.applying = true
        const signal = this.abort.signal

        try
        {
            const configs = this.configs
            const volume = this.computes.volume
            this.validateGrid(volume, configs.downscaleFactor, configs.blockSize, configs.skippingMethod)

            const isovalueChanged = changes.has('isosurfaceValue')
            let elapsed

            if (changes.has('blockSize') || changes.has('downscaleFactor') || changes.has('unpackedPreprocessing'))
            {
                this.stats.reset()
                this.gui.busy(true)
                elapsed = await this.computes.rebuild(volume, configs.downscaleFactor, this.intensityRange,
                    label => this.gui.setProgress(false, label), signal)
                this.gui.ready()
            }
            else
            {
                const rethreshold = isovalueChanged || changes.has('interpolationMethod')
                if (rethreshold || changes.has('skippingMethod'))
                {
                    const started = performance.now()
                    this.computes.updateAcceleration(rethreshold)
                    elapsed = performance.now() - started
                }
            }

            if (this.contextLost || signal.aborted) return
            this.world.change()
            this.gui.sync()
            if (isovalueChanged) this.gui.setIsovalueTiming(elapsed)
            this.invalidate()
        }
        catch (error)
        {
            if (!signal.aborted && !this.contextLost)
            {
                for (const [key, value] of changes) this.configs[key] = value
                console.error(error)
                this.gui.fail(error, false)
            }
        }
        finally
        {
            this.applying = false
        }
    }

    /** Rebuild the current scan for each variant selection and report elapsed milliseconds and peak texture bytes. */
    async runVariantRebuilds(plans)
    {
        if (!this.ready || this.loading || this.applying || this.pending.size || this.contextLost)
            throw new Error('Wait for the current viewer update to finish.')
        this.renderer.benchmark.stop('Benchmark canceled because a kernel rebuild started.')

        const { configs, computes, gui } = this
        const stages = variantStages(configs.skippingMethod)
        for (const plan of plans)
        {
            for (const [key, { choices }] of Object.entries(stages))
                if (!Object.hasOwn(choices, plan[key])) throw new Error('The selected variant is unavailable.')
        }

        const { signal } = this.abort
        const { downscaleFactor } = configs
        const volume = computes.volume
        const controls = this.camera.controls
        const controlsEnabled = controls.enabled
        const measurements = []
        let applied = configs.preprocessingVariants

        // Pause viewer drawing and camera input while the compute context is being timed.
        this.applying = true
        this.measuringVariants = true
        controls.enabled = false
        this.stats.reset()
        gui.busy(true)

        try
        {
            for (const [index, plan] of plans.entries())
            {
                configs.preprocessingVariants = { ...applied, ...plan }
                const prefix = plans.length === 2 ? (index === 0 ? 'Run A · ' : 'Run B · ') : ''
                const measurement = await measurePeakTextureMemory(() =>
                    computes.rebuild(volume, downscaleFactor, this.intensityRange,
                        label => gui.setProgress(false, prefix + label), signal))

                signal.throwIfAborted()
                if (this.contextLost) throw new Error('The browser lost the graphics context.')

                applied = configs.preprocessingVariants
                measurements.push(measurement)
                this.world.change()
                this.invalidate()
            }

            return measurements
        }
        finally
        {
            configs.preprocessingVariants = applied
            controls.enabled = controlsEnabled
            this.measuringVariants = false
            this.applying = false
            if (!signal.aborted && !this.contextLost) gui.ready()
        }
    }

    destroy()
    {
        this.abort.abort()
        clearTimeout(this.settleTimer)
        this.time.destroy()
        this.sizes.destroy()
        this.camera.destroy()
        this.world.destroy()
        this.computes.destroy()
        this.renderer.destroy()
        this.gui.destroy()
        this.stats.destroy()
        Experience.instance = null
        if (window.experience === this) delete window.experience
    }
}
