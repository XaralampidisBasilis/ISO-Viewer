import { drawRayProfile } from './RayIntensityProfile'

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
        this.panel.classList.toggle('occupancy-skipping', ray.occupancySkipping)
        this.elements['ray-hit-cell-note'].hidden = !ray.hitOutsideCandidateBlocks
        const description = [
            'Full traversal',
            ray.uniformStepping ? 'Uniform stepping' : 'DDA',
            ...(ray.uniformStepping ? [ray.cellAlignedTraces ? 'Equal steps per cell' : 'Fixed spacing'] : []),
            ray.interpolation,
            `Isovalue ${ray.isovalue.toFixed(3)}`,
            ray.skippingEnabled ? `${ray.skipMethod}, ${ray.blockSize} cells per side` : 'Skipping off',
            ray.clippingEnabled ? 'Clipping on' : 'Clipping off',
        ]
        this.elements['ray-capture-settings'].textContent = description.join(' · ')
        this.showSummary(ray)

        const missedBounds = ray.hitState < 0
        let outcome
        if (missedBounds)
            outcome = ray.volumeExit > ray.volumeEntry ? 'Ray misses the clipped bounds.' : 'Ray misses the volume.'
        else
            outcome = ray.hitState === 1
                ? `First hit at ${ray.hitDistance.toFixed(2)} mm` : 'Exited bounds without a hit'
        this.elements['ray-outcome'].textContent = outcome
        return missedBounds ? outcome + ' Select another ray.' : ''
    }

    showSummary(ray)
    {
        const { volumeFetches, occupancyFetches, distanceFetches } = ray.stats
        const values = {
            'ray-skipped-regions': ray.skippedCount,
            'ray-occupied-blocks': ray.uniqueBlocks.length,
            'ray-cells': ray.uniqueCells.length,
            'ray-traces': ray.traceSamples.length,
            'ray-fetches': volumeFetches + occupancyFetches + distanceFetches,
        }
        for (const [id, value] of Object.entries(values)) this.elements[id].textContent = value.toLocaleString()
    }

    showProfile(ray, profile, spans)
    {
        const canvas = this.elements['ray-profile']
        drawRayProfile(canvas, profile, ray, spans)

        const kinds = new Set(spans.map(({ kind }) => kind))
        const shading = [
            kinds.has('skipped') ? ` ${ray.occupancySkipping ? 'Periwinkle shading marks empty blocks' : 'Silver shading marks skipped empty space'}.` : '',
            kinds.has('candidate') ? ' Orange shading marks candidate intervals.' : '',
            kinds.has('tested') ? ' Teal shading marks tested cell intervals.' : '',
        ].join('')
        const hit = ray.hitState === 1
            ? ` A coral point with a white ring marks the first hit at ${ray.hitDistance.toFixed(2)} mm with value ${profile.hitValue.toFixed(6)}.`
            : ' No surface hit.'
        canvas.setAttribute('aria-label',
            `Normalized intensity from volume entry to exit. Isovalue ${ray.isovalue.toFixed(3)}.${shading}${hit}`)
    }

    showProfileError(message)
    {
        this.elements['ray-profile-unavailable'].textContent = message
    }

    syncVisibility({ visible, summary, profile, profileError })
    {
        this.panel.hidden = !visible
        this.elements['ray-summary-panel'].hidden = !summary
        this.elements['profile-panel'].hidden = !profile
        this.elements['ray-profile-unavailable'].hidden = !profileError
    }
}
