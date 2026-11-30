import * as tf from '@tensorflow/tfjs'

export async function setTensorflow() 
{
    console.time('setTensorflow')

    tf.enableProdMode()
    tf.env().set('WEBGL_FORCE_F16_TEXTURES', true)
    tf.env().set('WEBGL_PACK', true)
    tf.env().set('WEBGL_CPU_FORWARD', false)
    tf.env().set('WEBGL_VERSION', 2)
    tf.env().set('WEBGL_DELETE_TEXTURE_THRESHOLD', 0)
    tf.env().set('WEBGL_FLUSH_THRESHOLD', 1)

    await tf.setBackend('webgl')
    await tf.ready()

    console.timeEnd('setTensorflow')
}

/** Measure the high water mark for live TensorFlow.js WebGL textures during one rebuild. */
export async function measurePeakTextureMemory(rebuild)
{
    const manager = tf.backend().textureManager
    const acquire = manager?.acquireTexture
    const liveBytes = () => manager.numBytesAllocated - manager.numBytesFree
    if (typeof acquire !== 'function' || !Number.isFinite(liveBytes()))
        return { elapsed: await rebuild(), peakTextureBytes: null }

    let peakTextureBytes = liveBytes()
    const original = Object.getOwnPropertyDescriptor(manager, 'acquireTexture')

    // Sample on every acquisition, including internal packing and readback textures
    // that may be released inside a single kernel call.
    manager.acquireTexture = function (...args)
    {
        const texture = acquire.apply(this, args)
        peakTextureBytes = Math.max(peakTextureBytes, liveBytes())
        return texture
    }

    try
    {
        const elapsed = await rebuild()
        return { elapsed, peakTextureBytes }
    }
    finally
    {
        if (original) Object.defineProperty(manager, 'acquireTexture', original)
        else delete manager.acquireTexture
    }
}
