import { drawRayProfile } from './RayIntensityProfile'

const pathLegend = [
    ['Empty Space', 'skipColor', 'square', 'A region the shader skipped. A distance-map jump can cover several blocks.'],
    ['Empty blocks', 'skipStartColor', 'square', 'The blocks where distance-map skips begin, shown with Show block.'],
    ['Occupied blocks', 'candidateColor', 'square', 'Blocks where the shader proceeded to check for a hit.'],
    ['Tested cells', 'testedColor', 'square', 'Cells visited during cell traversal. With Show rejections on, this color identifies the cells that reached the intersection check.'],
    ['Rejected cells', 'rejectedColor', 'square', 'Cells ruled out by the Bernstein test and highlighted by Show rejections.'],
    ['Ray samples', 'traceColor', 'dot', 'Positions where the GPU evaluated intensity during ray sampling.'],
]

/** Updates the results dock from a decoded ray and its cached intensity profile. */
export default class RayInspectionResults
{
    constructor(elements)
    {
        this.elements = elements
        this.panel = elements['ray-results']
    }

    setExpanded(expanded)
    {
        const toggle = this.elements['toggle-ray-results']
        const label = expanded ? 'Collapse ray results' : 'Expand ray results'
        this.panel.classList.toggle('is-collapsed', !expanded)
        this.elements['ray-results-body'].hidden = !expanded
        toggle.setAttribute('aria-expanded', String(expanded))
        toggle.setAttribute('aria-label', label)
        toggle.title = label
        toggle.textContent = expanded ? '▸' : '◂'
    }

    showRay(ray)
    {
        this.elements['ray-hit-cell-note'].hidden = !ray.hitOutsideCandidateBlocks
        this.showSummary(ray)

        if (ray.hitState < 0)
        {
            const outcome = ray.volumeExit > ray.volumeEntry ? 'Ray misses the clipped bounds.' : 'Ray misses the volume.'
            return outcome + ' Select another ray.'
        }
        return ray.hitState === 0 ? 'Exited bounds without a hit.' : ''
    }

    showSummary(ray)
    {
        const { blockVisits, emptyBlockVisits, cellVisits, bernsteinRejections,
            volumeFetches, occupancyFetches, distanceFetches } = ray.stats
        const dda = !ray.uniformStepping
        const skipFetches = occupancyFetches + distanceFetches
        const values = {
            'ray-visited-blocks': ray.skippingEnabled ? blockVisits : null,
            'ray-empty-blocks': ray.skippingEnabled ? emptyBlockVisits : null,
            'ray-occupied-blocks': ray.skippingEnabled ? blockVisits - emptyBlockVisits : null,
            'ray-visited-cells': ray.usesCells ? cellVisits : null,
            'ray-cells': dda ? cellVisits - bernsteinRejections : null,
            'ray-rejected-cells': dda && ray.bernsteinEnabled ? bernsteinRejections : null,
            'ray-traces': ray.uniformStepping ? ray.traceSamples.length : null,
            'ray-fetches': volumeFetches + skipFetches,
            'ray-volume-fetches': volumeFetches,
            'ray-skip-fetches': ray.skippingEnabled ? skipFetches : null,
        }
        for (const [id, value] of Object.entries(values)) this.elements[id].textContent = value?.toLocaleString() ?? '-'
    }

    showProfile(ray, profile, spans, tuning)
    {
        const canvas = this.elements['ray-profile']
        const axis = drawRayProfile(canvas, profile, ray, spans, tuning)
        this.showPathLegend(tuning)
        this.elements['ray-profile-ticks'].replaceChildren(...axis.map(({ label, position }) =>
        {
            const tick = document.createElement('span')
            tick.textContent = label
            tick.style.insetInlineStart = `${position}%`
            return tick
        }))

        const kinds = new Set(spans.map(({ kind }) => kind))
        const shading = [
            kinds.has('skipped') ? ' Shading marks skipped empty space.' : '',
            kinds.has('candidate') ? ' Shading marks candidate intervals.' : '',
            kinds.has('tested') ? ' Shading marks tested cell intervals.' : '',
        ].join('')
        const hit = ray.hitState === 1
            ? ` A marker shows the first hit at ${ray.hitDistance.toFixed(2)} mm with value ${profile.hitValue.toFixed(6)}.`
            : ' No surface hit.'
        canvas.setAttribute('aria-label',
            `Normalized intensity from volume entry to exit. Isovalue ${ray.isovalue.toFixed(3)}.${shading}${hit}`)
    }

    showPathLegend(tuning)
    {
        const legend = this.elements['ray-path-legend']
        legend.replaceChildren(...pathLegend.map(([label, key, shape, explanation]) =>
        {
            const entry = document.createElement('li')
            entry.textContent = label
            entry.title = explanation
            entry.setAttribute('aria-description', explanation)
            entry.className = shape
            entry.style.setProperty('--ray-legend-color', tuning[key])
            return entry
        }))
    }

    showProfileError(message)
    {
        this.elements['ray-profile-unavailable'].textContent = message
    }

    syncVisibility({ visible, profile, profileError })
    {
        this.panel.hidden = !visible
        this.elements['profile-panel'].hidden = !profile
        this.elements['ray-profile-unavailable'].hidden = !profileError
    }
}
