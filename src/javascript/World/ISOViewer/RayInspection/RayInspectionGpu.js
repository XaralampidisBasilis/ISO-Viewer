import * as THREE from 'three'
import fragmentShader from '../../../../shaders/iso_viewer/capture.glsl'
import profileShader from '../../../../shaders/iso_viewer/profile.glsl'
import { captureHeaderColumns, captureRows, rgbaChannels } from './RayInspectionCapture'

const profileSamples = 320
const eventCountOffset = rgbaChannels // Header column 1, row 0, red.

function floatTarget(width, height)
{
    return new THREE.WebGLRenderTarget(width, height, {
        type: THREE.FloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
    })
}

const vertexShader = `
    uniform vec3 u_capture_origin;
    uniform vec3 u_capture_direction;
    uniform vec3 u_capture_camera_direction;
    out vec3 v_position;
    out vec3 v_camera_position;
    out vec3 v_camera_direction;
    out vec3 v_ray_direction;

    void main()
    {
        v_camera_position = u_capture_origin;
        v_camera_direction = u_capture_camera_direction;
        v_ray_direction = u_capture_direction;
        v_position = u_capture_origin + u_capture_direction;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`

/** Owns the lazy offscreen passes and shared readback resources for one viewer. */
export default class RayInspectionGpu
{
    constructor(viewer, experience)
    {
        this.viewer = viewer
        this.experience = experience
    }

