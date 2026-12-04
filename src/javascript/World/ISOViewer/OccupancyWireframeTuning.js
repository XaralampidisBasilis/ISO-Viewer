import setupTuningFields from '../../Utils/TuningFields'
import { rayInspectionDefaults } from './RayInspection/RayInspectionTuning'

export const occupancyWireframeDefaults = Object.freeze({
    color: rayInspectionDefaults.candidateColor,
    width: 2,
    opacity: 85,
    fillOpacity: 3,
})

const groups = [
    ['Occupied blocks', [
        ['color', 'Color'],
        ['width', 'Outline width', 0.5, 8, 0.25, ' px'],
        ['opacity', 'Outline opacity', 0, 100, 1, '%'],
        ['fillOpacity', 'Fill opacity', 0, 100, 1, '%'],
    ]],
]

export default function setupOccupancyWireframeTuning(panel, tuning, update, signal)
{
    const sync = setupTuningFields(panel.querySelector('.tuning-fields'), groups,
        key => tuning[key], update, signal)
    panel.querySelector('#reset-occupancy-wireframe-tuning').addEventListener('click', () =>
    {
        update(occupancyWireframeDefaults)
        sync()
    }, { signal })
}
