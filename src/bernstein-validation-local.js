import { Vector3 } from 'three'
import { decodeRayCapture } from './javascript/World/ISOViewer/RayInspectionCapture.js'

const out = document.querySelector('#bernstein-validation')
const log = line => { out.textContent += '\n' + line }
const assert = (okay, message) => { if (!okay) throw new Error(message) }
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run()
{
    const app = window.experience
    while (!app.ready || app.loading) await pause(40)
    const overlay = app.world.viewer.rayOverlay
    const configs = app.configs
    const directions = [[0,0,1],[0.12,0.07,1],[0.22,0.12,1],[-0.12,0.14,1],[-0.23,-0.10,1]]
    const set = async options =>
    {
        for (const [key, value] of Object.entries(options)) configs.set(key, value)
        await app.applySettings()
    }
    function checkCapture()
    {
        return directions.map(direction =>
        {
            overlay.selection = { origin: new Vector3(0,0,-1.7), direction: new Vector3(...direction), cameraDirection: new Vector3(0,0,1) }
            const result = overlay.capture()
            return decodeRayCapture(result, {}, app.computes.volumeMap.spacing)
        })
    }

    await set({ boundingBoxEnabled: false, marchingMethod: 'digitalDifferentialAnalyzer' })
    for (const interpolationMethod of ['trilinear','tricubicCsébfalvi'])
    {
        await set({ interpolationMethod, bernsteinEnabled: false, skippingEnabled: false })
        const reference = checkCapture()
        assert(reference.every(ray => ray.testedCells.every(cell => !cell.bernsteinRejected)), 'Bernstein disabled emitted a rejection')
        for (const skippingEnabled of [false,true])
        {
            await set({ bernsteinEnabled: true, skippingEnabled })
            const captured = checkCapture()
            let rejected = 0, rootTested = 0
            for (const [i, ray] of captured.entries())
            {
                rejected += ray.testedCells.filter(cell => cell.bernsteinRejected).length
                rootTested += ray.testedCells.filter(cell => !cell.bernsteinRejected).length
                assert(ray.hitState === reference[i].hitState, 'Hit state mismatch')
                if (ray.hitState === 1) assert(Math.abs(ray.end - reference[i].end) < 0.005, 'Hit distance mismatch')
            }
            assert(rejected > 0 && rootTested > 0, 'Missing either outcome')
            log(interpolationMethod + ', skipping ' + skippingEnabled + ' · ' + rejected + ' rejected / ' + rootTested + ' root tested')
        }
    }

    await set({ rayInspectionVisible: true })
    const capture = overlay.capture()
    overlay.draw(capture)
    const input = document.querySelector('[data-ray-layer="bernsteinOutcomes"]')
    const ray = overlay.captureResult
    const layers = overlay.layers
    const line = layers.path.children[0]
    assert(!input.checked && !input.disabled && layers.testedCells.visible, 'Default toggle state')
    input.click()
    assert(!layers.testedCells.visible && layers.rootTestedCells.visible && layers.bernsteinRejectedCells.visible, 'Outcome visibility')
    assert(layers.path.children[0] === line && overlay.captureResult === ray, 'Toggling changed geometry or capture')
    document.querySelector('[data-ray-layer="testedCellFill"]').click()
    assert(layers.bernsteinRejectedCells.visible && !layers.bernsteinRejectedFill.visible, 'Fill toggle did not apply')
    await set({ marchingMethod: 'uniformStepping', traceSpacing: 'perCell' })
    assert(input.disabled && !input.closest('label').hidden, 'Trace mode should disable outcome control')
    const traces = checkCapture()
    assert(traces.some(ray => ray.traceSamples.length > 0 && ray.testedCells.length > 0), 'Cell-aligned traces did not capture')
    assert(traces.every(ray => ray.testedCells.every(cell => !cell.bernsteinRejected)), 'Trace mode reported a rejection')
    log('PASS')
}
run().catch(error => log('FAIL ' + error.stack))