    prepareCapture()
    {
        if (this.captureMaterial) return

        const renderer = this.experience.renderer.instance
        if (!renderer.extensions.has('EXT_color_buffer_float'))
            throw new Error('Ray inspection requires floating-point render targets on this GPU.')

        this.captureMaterial = new THREE.ShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader,
            fragmentShader,
            uniforms: {
                ...this.viewer.material.uniforms,
                u_capture_origin: new THREE.Uniform(new THREE.Vector3()),
                u_capture_direction: new THREE.Uniform(new THREE.Vector3()),
                u_capture_camera_direction: new THREE.Uniform(new THREE.Vector3()),
            },
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
        })
        this.captureScene = new THREE.Scene()
        this.captureMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.captureMaterial)
        this.captureMesh.frustumCulled = false
        this.captureScene.add(this.captureMesh)
        this.captureCamera = new THREE.Camera()
        this.captureTarget = floatTarget(128, captureRows)
        this.profileMaterial = new THREE.ShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
            fragmentShader: profileShader,
            uniforms: {
                u_volume: this.viewer.material.uniforms.u_volume,
                u_textures: this.viewer.material.uniforms.u_textures,
                u_profile_start: new THREE.Uniform(new THREE.Vector3()),
                u_profile_end: new THREE.Uniform(new THREE.Vector3()),
                u_profile_hit: new THREE.Uniform(new THREE.Vector3()),
                u_profile_steps: new THREE.Uniform(profileSamples - 1),
            },
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
        })
        this.profileTarget = floatTarget(profileSamples + 1, 1)
    }

    /** Replay the frozen ray and read the header and events described in write_capture.glsl. */
    capture(selection)
    {
        this.prepareCapture()
        const { dimensions } = this.experience.computes.volumeMap
        const { uniforms } = this.captureMaterial
        uniforms.u_capture_origin.value.copy(selection.origin).addScalar(0.5).multiply(dimensions)
        uniforms.u_capture_direction.value.copy(selection.direction).multiply(dimensions).normalize()
        uniforms.u_capture_camera_direction.value.copy(selection.cameraDirection).multiply(dimensions).normalize()
        const defines = {
            ...this.viewer.material.defines,
            RAY_CAPTURE: 1,
            DEBUG_ENABLED: 1,
            DISCARDING_ENABLED: 1,
            WRITE_SURFACE_DEPTH: 0,
            OCCUPANCY_VIEW: 0,
            OCCUPANCY_WIREFRAME: 0,
        }
        const key = JSON.stringify(defines)
        if (key !== this.shaderKey)
        {
            this.shaderKey = key
            this.captureMaterial.defines = defines
            this.captureMaterial.needsUpdate = true
        }

        return this.withReadbackPass(this.captureMaterial, renderer =>
        {
            let data
            const target = this.captureTarget
            // Grow only if the first readback reports more events than fit.
            for (let pass = 0; pass < 2; pass++)
            {
                data = this.readTarget(renderer, target, 'The GPU could not allocate the floating-point inspection target.')
                const eventCount = data[eventCountOffset]
                const captureWritten = data[target.width * rgbaChannels * 3 + 3] === 1
                if (!captureWritten || !Number.isInteger(eventCount) || eventCount < 0)
                    throw new Error('The GPU could not capture the selected ray.')
                const required = eventCount + captureHeaderColumns
                if (required <= target.width) break
                if (required > renderer.capabilities.maxTextureSize)
                    throw new Error('This ray has too many traversal events to inspect on this GPU.')
                target.setSize(required, captureRows)
            }

            const { width } = target
            const directionOffset = width * rgbaChannels
            const directionLength = Math.hypot(...data.subarray(directionOffset, directionOffset + 3))
            if (!Number.isFinite(directionLength) || Math.abs(directionLength - 1) > 0.001 || data[width * rgbaChannels * 3 + 3] !== 1)
                throw new Error('The GPU could not capture the selected ray.')

            return { data, width }
        }, true)
    }

    /** Sample the active interpolant across the full volume interval and at the exact hit. */
    sampleProfile(ray)
    {
        const { uniforms } = this.profileMaterial
        uniforms.u_profile_start.value.copy(ray.origin).addScaledVector(ray.direction, ray.volumeEntry)
        uniforms.u_profile_end.value.copy(ray.origin).addScaledVector(ray.direction, ray.volumeExit)
        uniforms.u_profile_hit.value.copy(ray.hit)
        const interpolation = this.viewer.material.defines.INTERPOLATION_METHOD
        if (this.profileMaterial.defines.INTERPOLATION_METHOD !== interpolation)
        {
            this.profileMaterial.defines = { INTERPOLATION_METHOD: interpolation, DEBUG_ENABLED: 0 }
            this.profileMaterial.needsUpdate = true
        }

        const data = this.withReadbackPass(this.profileMaterial, renderer =>
            this.readTarget(renderer, this.profileTarget, 'The GPU could not allocate the intensity profile target.'))
        const values = Array.from({ length: profileSamples }, (_, index) => data[index * rgbaChannels])
        const hitValue = data[profileSamples * rgbaChannels]
        if (!values.every(Number.isFinite) || !Number.isFinite(hitValue) || data[3] !== 1)
            throw new Error('The GPU could not read back the intensity profile.')

        return {
            values, hitValue,
            length: (ray.volumeExit - ray.volumeEntry) * ray.mmPerStep,
        }
    }

    /** Both passes share the renderer and fullscreen mesh with deterministic cleanup on errors. */
    withReadbackPass(material, draw, clearToZero = false)
    {
        const renderer = this.experience.renderer.instance
        const previousTarget = renderer.getRenderTarget()
        const previousFace = renderer.getActiveCubeFace()
        const previousLevel = renderer.getActiveMipmapLevel()
        const previousMaterial = this.captureMesh.material
        const previousColor = clearToZero ? renderer.getClearColor(new THREE.Color()) : null
        const previousAlpha = clearToZero ? renderer.getClearAlpha() : null

        try
        {
            this.captureMesh.material = material
            if (clearToZero) renderer.setClearColor(0, 0)
            return draw(renderer)
        }
        finally
        {
            this.captureMesh.material = previousMaterial
            renderer.setRenderTarget(previousTarget, previousFace, previousLevel)
            if (clearToZero) renderer.setClearColor(previousColor, previousAlpha)
        }
    }

    readTarget(renderer, target, allocationError)
    {
        renderer.setRenderTarget(target)
        const gl = renderer.getContext()
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
            throw new Error(allocationError)

        const { width, height } = target
        const data = new Float32Array(width * height * rgbaChannels).fill(NaN)
        renderer.render(this.captureScene, this.captureCamera)
        renderer.readRenderTargetPixels(target, 0, 0, width, height, data)
        return data
    }

    destroy()
    {
        this.captureTarget?.dispose()
        this.profileTarget?.dispose()
        this.profileMaterial?.dispose()
        this.captureMesh?.geometry.dispose()
        this.captureMaterial?.dispose()
    }
}
