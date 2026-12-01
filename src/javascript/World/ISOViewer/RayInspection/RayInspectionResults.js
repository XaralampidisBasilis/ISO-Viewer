import { drawRayProfile } from './RayIntensityProfile'
import { defaultRayColors } from './RayInspectionColors'

/** Updates the results dock from a decoded ray and its cached intensity profile. */
export default class RayInspectionResults
{
    constructor(elements)
    {
        this.elements = elements
        this.panel = elements['ray-results']
        this.swatches = this.panel.querySelectorAll('[data-ray-swatch]')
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
        const description = [
            'Full traversal',
            ray.uniformStepping
                ? (ray.cellAlignedTraces ? 'Cell samples' : 'Ray samples')
                : 'Cell roots',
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
            'ray-cells': ray.uniqueTestedCells.length,
            'ray-rejected-cells': ray.uniqueRejectedCells.length,
            'ray-traces': ray.traceSamples.length,
            'ray-fetches': volumeFetches + occupancyFetches + distanceFetches,
        }
        for (const [id, value] of Object.entries(values)) this.elements[id].textContent = value.toLocaleString()
    }

    setColors(colors)
    {
        for (const swatch of this.swatches)
        {
            const key = swatch.dataset.raySwatch
            // The default swatches use tones tuned for the light results panel.
            swatch.style.setProperty('--ray-swatch', colors[key] === defaultRayColors[key] ? '' : colors[key])
        }
    }

    showProfile(ray, profile, spans, colors)
    {
        const canvas = this.elements['ray-profile']
        drawRayProfile(canvas, profile, ray, spans, colors)

        const kinds = new Set(spans.map(({ kind }) => kind))
        const shading = [
            kinds.has('skipped') ? ' Shading marks skipped empty space.' : '',
            kinds.has('candidate') ? ' Shading marks candidate intervals.' : '',
            kinds.has('tested') ? ' Shading marks tested cell intervals.' : '',
        ].join('')
        const hit = ray.hitState === 1
            ? ` A point with a white ring marks the first hit at ${ray.hitDistance.toFixed(2)} mm with value ${profile.hitValue.toFixed(6)}.`
            : ' No surface hit.'
        canvas.setAttribute('aria-label',
            `Normalized intensity from volume entry to exit. Isovalue ${ray.isovalue.toFixed(3)}.${shading}${hit}`)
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
