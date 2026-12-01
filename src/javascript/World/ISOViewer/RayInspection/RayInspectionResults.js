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
        this.setColors(defaultRayColors)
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
        for (const [id, value] of Object.entries(values)) this.elements[id].textContent = value?.toLocaleString() ?? ''
    }

    setColors(colors)
    {
        for (const swatch of this.swatches)
        {
            swatch.style.setProperty('--ray-swatch', colors[swatch.dataset.raySwatch])
        }
    }

    showProfile(ray, profile, spans, colors)
    {
        const canvas = this.elements['ray-profile']
        drawRayProfile(canvas, profile, ray, spans, colors)
        this.elements['ray-profile-end'].textContent = profile.length.toFixed(2)

        const kinds = new Set(spans.map(({ kind }) => kind))
        const shading = [
            kinds.has('skipped') ? ' Shading marks skipped empty space.' : '',
            kinds.has('candidate') ? ' Shading marks candidate intervals.' : '',
            kinds.has('tested') ? ' Shading marks tested cell intervals.' : '',
        ].join('')
        const hit = ray.hitState === 1
            ? ` A point with a charcoal outline marks the first hit at ${ray.hitDistance.toFixed(2)} mm with value ${profile.hitValue.toFixed(6)}.`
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
