import { drawRayProfile, rayProfilePlot } from './RayIntensityProfile'

const pathLegend = [
    ['Empty Space', 'skipColor', 'square', 'A region the shader skipped. A distance-map jump can cover several blocks.'],
    ['Empty blocks', 'skipStartColor', 'square', 'The blocks where distance-map skips begin, shown with Highlight start blocks.'],
    ['Occupied blocks', 'candidateColor', 'square', 'Blocks where the shader proceeded to check for a hit.'],
    ['Tested cells', 'testedColor', 'square', 'Cells visited during cell traversal. With Highlight rejected cells on, this color identifies the cells that reached the intersection check.'],
    ['Rejected cells', 'rejectedColor', 'square', 'Cells ruled out by the Bernstein test and highlighted by Highlight rejected cells.'],
    ['Visited traces', 'traceColor', 'dot', 'Positions where the GPU evaluated intensity during ray sampling.'],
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

    showRay(ray, tuning)
    {
        this.elements['ray-hit-cell-note'].hidden = !ray.hitOutsideCandidateBlocks
        this.showSummary(ray)
        this.showPathLegend(tuning)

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
            `Normalized intensity from volume entry to exit. Isovalue ${ray.isovalue.toFixed(3)}. Dashed portions lie outside the marched interval.${shading}${hit}`)
    }

    showPathLegend(tuning)
    {
        const [blocks, fineTraversal] = this.elements['ray-path-legend'].children
        const entries = pathLegend.map(([label, key, shape, explanation]) =>
        {
            const entry = document.createElement('li')
            entry.textContent = label
            entry.title = explanation
            entry.setAttribute('aria-description', explanation)
            entry.className = shape
            entry.style.setProperty('--ray-legend-color', tuning[key])
            return entry
        })
        blocks.replaceChildren(...entries.slice(0, 3))
        fineTraversal.replaceChildren(...entries.slice(3))
    }

    showTraversalStep(ray, index)
    {
        const panel = this.elements['ray-steps']
        const count = ray?.hitState >= 0 ? ray.steps.length : 0
        panel.hidden = count === 0
        const step = panel.open && count ? ray.steps[index] : null
        this.showProfileStep(ray, step)
        if (!step) return null

        const number = index + 1
        const input = this.elements['ray-step-scrubber']
        input.max = String(count)
        input.value = String(number)
        input.disabled = count === 1
        input.setAttribute('aria-valuetext', `Step ${number} of ${count}`)
        this.elements['ray-step-previous'].disabled = number === 1
        this.elements['ray-step-next'].disabled = number === count
        this.elements['ray-step-count'].textContent = `${number} / ${count}`

        return step
    }

    showProfileStep(ray, step)
    {
        const highlight = this.elements['ray-profile-step']
        highlight.hidden = !step
        if (!step) return

        const canvas = this.elements['ray-profile']
        const { width, height } = canvas
        const { left, right, top, bottom } = rayProfilePlot(canvas)
        const length = ray.volumeExit - ray.volumeEntry
        const x = distance =>
        {
            const fraction = length > 0 ? (distance - ray.volumeEntry) / length : 0
            return left + Math.max(0, Math.min(1, fraction)) * (right - left)
        }
        const entry = step.distance ?? step.entry
        const start = x(entry), end = x(step.exit ?? entry)
        highlight.classList.toggle('is-point', start === end)
        Object.assign(highlight.style, {
            left: `${100 * start / width}%`,
            width: `${100 * (end - start) / width}%`,
            top: `${100 * top / height}%`,
            height: `${100 * (bottom - top) / height}%`,
        })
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
