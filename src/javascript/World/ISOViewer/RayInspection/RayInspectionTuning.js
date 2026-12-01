import setupTuningFields from '../../../Utils/TuningFields'
import { defaultRayColors, hitRingColor } from './RayInspectionColors'

const regions = [
    ['Empty Space', 'skip', 2, 80, 6],
    ['Empty blocks', 'skipStart', 1.5, 90, 5],
    ['Occupied blocks', 'candidate', 1.75, 80, 5],
    ['Tested cells', 'tested', 1.5, 100, 7],
    ['Rejected cells', 'rejected', 1.5, 85, 3],
]

export const rayInspectionDefaults = Object.freeze({
    ...defaultRayColors,
    hitRingColor,
    ...Object.fromEntries(regions.flatMap(([, key, width, opacity, fill]) =>
        [[key + 'Width', width], [key + 'Opacity', opacity], [key + 'Fill', fill]])),
    pathWidth: 2,
    pathOpacity: 100,
    extensionWidth: 2,
    extensionOpacity: 22,
    dashSize: 6,
    gapSize: 4,
    crossingSize: 9,
    traceSize: 9,
    endpointSize: 11,
    hitSize: 13,
    isovalueWidth: 4,
    profileHitRadius: 7.5,
})

const width = (key, label) => [key, label, 0.5, 8, 0.25, ' px']
const opacity = (key, label) => [key, label, 0, 100, 1, '%']
const size = (key, label) => [key, label, 2, 24, 0.5, ' px']
const groups = [
    ...regions.map(([title, key]) => [title, [
        [key + 'Color', 'Color'],
        width(key + 'Width', 'Outline width'),
        opacity(key + 'Opacity', 'Outline opacity'),
        opacity(key + 'Fill', 'Fill opacity'),
    ]]),
    ['Ray path', [
        ['pathColor', 'Neutral path color'],
        width('pathWidth', 'Traversed width'),
        opacity('pathOpacity', 'Traversed opacity'),
        width('extensionWidth', 'Untraversed width'),
        opacity('extensionOpacity', 'Untraversed opacity'),
        size('dashSize', 'Dash length'),
        size('gapSize', 'Dash gap'),
    ]],
    ['Points', [
        ['crossingColor', 'Crossings color'],
        size('crossingSize', 'Crossings size'),
        ['traceColor', 'Ray samples color'],
        size('traceSize', 'Ray samples size'),
        ['endpointColor', 'Entry/Exit color'],
        size('endpointSize', 'Entry/Exit size'),
        ['hitColor', 'Hit and isovalue color'],
        ['hitRingColor', 'Hit outline color'],
        size('hitSize', 'Hit size'),
    ]],
    ['Profile', [
        width('isovalueWidth', 'Isovalue line width'),
        size('profileHitRadius', 'Hit radius'),
    ]],
]

export default function setupRayInspectionTuning(panel, tuning, update, signal)
{
    const sync = setupTuningFields(panel.querySelector('.tuning-fields'), groups,
        key => tuning[key], update, signal)
    panel.querySelector('#reset-ray-inspection-tuning').addEventListener('click', () =>
    {
        update(rayInspectionDefaults)
        sync()
    }, { signal })
}
