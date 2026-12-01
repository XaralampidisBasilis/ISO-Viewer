import { NIFTILoader } from './NIFTILoader'
import { parseNRRD } from './NRRDLoader'
import { parseMetaImage } from './MetaImageLoader'

export default class Resources
{
    constructor()
    {
        this.loader = new NIFTILoader()
    }

    async loadVolume(path, onProgress, signal)
    {
        const response = await fetch(path, { signal })
        if (!response.ok) throw new Error(`Could not download the scan (HTTP ${response.status}).`)

        // A static host can send the file with HTTP gzip content encoding.
        const name = path.split(/[?#]/, 1)[0].toLowerCase()
        const compressed = name.endsWith('.gz') && !response.headers.get('content-encoding')
        return this.readVolume(response.body, name, compressed,
            Number(response.headers.get('content-length')), onProgress, signal)
    }

    async loadFile(file, onProgress, signal)
    {
        const name = file.name.toLowerCase()
        if (!/\.(nii(?:\.gz)?|nrrd|mha)$/.test(name))
            throw new Error('Choose a single-file NIfTI, NRRD, or MetaImage volume (.nii, .nii.gz, .nrrd, or .mha).')

        let compressed = false
        if (/\.nii(?:\.gz)?$/.test(name))
        {
            const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer())
            compressed = magic[0] === 0x1f && magic[1] === 0x8b
        }
        return this.readVolume(file.stream(), name, compressed, file.size, onProgress, signal)
    }

    async readVolume(input, name, compressed, total, onProgress, signal)
    {
        let loaded = 0
        const trackProgress = new TransformStream({
            transform(chunk, controller)
            {
                signal.throwIfAborted()
                loaded += chunk.byteLength
                onProgress(loaded, total)
                controller.enqueue(chunk)
            },
        })

        const stream = input.pipeThrough(trackProgress)
        const decoded = typeof DecompressionStream === 'function' && compressed
            ? stream.pipeThrough(new DecompressionStream('gzip'))
            : stream
        const buffer = await new Response(decoded).arrayBuffer()
        signal.throwIfAborted()
        const volume = await (name.endsWith('.nrrd') ? parseNRRD(buffer)
            : name.endsWith('.mha') ? parseMetaImage(buffer)
            : this.loader.parse(buffer))
        signal.throwIfAborted()
        return volume
    }
}
