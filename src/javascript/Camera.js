import * as THREE from 'three'
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js'
import Experience from './Experience'
import { ProbeControls } from './Utils/ProbeControls'
import { cameraPresetAxes, cameraSphereDefaults } from './Utils/CameraSphereArray'

const alignmentDuration = 400
const defaultDirection = [0.38, 1, 0.08]
const defaultUp = [0, 0, 1]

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
        this.instance.lookAt(0, 0, 0)
        this.experience.scene.add(this.instance)

        this.focusCanvas = () => this.canvas.focus({ preventScroll: true })
        this.canvas.addEventListener('pointerdown', this.focusCanvas)
        this.cancelAlignment = () => this.interruptAlignment()
        for (const event of ['pointerdown', 'wheel', 'keydown'])
            this.canvas.addEventListener(event, this.cancelAlignment, { capture: true })
        this.setMode('trackball')
    }

    setMode(mode, target = this.alignment?.currentTarget ?? this.controls?.target ?? new THREE.Vector3())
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
            // Start the drag in the camera's current screen axes, including the preset's roll.
            this.instance.up.set(0, 1, 0).applyQuaternion(this.instance.quaternion)
            this.controls = new TrackballControls(this.instance, this.canvas)
            this.controls.rotateSpeed = 1.6
            const extent = this.size?.length() ?? 0.5
            this.controls.minDistance = Math.min(0.04 * this.unitsPerMeter, extent * 0.16)
            const distance = this.instance.position.distanceTo(target)
            this.controls.maxDistance = Math.max(2 * this.unitsPerMeter, extent * 4, distance)
        }

        this.controls.target.copy(target)
        this.controls.update()
        if (mode === 'fly')
            this.controls.addEventListener('change', () => this.experience.cameraChanged())
        else
        {
            this.trackballPosition = this.instance.position.clone()
            this.trackballRotation = this.instance.quaternion.clone()
        }
        this.experience.invalidate()
    }

    /** Look from a patient face while retaining the current target and viewing distance. */
    alignToFace(normal, up)
    {
        const physicalSize = this.experience.computes.volumeMap.size
        const displayFromWorld = this.size.clone().divide(physicalSize)
        this.alignView(normal.clone().multiply(displayFromWorld), up.clone().multiply(displayFromWorld).normalize())
    }

    alignToBenchmarkView(direction, viewportFill = cameraSphereDefaults.viewportFit / 100)
    {
        const { instance, size } = this
        const radius = size.length() / 2
        const target = new THREE.Vector3()
        const presetDirection = new THREE.Vector3()
        const orientation = new THREE.Quaternion()
        const view = new THREE.Matrix4()
        let distance = radius + instance.near * 2
        for (const axes of cameraPresetAxes)
        {
            presetDirection.copy(axes).multiply(size).normalize()
            const up = this.benchmarkViewUp(presetDirection)
            orientation.setFromRotationMatrix(view.lookAt(presetDirection, target, up))
            distance = Math.max(distance, this.framingDistance(orientation, 1 / viewportFill))
        }

        instance.far = Math.max(instance.far, distance + radius)
        instance.updateProjectionMatrix()
        this.alignView(direction, this.benchmarkViewUp(direction), target, distance)
    }

    benchmarkViewUp(direction)
    {
        const up = new THREE.Vector3().fromArray(this.defaultView?.up ?? defaultUp).normalize()
        if (Math.abs(direction.dot(up)) > 0.999999)
        {
            // Choose a perpendicular up vector for the initial roll at a pole.
            if (Math.abs(direction.y) < 0.9) up.set(0, 1, 0)
            else up.set(0, 0, 1)
        }
        return up
    }

    alignView(normal, up, target, distance)
    {
        this.interruptAlignment()
        const { instance, controls } = this
        target ??= controls.target.clone()
        const fromDistance = Math.max(instance.position.distanceTo(controls.target), instance.near * 2)
        distance ??= fromDistance
        const rotation = new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().lookAt(normal, new THREE.Vector3(), up))

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        {
            instance.position.set(0, 0, distance).applyQuaternion(rotation).add(target)
            instance.quaternion.copy(rotation)
            this.setMode(this.mode, target)
            return
        }

        const fromTarget = new THREE.Vector3(0, 0, -fromDistance).applyQuaternion(instance.quaternion)
            .add(instance.position)
        this.alignment = {
            startTime: performance.now(),
            from: instance.quaternion.clone(),
            to: rotation,
            fromTarget,
            target,
            currentTarget: fromTarget.clone(),
            fromDistance,
            distance,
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
        const distance = THREE.MathUtils.lerp(turn.fromDistance, turn.distance, eased)
        turn.currentTarget.lerpVectors(turn.fromTarget, turn.target, eased)
        instance.position.set(0, 0, distance).applyQuaternion(instance.quaternion).add(turn.currentTarget)

        if (progress === 1) this.setMode(this.mode, turn.target)
        this.experience.cameraChanged()
        return true
    }

    interruptAlignment()
    {
        if (!this.alignment) return

        this.setMode(this.mode, this.alignment.currentTarget)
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

        instance.position.multiply(ratio)
        instance.up.copy(up)
        instance.lookAt(instance.position.clone().add(direction))
        this.setVolumeSize(size, unitsPerMeter)
        this.setMode(this.mode, target)
    }

    framingDistance(rotation, margin)
    {
        const { instance, size } = this
        const inverseRotation = rotation.clone().invert()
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
            const framingDistance = margin * Math.max(Math.abs(corner.x) / tanHorizontal, Math.abs(corner.y) / tanVertical)
            distance = Math.max(distance, corner.z + Math.max(framingDistance, instance.near * 2))
        }

        return distance
    }

    /** Frame every volume corner at the current angle with a small viewport margin. */
    fitView()
    {
        this.interruptAlignment()
        const { instance, size } = this
        const distance = this.framingDistance(instance.quaternion, 1.2)
        instance.position.set(0, 0, distance).applyQuaternion(instance.quaternion)
        instance.far = Math.max(instance.far, distance + size.length())
        instance.updateProjectionMatrix()
        this.setMode(this.mode, new THREE.Vector3())
    }

    reset(size = this.size, unitsPerMeter = this.unitsPerMeter, view = this.defaultView)
    {
        this.interruptAlignment()
        this.setVolumeSize(size, unitsPerMeter)
        this.defaultView = view
        this.instance.up.fromArray(view?.up ?? defaultUp)
        this.instance.position.fromArray(view?.direction ?? defaultDirection)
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
        if (this.updateAlignment(performance.now())) return

        const { instance, controls } = this
        controls.update()
        if (this.mode === 'fly') return

        // Trackball's change event uses an absolute position threshold, which can hide
        // small drags and the end of damping when the volume is displayed in meters.
        const distanceSquared = instance.position.distanceToSquared(controls.target)
        const moved = this.trackballPosition.distanceToSquared(instance.position) > distanceSquared * 1e-12
        const turned = 1 - Math.abs(this.trackballRotation.dot(instance.quaternion)) > 1e-12
        if (moved || turned)
        {
            this.trackballPosition.copy(instance.position)
            this.trackballRotation.copy(instance.quaternion)
            this.experience.cameraChanged()
        }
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
