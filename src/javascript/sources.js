import preview from '../../static/data/head/CTA-Head-and-Neck-preview.nii.gz?url'
import detail from '../../static/data/head/CTA-Head-and-Neck.nii.gz?url'
import kingsnakePreview from '../../static/data/deakin-2020/kingsnake-256.nrrd?url'
import kingsnakeDetail from '../../static/data/deakin-2020/kingsnake-512.nrrd?url'
import beetlePreview from '../../static/data/deakin-2020/stag-beetle-256.nrrd?url'
import beetleDetail from '../../static/data/deakin-2020/stag-beetle-512.nrrd?url'

// The bundled scan uses stored values from 0 to 4095. Both grids share this range.
export const intensityRange = [0, 4095]

export const datasetQualities = {
    cta: { preview: 'preview', detail: 'detail' },
    kingsnake: { preview: 'kingsnakePreview', detail: 'kingsnakeDetail' },
    beetle: { preview: 'beetlePreview', detail: 'beetleDetail' },
}

const cta = {
    title: 'Head & Neck CT',
    loadingDescription: 'Head & neck CT angiography',
    factor: 1,
    range: intensityRange,
}

const kingsnake = {
    title: 'King Snake CT',
    range: [0, 255],
    isovalue: 0.35,
}

const beetle = {
    title: 'Stag Beetle CT',
    range: [0, 3524],
    isovalue: 0.35,
}

export default {
    preview: { ...cta, path: preview, label: 'Preview scan', loadingLabel: 'Downloading the CTA preview' },
    detail: { ...cta, path: detail, label: 'Detailed scan', loadingLabel: 'Downloading the high-detail scan' },
    kingsnakePreview: { ...kingsnake, path: kingsnakePreview, label: 'Preview scan' },
    kingsnakeDetail: { ...kingsnake, path: kingsnakeDetail, label: 'Detailed scan' },
    beetlePreview: { ...beetle, path: beetlePreview, label: 'Preview scan' },
    beetleDetail: { ...beetle, path: beetleDetail, label: 'Detailed scan' },
}
