import { numberList, patientBasis, readScalarVolume, readVolumeHeader } from './ScalarVolume.js'

const scalarTypes = new Map([
    ['MET_CHAR', Int8Array], ['MET_UCHAR', Uint8Array],
    ['MET_SHORT', Int16Array], ['MET_USHORT', Uint16Array],
    ['MET_INT', Int32Array], ['MET_UINT', Uint32Array],
    ['MET_FLOAT', Float32Array], ['MET_DOUBLE', Float64Array],
])

export function parseMetaImage(buffer)
{
    const format = 'MetaImage'
    const bytes = new Uint8Array(buffer)
    const { lines, offset, end } = readVolumeHeader(bytes, line => /^ElementDataFile\s*=/i.test(line), format)
    if (!/^ElementDataFile\s*=\s*LOCAL$/i.test(end))
        throw new Error('Choose a MetaImage with its voxel data embedded in the same file (.mha).')

    const fields = new Map()
    for (const line of lines)
    {
        if (!line || line.startsWith('#')) continue
        const equals = line.indexOf('=')
        if (equals < 1) throw new Error('The MetaImage header contains an invalid field.')
        fields.set(line.slice(0, equals).trim().toLowerCase(), line.slice(equals + 1).trim())
    }

    const flag = (field, fallback) =>
    {
        if (!fields.has(field)) return fallback
        const value = fields.get(field).toLowerCase()
        if (value === 'true' || value === 'false') return value === 'true'
        throw new Error(`The MetaImage flag ${field} must be True or False.`)
    }

    const objectType = fields.get('objecttype')?.toLowerCase() ?? 'image'
    if (objectType !== 'image' || fields.get('ndims') !== '3' ||
        Number(fields.get('elementnumberofchannels') ?? 1) !== 1)
        throw new Error('The viewer needs one 3D scalar MetaImage volume.')
    if (!flag('binarydata', true) || Number(fields.get('headersize') ?? 0) !== 0)
        throw new Error('Choose a binary MetaImage without a separate payload header.')

    const ArrayType = scalarTypes.get(fields.get('elementtype'))
    if (!ArrayType) throw new Error('This MetaImage voxel type is unsupported.')
    const dimensions = numberList(fields.get('dimsize'))
    const spacing = numberList(fields.get('elementspacing') ?? fields.get('elementsize') ?? '1 1 1')
        .map(value => value * 1e-3)

    // ITK writes the image's direction matrix column by column in LPS space.
    const transform = fields.get('transformmatrix') ?? fields.get('orientation') ?? fields.get('rotation')
    const entries = numberList(transform)
    const patientOrientation = entries.length === 9
        ? patientBasis([entries.slice(0, 3), entries.slice(3, 6), entries.slice(6, 9)], [-1, -1, 1])
        : null
    const compressed = flag('compresseddata', false)
    const payload = bytes.subarray(offset)
    if (compressed && fields.has('compresseddatasize') && Number(fields.get('compresseddatasize')) !== payload.length)
        throw new Error('The compressed MetaImage payload does not match the header.')

    return readScalarVolume({
        bytes: payload, dimensions, spacing, ArrayType, format, patientOrientation,
        littleEndian: !flag('binarydatabyteordermsb', flag('elementbyteordermsb', false)),
        compression: compressed ? 'deflate' : null,
    })
}
