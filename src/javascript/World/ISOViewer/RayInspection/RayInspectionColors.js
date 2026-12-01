export const rayColor               = '#ffffff'
export const skipColor              = '#9a9da1'
export const skipStartColor         = '#a3baff'
export const candidateColor         = '#ffaa5e'
export const testedColor            = '#37d3b4'
export const rejectedColor          = '#e04a6a'
export const crossingColor          = '#f5f4f2'
export const hitColor               = '#ff5951'
export const hitRingColor           = '#ffffff'
export const pathColor              = '#e6e6e6'
export const isovalueColor          = '#d8ab69'

export const defaultRayColors = Object.freeze({
    skipColor, skipStartColor, candidateColor, testedColor, rejectedColor, crossingColor,
    traceColor: testedColor,
    endpointColor: rayColor,
    hitColor, pathColor, isovalueColor,
})

// Classified path segments and profile shading share their wireframe colors.
export const spanColorKeys = {
    skipped: 'skipColor',
    candidate: 'candidateColor',
    tested: 'testedColor',
    unclassified: 'pathColor',
}
