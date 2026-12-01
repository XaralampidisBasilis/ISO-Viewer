import { numberList, patientBasis, readScalarVolume, readVolumeHeader } from './ScalarVolume.js'

const scalarTypes = new Map([
    ['signed char|int8|int8_t', Int8Array],
    ['uchar|unsigned char|uint8|uint8_t', Uint8Array],
    ['short|short int|signed short|signed short int|int16|int16_t', Int16Array],
    ['ushort|unsigned short|unsigned short int|uint16|uint16_t', Uint16Array],
    ['int|signed int|int32|int32_t', Int32Array],
    ['uint|unsigned int|uint32|uint32_t', Uint32Array],
    ['float', Float32Array],
    ['double', Float64Array],
].flatMap(([aliases, type]) => aliases.split('|').map(alias => [alias, type])))

const patientSpaces = new Map([
    ['right-anterior-superior', [1, 1, 1]], ['ras', [1, 1, 1]],
    ['left-anterior-superior', [-1, 1, 1]], ['las', [-1, 1, 1]],
    ['left-posterior-superior', [-1, -1, 1]], ['lps', [-1, -1, 1]],
])

const unitsInMeters = new Map([
    ['m', 1], ['meter', 1], ['meters', 1], ['cm', 1e-2],
    ['mm', 1e-3], ['millimeter', 1e-3], ['millimeters', 1e-3],
    ['um', 1e-6], ['µm', 1e-6], ['μm', 1e-6], ['micron', 1e-6], ['microns', 1e-6],
    ['nm', 1e-9],
])

export function parseNRRD(buffer)
{
    const format = 'NRRD'
    const bytes = new Uint8Array(buffer)
    const { lines, offset } = readVolumeHeader(bytes, line => line === '', format)
    if (!/^NRRD000[1-5]$/.test(lines.shift()))
        throw new Error('Choose a valid single-file NRRD volume (.nrrd).')

    const fields = new Map()
    for (const line of lines)
    {
        if (line.startsWith('#')) continue
        const colon = line.indexOf(':')
        if (colon < 1) throw new Error('The NRRD header contains an invalid field.')
        if (line[colon + 1] === '=') continue
        const name = line.slice(0, colon).toLowerCase().replace(/\s+/g, ' ')
        fields.set(name, line.slice(colon + 1).trim().toLowerCase())
    }

    const kinds = fields.get('kinds')?.split(/\s+/)
    if (fields.get('dimension') !== '3' || (kinds &&
        (kinds.length !== 3 || kinds.some(kind => !['domain', 'space'].includes(kind)))))
        throw new Error('The viewer needs one 3D scalar NRRD volume.')
    if (fields.has('data file') || fields.has('datafile'))
        throw new Error('Choose a NRRD with its voxel data embedded in the same file.')
    if (Number(fields.get('line skip') ?? fields.get('lineskip') ?? 0) !== 0 ||
        Number(fields.get('byte skip') ?? fields.get('byteskip') ?? 0) !== 0)
        throw new Error('NRRD line and byte skips are unsupported.')

    const ArrayType = scalarTypes.get(fields.get('type')?.replace(/\s+/g, ' '))
    if (!ArrayType) throw new Error('This NRRD voxel type is unsupported.')
    const encoding = fields.get('encoding')
    if (!['raw', 'gzip', 'gz'].includes(encoding))
        throw new Error('Choose a NRRD with raw or gzip encoding.')
    const endian = fields.get('endian')
    if (ArrayType.BYTES_PER_ELEMENT > 1 && !['little', 'big'].includes(endian))
        throw new Error('The NRRD header needs little- or big-endian byte order.')

    const dimensions = numberList(fields.get('sizes'))
    const directions = fields.get('space directions')
    const scales = (fields.get('space units') ?? fields.get('units'))?.match(/"[^"]*"/g)
        ?.map(unit => unitsInMeters.get(unit.slice(1, -1)) ?? 1e-3) ?? [1e-3, 1e-3, 1e-3]
    if (scales.length !== 3) throw new Error('The NRRD spatial units are invalid.')

    let spacing
    let patientOrientation
    if (directions)
    {
        if (!/^(?:\s*\([^()]+\)){3}$/.test(directions))
            throw new Error('The NRRD needs three spatial axis directions.')
        const axes = Array.from(directions.matchAll(/\(([^()]+)\)/g), match =>
            numberList(match[1], ',').map((value, i) => value * scales[i]))
        if (axes.some(axis => axis.length !== 3))
            throw new Error('The NRRD needs three spatial axis directions.')

        spacing = axes.map(axis => Math.hypot(...axis))
        const signs = patientSpaces.get(fields.get('space'))
        if (signs) patientOrientation = patientBasis(axes, signs)
    }
    else
    {
        const spacings = fields.has('spacings') ? numberList(fields.get('spacings')) : [1, 1, 1]
        spacing = spacings.map((value, axis) => Math.abs(value) * scales[axis])
    }

    return readScalarVolume({
        bytes: bytes.subarray(offset), dimensions, spacing, ArrayType, format, patientOrientation,
        littleEndian: endian === 'little',
        compression: encoding === 'raw' ? null : 'gzip',
    })
}
