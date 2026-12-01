import { WebGLRenderTarget } from 'three'
import EventEmitter from './EventEmitter'

const warmupFrames = 20
const sampleCount = 200
const maxPendingQueries = 8
const queryTimeout = 10000

export default class GpuBenchmark extends EventEmitter
{
    constructor(renderer, scene)
    {
        super()
        this.renderer = renderer
        this.scene = scene
        this.gl = renderer.getContext()
        this.extension = this.gl.getExtension('EXT_disjoint_timer_query_webgl2')
        this.baseline = null
        this.latest = null
        this.run = null
        this.message = this.extension ? '' : 'GPU timing is unavailable in this browser.'
    }

    start(camera, width, height)
    {
        if (this.run || !this.extension) return

        const reference = this.baseline?.reference ?? { camera: camera.clone(), width, height }
        if (Math.max(reference.width, reference.height) > this.renderer.capabilities.maxTextureSize)
            throw new Error('The benchmark resolution exceeds this GPU’s texture limit.')

        this.run = {
            reference,
            target: new WebGLRenderTarget(reference.width, reference.height),
            warmup: warmupFrames,
            pending: [],
            samples: [],
            lastProgress: performance.now(),
        }
        this.message = 'Warming up the renderer…'
        this.trigger('change')
    }

    update()
    {
        const run = this.run
        const { gl, extension } = this

        try
        {
            if (run.warmup > 0)
            {
                this.draw()
                run.warmup--
                if (run.warmup === 0)
                {
                    gl.getParameter(extension.GPU_DISJOINT_EXT)
                    run.lastProgress = performance.now()
                    this.message = `Measuring ${sampleCount} frames…`
                    this.trigger('change')
                }
                return
            }

            if (run.pending.length && gl.getParameter(extension.GPU_DISJOINT_EXT))
                throw new Error('The GPU timer was interrupted. Run the benchmark again.')

            while (run.pending.length && gl.getQueryParameter(run.pending[0], gl.QUERY_RESULT_AVAILABLE))
            {
                const query = run.pending.shift()
                run.samples.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
                gl.deleteQuery(query)
                run.lastProgress = performance.now()
            }

            if (run.samples.length === sampleCount)
            {
                const sorted = run.samples.sort((a, b) => a - b)
                const middle = sampleCount / 2
                const result = {
                    reference: run.reference,
                    median: (sorted[middle - 1] + sorted[middle]) / 2,
                    p95: sorted[Math.ceil(sampleCount * 0.95) - 1],
                }
                if (this.baseline) this.latest = result
                else this.baseline = result
                this.stop()
                return
            }

            if (performance.now() - run.lastProgress > queryTimeout)
                throw new Error('The GPU did not return timing results.')

            if (run.pending.length < maxPendingQueries && run.samples.length + run.pending.length < sampleCount)
            {
                const query = gl.createQuery()
                if (!query) throw new Error('Could not start a GPU timer query.')
                run.pending.push(query)
                this.draw(query)
            }
        }
        catch (error)
        {
            this.stop(error.message)
        }
    }

    draw(query)
    {
        const { renderer, gl, extension, run } = this
        const previousTarget = renderer.getRenderTarget()
        try
        {
            renderer.setRenderTarget(run.target)
            if (query) gl.beginQuery(extension.TIME_ELAPSED_EXT, query)
            try
            {
                renderer.render(this.scene, run.reference.camera)
            }
            finally
            {
                if (query) gl.endQuery(extension.TIME_ELAPSED_EXT)
            }
        }
        finally
        {
            renderer.setRenderTarget(previousTarget)
        }
    }

    stop(message = '')
    {
        if (!this.run) return

        for (const query of this.run.pending) this.gl.deleteQuery(query)
        this.run.target.dispose()
        this.run = null
        this.message = message
        this.trigger('change')
    }

    reset()
    {
        if (!this.extension) return

        this.baseline = null
        this.latest = null
        this.message = ''
        this.trigger('change')
    }
}
