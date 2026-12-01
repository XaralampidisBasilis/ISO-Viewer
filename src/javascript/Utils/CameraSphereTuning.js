import setupTuningFields from './TuningFields'
import { cameraSphereDefaults } from './CameraSphereArray'
import { cubePalette } from './CubePalette'

const groups = [
    ['Globe', [
        ['scale', 'Globe size', 70, 150, 5, '%'],
        ['sphereColor', 'Sphere fill color'],
        ['sphereOpacity', 'Sphere fill opacity', 0, 100, 1, '%'],
        ['ringWidth', 'Ring width', 0.4, 2.5, 0.05],
        ['frontRingOpacity', 'Front ring opacity', 0, 100, 1, '%'],
        ['rearRingOpacity', 'Rear ring opacity', 0, 100, 1, '%'],
    ]],
    ['Points', [
        ['pointRadius', 'Point radius', 2, 7, 0.1],
        ['depthSize', 'Size variation with depth', 0, 1.5, 0.1],
        ['rearPointOpacity', 'Farthest point opacity', 0, 100, 1, '%'],
        ['hitArea', 'Click area', 8, 22, 0.5, '%'],
    ]],
    ['Highlight', [
        ['highlightSize', 'Highlight size', 55, 120, 1, '%'],
        ['highlightGlow', 'Glow radius', 0, 16, 1, ' px'],
    ]],
    ['Axis colors', [
        ['xColor', 'X axis'],
        ['yColor', 'Y axis'],
        ['zColor', 'Z axis'],
    ]],
    ['Framing', [
        ['viewportFit', 'Preset viewport fit', 65, 100, 1, '%'],
    ]],
]

export default function setupCameraSphereTuning(panel, sphere, invalidate, signal)
{
    const container = panel.querySelector('.tuning-fields')
    const sync = setupTuningFields(container, groups,
        key => sphere.tuning[key] ?? cubePalette(document.documentElement.dataset.theme).sphereColor,
        changes =>
        {
            sphere.setTuning(changes)
            invalidate()
        }, signal)

    panel.querySelector('#reset-camera-sphere-tuning').addEventListener('click', () =>
    {
        sphere.setTuning(cameraSphereDefaults)
        sync()
        invalidate()
    }, { signal })
    return sync
}
