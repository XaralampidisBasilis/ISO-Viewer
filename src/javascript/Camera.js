import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import Experience from './Experience'
import { ProbeControls } from './Utils/ProbeControls'

const alignmentDuration = 400

export default class Camera
{
    constructor()
    {
        this.experience = new Experience()
        this.sizes = this.experience.sizes
        this.canvas = this.experience.canvas
        this.unitsPerMeter = 1
        this.instance = new THREE.PerspectiveCamera(35, this.sizes.width / this.sizes.height, 0.001, 10)
        this.instance.up.set(0, 0, 1)
        this.instance.position.set(0.2, 0.6, 0.1)
        this.experience.scene.add(this.instance)

        this.focusCanvas = () => this.canvas.focus({ preventScroll: true })
        this.canvas.addEventListener('pointerdown', this.focusCanvas)
        this.cancelAlignment = () => this.interruptAlignment()
        for (const event of ['pointerdown', 'wheel', 'keydown'])
            this.canvas.addEventListener(event, this.cancelAlignment, { capture: true })
        this.setMode('orbit')
    }

    setMode(mode, target = this.controls?.target.clone(), orbitUp)
    {
        this.alignment = null
        this.controls?.dispose()
        this.mode = mode
        if (mode === 'fly')
        {
            this.controls = new ProbeControls(this.instance, this.canvas)
            this.controls.movementSpeed *= this.unitsPerMeter
        }
        else
        {
            if (orbitUp) this.instance.up.copy(orbitUp)
            else this.instance.up.set(0, 0, 1)
            this.controls = new OrbitControls(this.instance, this.canvas)
            this.controls.enableDamping = true
            this.controls.dampingFactor = 0.12
            const extent = this.size?.length() ?? 0.5
            this.controls.minDistance = Math.min(0.04 * this.unitsPerMeter, extent * 0.16)
            const distance = this.instance.position.distanceTo(target ?? new THREE.Vector3())
            this.controls.maxDistance = Math.max(2 * this.unitsPerMeter, extent * 4, distance)
            this.controls.listenToKeyEvents(this.canvas)
        }
        if (target) this.controls.target.copy(target)
        this.controls.update()
        this.controls.addEventListener('change', () => this.experience.cameraChanged())
        this.experience.invalidate()
    }

    /** Look from a patient face while retaining the current orbit target and viewing distance. */
    alignToFace(normal, up)
    {
        const physicalSize = this.experience.computes.volumeMap.size
        const displayFromWorld = this.size.clone().divide(physicalSize)
        this.alignView(normal.clone().multiply(displayFromWorld), up.clone().multiply(displayFromWorld).normalize())
    }

    alignView(normal, up)
    {
        this.interruptAlignment()
        const { instance, controls } = this
        const target = controls.target.clone()
        const distance = Math.max(instance.position.distanceTo(target), instance.near * 2)
        const rotation = new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().lookAt(normal, new THREE.Vector3(), up))

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        {
            instance.position.copy(target).addScaledVector(normal.clone().normalize(), distance)
            instance.quaternion.copy(rotation)
            instance.up.copy(up)
            this.setMode(this.mode, target, up)
            return
        }

