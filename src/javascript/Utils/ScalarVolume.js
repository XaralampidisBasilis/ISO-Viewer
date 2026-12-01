import { Matrix3 } from 'three'

const nativeLittleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
const decoder = new TextDecoder()

export function readVolumeHeader(bytes, endOfHeader, format)
{
    const lines = []
    let offset = 0
    while (offset < bytes.length)
    {
        const newline = bytes.indexOf(10, offset)
        if (newline < 0) break
        const line = decoder.decode(bytes.subarray(offset, newline)).trim()
        offset = newline + 1
        if (endOfHeader(line)) return { lines, offset, end: line }
        lines.push(line)
    }

    throw new Error(`The ${format} header is incomplete.`)
}

export function numberList(text, separator = /\s+/)
{
    return text?.trim().split(separator).map(value => value.trim() ? Number(value) : NaN) ?? []
}

export function patientBasis(directions, signs)
{
    const axes = directions.map(axis =>
    {
        const length = Math.hypot(...axis)
        return axis.map((value, i) => value * signs[i] / length)
    })
    const matrix = new Matrix3().set(...axes.flat()).transpose()
    const determinant = matrix.determinant()
    return Number.isFinite(determinant) && Math.abs(determinant) > 1e-6 ? matrix : null
}

export async function readScalarVolume({
    bytes, dimensions, spacing, ArrayType, littleEndian, compression, format, patientOrientation = null,
})
{
    const count = dimensions.reduce((product, size) => product * size, 1)
    const size = dimensions.map((length, axis) => length * spacing[axis])
    if (dimensions.length !== 3 || !dimensions.every(length => Number.isSafeInteger(length) && length > 0) ||
        !Number.isSafeInteger(count))
        throw new Error(`The ${format} file needs three positive voxel dimensions.`)
    if (spacing.length !== 3 || !size.every(length => Number.isFinite(length) && length > 0))
        throw new Error(`The ${format} voxel spacing is invalid.`)

    const stride = ArrayType.BYTES_PER_ELEMENT
    const byteLength = count * stride
    const payloadError = `The ${format} voxel payload does not match the header.`
    if (!Number.isSafeInteger(byteLength)) throw new Error(payloadError)

    let buffer
    if (compression)
    {
        if (typeof DecompressionStream !== 'function')
            throw new Error(`This browser cannot decompress ${format} data. Try an uncompressed file.`)

        const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(compression)).getReader()
        try
        {
            buffer = new Uint8Array(byteLength)
            let offset = 0
            while (true)
            {
                const { done, value } = await reader.read()
                if (done) break
                if (value.length > byteLength - offset) throw new Error(payloadError)
                buffer.set(value, offset)
                offset += value.length
            }
            if (offset !== byteLength) throw new Error(payloadError)
        }
        catch (error)
        {
            await reader.cancel().catch(() => {})
            throw new Error(payloadError, { cause: error })
        }
        finally
        {
            reader.releaseLock()
        }
    }
    else
    {
        if (bytes.length !== byteLength) throw new Error(payloadError)
        buffer = bytes.slice()
    }

    if (stride > 1 && littleEndian !== nativeLittleEndian)
    {
        for (let start = 0; start < byteLength; start += stride)
            for (let i = 0; i < stride / 2; i++)
            {
                const left = start + i
                const right = start + stride - 1 - i
                const byte = buffer[left]
                buffer[left] = buffer[right]
                buffer[right] = byte
            }
    }

    const data = new ArrayType(buffer.buffer)
    if ((ArrayType === Float32Array || ArrayType === Float64Array) &&
        data.some(value => !Number.isFinite(Math.fround(value))))
        throw new Error(`The ${format} volume contains invalid floating-point voxel values.`)

    return { data, dimensions, spacing, size, patientOrientation }
}
