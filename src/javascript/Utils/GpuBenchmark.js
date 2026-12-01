import { WebGLRenderTarget } from 'three'
import EventEmitter from './EventEmitter'

const warmupFrames = 20
export const gpuBenchmarkSampleCount = 200
const historyLimit = 5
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
        this.history = []
        this.completedRuns = 0
        this.run = null
        this.message = this.extension ? '' : 'GPU timing is unavailable in this browser.'
    }

    start(camera, width, height)
    {
        if (this.run || !this.extension) return

        if (Math.max(width, height) > this.renderer.capabilities.maxTextureSize)
            throw new Error('The benchmark resolution exceeds this GPU’s texture limit.')

        this.run = {
            camera: camera.clone(),
            target: new WebGLRenderTarget(width, height),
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
        const sampleCount = gpuBenchmarkSampleCount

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

            const hadPendingQueries = run.pending.length > 0
            while (run.pending.length && gl.getQueryParameter(run.pending[0], gl.QUERY_RESULT_AVAILABLE))
            {
                const query = run.pending.shift()
                run.samples.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
                gl.deleteQuery(query)
                run.lastProgress = performance.now()
            }

            if (hadPendingQueries && gl.getParameter(extension.GPU_DISJOINT_EXT))
                throw new Error('The GPU timer was interrupted. Run the benchmark again.')

            if (run.samples.length === sampleCount)
            {
                const sorted = run.samples.sort((a, b) => a - b)
                const middle = sampleCount / 2
                const result = {
                    number: ++this.completedRuns,
                    width: run.target.width,
                    height: run.target.height,
                    median: (sorted[middle - 1] + sorted[middle]) / 2,
                }
                this.history.push(result)
                if (this.history.length > historyLimit) this.history.shift()
                this.stop('Benchmark complete.')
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
                renderer.render(this.scene, run.camera)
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

        this.history = []
        this.completedRuns = 0
        this.message = ''
        this.trigger('change')
    }
}