        this.alignment = {
            startTime: performance.now(),
            from: instance.quaternion.clone(),
            to: rotation,
            target,
            distance,
            up: up.clone().normalize(),
        }
        controls.enabled = false
        this.experience.cameraChanged()
    }

    updateAlignment(now)
    {
        const turn = this.alignment
        if (!turn) return false

        const progress = THREE.MathUtils.clamp((now - turn.startTime) / alignmentDuration, 0, 1)
        const eased = progress * progress * (3 - 2 * progress)
        const { instance } = this
        instance.quaternion.slerpQuaternions(turn.from, turn.to, eased)
        instance.position.set(0, 0, turn.distance).applyQuaternion(instance.quaternion).add(turn.target)

        if (progress === 1)
        {
            instance.up.copy(turn.up)
            this.setMode(this.mode, turn.target, turn.up)
        }
        this.experience.cameraChanged()
        return true
    }

    interruptAlignment()
    {
        if (!this.alignment) return

        const target = this.alignment.target
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.instance.quaternion)
        this.instance.up.copy(up)
        this.setMode(this.mode, target, up)
    }

    setVolumeSize(size, unitsPerMeter)
    {
        this.size = size
        this.unitsPerMeter = unitsPerMeter
        const span = Math.max(size.z, Math.max(size.x, size.y) / Math.min(1, this.instance.aspect))
        this.instance.near = Math.min(0.001 * unitsPerMeter, span / 250)
        this.instance.far = Math.max(10 * unitsPerMeter, span * 8)
        this.instance.updateProjectionMatrix()
        return span
    }

    /** Keep the camera and target at the same scan-relative coordinates after a display scale change. */
    rescale(size, unitsPerMeter)
    {
        this.interruptAlignment()
        const ratio = size.clone().divide(this.size)
        const { instance, controls } = this
        const target = controls.target.clone().multiply(ratio)
        const direction = instance.getWorldDirection(new THREE.Vector3()).multiply(ratio)
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(instance.quaternion).multiply(ratio).normalize()
        const orbitUp = instance.up.clone().multiply(ratio).normalize()

        instance.position.multiply(ratio)
        instance.up.copy(up)
        instance.lookAt(instance.position.clone().add(direction))
        this.setVolumeSize(size, unitsPerMeter)
        this.setMode(this.mode, target, orbitUp)
    }

    /** Frame every volume corner at the current angle with a small viewport margin. */
    fitView()
    {
        this.interruptAlignment()
        const { instance, size } = this
        const inverseRotation = instance.quaternion.clone().invert()
        const halfSize = size.clone().multiplyScalar(0.5)
        const tanVertical = Math.tan(THREE.MathUtils.degToRad(instance.getEffectiveFOV()) * 0.5)
        const tanHorizontal = tanVertical * instance.aspect
        const corner = new THREE.Vector3()
        let distance = 0

        for (const x of [-1, 1])
        for (const y of [-1, 1])
        for (const z of [-1, 1])
        {
            corner.set(x * halfSize.x, y * halfSize.y, z * halfSize.z).applyQuaternion(inverseRotation)
            const framingDistance = 1.2 * Math.max(Math.abs(corner.x) / tanHorizontal, Math.abs(corner.y) / tanVertical)
            distance = Math.max(distance, corner.z + Math.max(framingDistance, instance.near * 2))
        }

        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(instance.quaternion)
        instance.position.set(0, 0, distance).applyQuaternion(instance.quaternion)
        instance.up.copy(up)
        instance.far = Math.max(instance.far, distance + size.length())
        instance.updateProjectionMatrix()
        this.setMode(this.mode, new THREE.Vector3(), up)
    }

    reset(size = this.size, unitsPerMeter = this.unitsPerMeter)
    {
        this.interruptAlignment()
        this.setVolumeSize(size, unitsPerMeter)
        this.instance.up.set(0, 0, 1)
        this.instance.position.set(0.38, 1, 0.08)
        const center = new THREE.Vector3()
        this.instance.lookAt(center)
        this.fitView()
    }

    resize()
    {
        this.instance.aspect = this.sizes.width / this.sizes.height
        this.instance.updateProjectionMatrix()
        this.controls.handleResize?.()
    }

    update()
    {
        if (!this.updateAlignment(performance.now())) this.controls.update()
    }

    destroy()
    {
        this.alignment = null
        this.canvas.removeEventListener('pointerdown', this.focusCanvas)
        for (const event of ['pointerdown', 'wheel', 'keydown'])
            this.canvas.removeEventListener(event, this.cancelAlignment, { capture: true })
        this.controls.dispose()
        this.instance.removeFromParent()
    }
}
