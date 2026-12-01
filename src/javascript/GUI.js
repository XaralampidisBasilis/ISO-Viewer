import Configs from './Utils/Configs'
import TraversalLegend from './Utils/TraversalLegend'
import { debugViews, debugViewSources, polynomialDebugGroups, debugViewUnavailableReason } from './Utils/DebugViews'
import { activeVariants, variantStages } from './Computes/Variants'
import { propagationBudgetActive, propagationBudgets, propagationMaximums } from './Utils/Propagation'
import { gpuBenchmarkSampleCount } from './Utils/GpuBenchmark'
import setupCameraSphereTuning from './Utils/CameraSphereTuning'
import { datasetQualities } from './sources'

const overlayControls = [
    ['toggle-occupancy-wireframe', 'occupancyWireframeVisible'],
    ['toggle-bounding-box', 'boundingBoxVisible'],
    ['toggle-volume-box', 'volumeBoxVisible'],
]

// Keep the normal and curvature shader IDs available to developer tooling.
const hiddenDebugViews = new Set(['459', '462'])

export default class GUI
{
    constructor()
    {
        this.elements = Object.fromEntries(Array.from(document.querySelectorAll('[id]'), element => [element.id, element]))
        this.fields = Array.from(document.querySelectorAll('[data-config]'))
        this.datasetButtons = Array.from(document.querySelectorAll('[data-dataset]'))
        this.detailButtons = Array.from(document.querySelectorAll('[data-detail]'))
        this.cameraButtons = Array.from(document.querySelectorAll('[data-camera]'))
        this.spaceButtons = Array.from(document.querySelectorAll('[data-space]'))
        this.cubeButtons = Array.from(document.querySelectorAll('[data-cube-overlay]'))
        this.listeners = new AbortController()
        this.touchInput = matchMedia('(pointer: coarse)')
        this.setupDebugBrowser()
        this.setupMenu()
        this.setupFullscreen()
        this.setupBenchmarks()

        for (const name of Configs.Colormaps)
            this.elements.colormap.add(new Option(name[0].toUpperCase() + name.slice(1), name))

        this.listen(this.elements.retry, 'click', () => location.reload())
        this.listen(this.elements.settings, 'submit', event => event.preventDefault())
    }

    listen(element, name, listener)
    {
        element.addEventListener(name, listener, { signal: this.listeners.signal })
    }

    setupBenchmarks()
    {
        const elements = this.elements
        this.listen(elements['rebuild-variants'], 'click', () => this.runVariants())

        for (const id of ['toggle-render-benchmark', 'toggle-kernels-benchmark'])
        {
            const toggle = elements[id]
            const section = elements[toggle.getAttribute('aria-controls')]
            const update = () =>
            {
                section.hidden = !toggle.checked
            }
            this.listen(toggle, 'change', update)
            update()
        }
    }

    setupPropagation()
    {
        const { configs } = this.experience
        const container = this.elements['debug-propagation-budgets']
        this.propagationFields = Object.entries(propagationBudgets).map(([key, name]) =>
        {
            const row = document.createElement('div')
            const label = document.createElement('label')
            const slider = document.createElement('input')
            const input = document.createElement('input')
            row.className = 'propagation-budget'
            label.textContent = name
            slider.id = `debug-propagation-${key}`
            label.htmlFor = slider.id
            slider.type = 'range'
            input.type = 'number'
            slider.min = input.min = '1'
            slider.step = input.step = '1'
            input.setAttribute('aria-label', `${name} per ray`)

            const setBudget = value =>
            {
                const budget = value < Number(slider.max) ? value : undefined
                if (configs.propagationBudgets[key] === budget) return

                const budgets = { ...configs.propagationBudgets }
                if (budget === undefined) delete budgets[key]
                else budgets[key] = budget
                configs.set('propagationBudgets', budgets)
            }
            this.listen(slider, 'input', () =>
            {
                input.value = slider.value
                setBudget(slider.valueAsNumber)
            })
            this.listen(input, 'change', () =>
            {
                if (input.value && input.validity.valid)
                {
                    slider.value = input.value
                    setBudget(input.valueAsNumber)
                }
                else input.value = slider.value
            })
            this.listen(input, 'keydown', event =>
            {
                if (event.key !== 'Enter') return
                event.preventDefault()
                input.blur()
            })
            row.append(label, input, slider)
            container.append(row)
            return { key, slider, input }
        })
    }

    syncPropagation()
    {
        const { configs, world } = this.experience
        const { defines } = world.viewer.material
        const maximums = propagationMaximums(defines)
        this.elements['debug-propagation-budgets'].hidden = !configs.propagationEnabled

        for (const { key, slider, input } of this.propagationFields)
        {
            const maximum = maximums[key]
            const budget = Math.min(configs.propagationBudgets[key] ?? maximum, maximum)
            slider.disabled = input.disabled = !propagationBudgetActive(key, configs)
            slider.max = input.max = String(maximum)
            slider.value = String(budget)
            if (budget === maximum) slider.setAttribute('aria-valuetext', 'Automatic')
            else slider.removeAttribute('aria-valuetext')
            if (document.activeElement !== input) input.value = slider.value
        }
    }

    populateVariants()
    {
        const { configs } = this.experience
        const container = this.elements['variant-stages']
        const active = activeVariants(configs)
        this.variantMethod = configs.skippingMethod
        const stages = Object.entries(variantStages(this.variantMethod))
        const showFused = stages.some(([, { choices }]) => Object.hasOwn(choices, 'unfusedPacked'))
        this.elements['variant-fused'].hidden = !showFused
        this.variantToggles = {}
        container.replaceChildren()

        for (const [key, { label, choices }] of stages)
        {
            const row = document.createElement('tr')
            const name = document.createElement('th')
            name.scope = 'row'
            name.textContent = label
            row.append(name)
            container.append(row)

            const addToggle = (setting, checked) =>
            {
                const cell = row.insertCell()
                const target = document.createElement('label')
                const toggle = document.createElement('input')
                toggle.type = 'checkbox'
                toggle.checked = checked
                toggle.setAttribute('aria-label', label + ' ' + setting)
                target.append(toggle)
                cell.append(target)
                return toggle
            }

            const variant = active[key]
            const packed = addToggle('Packed', variant === 'packed' || variant === 'unfusedPacked')
            let fused
            if (Object.hasOwn(choices, 'unfusedPacked'))
                fused = addToggle('Fused', variant === 'packed' || variant === 'unpacked')
            else if (showFused)
                row.insertCell()

            this.variantToggles[key] = { packed, fused }
        }
    }

    async runVariants()
    {
        const { configs, computes } = this.experience
        const result = this.elements['variant-result']
        const plan = Object.fromEntries(Object.entries(this.variantToggles).map(([key, { packed, fused }]) =>
        {
            const variant = fused && !fused.checked
                ? (packed.checked ? 'unfusedPacked' : 'unfusedUnpacked')
                : (packed.checked ? 'packed' : 'unpacked')
            return [key, variant]
        }))
        this.variantTimingKey = computes.timingKey(configs.downscaleFactor)
        this.variantVolume = computes.volume
        result.textContent = 'Measuring a full rebuild…'

        try
        {
            const [{ elapsed, peakTextureBytes }] = await this.experience.runVariantRebuilds([plan])
            if (this.listeners.signal.aborted) return

            const format = time => `${Math.round(time).toLocaleString()} ms`
            const memory = peakTextureBytes == null ? 'Unavailable'
                : `${(peakTextureBytes / 1024 ** 2).toLocaleString(undefined, { maximumFractionDigits: 1 })} MiB`
            result.textContent = `Rebuild time · ${format(elapsed)}\nPeak memory · ${memory}`
        }
        catch (error)
        {
            result.textContent = error.message || 'The variant rebuild failed.'
            console.error(error)
        }
        finally
        {
            if (!this.listeners.signal.aborted) this.populateVariants()
        }
    }

    setupDebugBrowser()
    {
        const views = this.elements['debug-views']
        const categories = document.createElement('nav')
        const panels = document.createElement('div')
        categories.className = 'debug-categories'
        categories.setAttribute('aria-label', 'Debug categories')
        panels.className = 'debug-variable-panels'
        views.append(categories, panels)
        this.debugButtons = []
        this.polynomialGroups = []
        const categoryButtons = []
        const selectCategory = selected =>
        {
            for (const button of categoryButtons)
            {
                const active = button === selected
                button.setAttribute('aria-pressed', String(active))
                document.getElementById(button.getAttribute('aria-controls')).hidden = !active
            }
            this.debugCategory = selected.textContent
            this.updatePolynomialDebug()
        }

        for (const [index, [name, entries]] of Object.entries(debugViews).entries())
        {
            const category = document.createElement('button')
            const variables = document.createElement('div')
            category.type = 'button'
            category.textContent = name
            category.id = `debug-category-${index}`
            variables.id = `debug-variables-${index}`
            variables.className = 'debug-variables'
            variables.setAttribute('role', 'group')
            variables.setAttribute('aria-labelledby', category.id)
            category.setAttribute('aria-controls', variables.id)
            categories.append(category)
            panels.append(variables)
            categoryButtons.push(category)
            this.listen(category, 'click', () => selectCategory(category))

            const polynomial = polynomialDebugGroups[name]
            for (const [id, label] of Object.entries(polynomial?.views ?? entries))
            {
                if (hiddenDebugViews.has(id)) continue

                const button = document.createElement('button')
                button.type = 'button'
                button.dataset.view = id
                button.textContent = label
                button.setAttribute('aria-pressed', 'false')
                variables.append(button)
                this.debugButtons.push(button)
                this.listen(button, 'click', () => this.setDiagnosticView(Number(button.dataset.view)))

                if (polynomial && Number(id) === polynomial.coefficientView)
                    this.polynomialGroups.push({ name, ...polynomial, button, panel: variables })
            }
        }

        this.listen(this.elements['polynomial-coefficient'], 'change', event =>
        {
            const group = this.polynomialGroups.find(group => group.name === this.debugCategory)
            group.button.dataset.view = event.target.value
            this.setDiagnosticView(Number(event.target.value))
        })

        selectCategory(categoryButtons.find(button => button.textContent === 'Counters') ?? categoryButtons[0])
    }

    updatePolynomialDebug()
    {
        const group = this.polynomialGroups.find(group => group.name === this.debugCategory)
        const configs = this.experience?.configs
        const view = configs?.effectiveDebugView ?? 0
        const coefficient = group && view >= group.coefficientView && view <= group.coefficientView + group.degree
        const control = this.elements['polynomial-coefficient-control']
        control.hidden = !coefficient
        if (!group) return

        if (control.parentElement !== group.panel) group.panel.append(control)
        const select = this.elements['polynomial-coefficient']
        if (this.polynomialSelectBase !== group.coefficientView)
        {
            select.replaceChildren()
            const terms = ['Constant', 'Linear', 'Quadratic', 'Cubic', 'Quartic', 'Quintic']
            for (let index = 0; index <= group.degree; index++)
                select.add(new Option(`c${index} · ${terms[index]}`, group.coefficientView + index))
            this.polynomialSelectBase = group.coefficientView
        }
        select.value = group.button.dataset.view
        select.disabled = this.elements['settings-fields'].disabled || !configs
    }

    setupMenu()
    {
        const menuBar = this.elements['menu-bar']
        const menus = Array.from(menuBar.querySelectorAll('details'))
        for (const menu of menus)
        {
            const summary = menu.querySelector('summary')
            this.listen(menu, 'click', event =>
            {
                if (!event.target.closest('button')) return
                if (menu.contains(document.activeElement)) summary.focus()
                menu.open = false
            })
            this.listen(menu, 'keydown', event =>
            {
                if (event.key !== 'Escape' || !menu.open) return
                event.preventDefault()
                menu.open = false
                summary.focus()
            })
            this.listen(menu, 'focusout', event =>
            {
                if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false
            })
        }
        this.listen(document, 'pointerdown', event =>
        {
            for (const menu of menus)
                if (!menu.contains(event.target)) menu.open = false
        })

        for (const button of menuBar.querySelectorAll('[data-dialog]'))
        {
            this.listen(button, 'click', () =>
            {
                button.closest('details').querySelector('summary').focus()
                this.elements[button.dataset.dialog].showModal()
            })
        }

        const controlButtons = Array.from(menuBar.querySelectorAll('[data-control-panel]'))
        for (const button of controlButtons)
        {
            this.listen(button, 'click', () =>
            {
                for (const control of controlButtons)
                {
                    const active = control === button
                    control.setAttribute('aria-current', String(active))
                    this.elements[control.dataset.controlPanel].hidden = !active
                }

                const panel = this.elements[button.dataset.controlPanel]
                if (panel.id === 'camera-sphere-tuning-panel' && this.experience?.ready && !this.experience.loading)
                    this.experience.configs.set('cubeOverlay', 'benchmarks')
                panel.querySelector('h2').focus()
            })
        }

        this.themeButtons = Array.from(menuBar.querySelectorAll('[data-theme]'))
        let theme = 'light'
        try
        {
            if (localStorage.getItem('isoviewer-theme') === 'dark') theme = 'dark'
        }
        catch
        {
            /* Storage may be unavailable. */
        }
        this.applyTheme(theme)
        for (const button of this.themeButtons)
        {
            this.listen(button, 'click', () =>
            {
                const choice = button.dataset.theme
                this.applyTheme(choice)
                try
                {
                    localStorage.setItem('isoviewer-theme', choice)
                }
                catch
                {
                    /* The current theme still applies. */
                }
            })
        }
    }

    applyTheme(theme)
    {
        const root = document.documentElement
        root.dataset.theme = theme
        for (const button of this.themeButtons)
            button.setAttribute('aria-pressed', String(button.dataset.theme === theme))
        document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--titlebar').trim()
        this.syncCameraSphereTuning?.()
        this.experience?.invalidate()
    }

    setupFullscreen()
    {
        const { viewport, 'fullscreen-toggle': button } = this.elements

        const sync = () =>
        {
            const fullscreen = document.fullscreenElement === viewport || viewport.classList.contains('viewport-expanded')
            const label = fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'
            button.firstElementChild.textContent = fullscreen ? '×' : '⛶'
            button.setAttribute('aria-label', label)
            button.title = label
        }

        const expandWindow = expanded =>
        {
            viewport.classList.toggle('viewport-expanded', expanded)
            sync()
        }

        button.hidden = false

        this.listen(button, 'click', async () =>
        {
            if (viewport.classList.contains('viewport-expanded')) expandWindow(false)
            else if (document.fullscreenElement === viewport)
            {
                try
                {
                    await document.exitFullscreen()
                }
                catch (error)
                {
                    console.warn('Could not exit fullscreen.', error)
                }
            }
            else if (document.fullscreenEnabled)
            {
                try
                {
                    await viewport.requestFullscreen()
                }
                catch
                {
                    expandWindow(true)
                }
            }
            else expandWindow(true)
        })

        this.listen(document, 'fullscreenchange', sync)
        this.listen(document, 'keydown', event =>
        {
            if (event.key !== 'Escape' || !viewport.classList.contains('viewport-expanded')) return
            event.preventDefault()
            expandWindow(false)
        })
    }

    connect(experience)
    {
        this.experience = experience
        const { configs, camera, renderer } = experience
        this.setupPropagation()
        this.counterLegend = new TraversalLegend(this.elements, renderer.instance, this.listeners.signal, () => experience.invalidate())
        this.listen(this.elements['capture-view'], 'click', async () =>
        {
            const notice = this.elements['capture-error']
            notice.hidden = true
            try
            {
                const png = await renderer.captureViewport(this.counterLegend)
                if (this.listeners.signal.aborted) return

                const url = URL.createObjectURL(png)
                const download = document.createElement('a')
                download.href = url
                download.download = `isoviewer-${new Date().toISOString().replace(/[:.]/g, '-')}.png`
                download.click()
                window.setTimeout(() => URL.revokeObjectURL(url), 1000)
            }
            catch (error)
            {
                notice.textContent = 'Could not capture the viewport.'
                notice.hidden = false
                console.error(error)
            }
        })
        this.listen(this.elements['shading-view'], 'change', event =>
        {
            this.setDiagnosticView(Number(event.target.value))
        })
        this.listen(this.touchInput, 'change', () => this.updateNavigationHelp())
        this.listen(this.elements['open-scan'], 'click', () => this.elements['scan-file'].click())
        this.listen(this.elements['scan-file'], 'change', event =>
        {
            const input = event.target
            const file = input.files[0]
            input.value = ''
            if (file) experience.loadLocal(file)
        })

        this.listen(this.elements.isovalue, 'input', event =>
        {
            const value = event.target.valueAsNumber
            this.elements['isovalue-output'].value = value.toFixed(3)
        })
        this.listen(this.elements['isovalue-output'], 'keydown', event =>
        {
            if (event.key !== 'Enter' && event.key !== 'Escape') return
            event.preventDefault()
            if (event.key === 'Escape')
                event.target.value = configs.isosurfaceValue.toFixed(3)
            event.target.blur()
        })
        this.listen(this.elements['threshold-controls'], 'change', event =>
        {
            const field = event.target
            if (field.validity.valid) configs.set('isosurfaceValue', field.valueAsNumber)
            this.syncThreshold()
        })
        this.listen(this.elements['ray-traversal'], 'change', event =>
        {
            const mode = event.target.value
            configs.set('marchingMethod', mode === 'analyticCells' ? 'digitalDifferentialAnalyzer' : 'uniformStepping')
            configs.set('traceSpacing', mode === 'sampledCells' ? 'perCell' : 'fixed')
        })
        this.listen(this.elements.settings, 'change', event =>
        {
            const field = event.target
            const key = field.dataset.config
            if (!key) return
            let value = field.value
            if (field.type === 'checkbox') value = field.checked
            else if (typeof configs.get(key) === 'number') value = Number(value)
            if (key === 'debugEnabled') configs.set('diagnosticView', 0)
            configs.set(key, value)
        })
        this.listen(this.elements['reset-view'], 'click', () => camera.reset())
        this.listen(this.elements['fit-view'], 'click', () => camera.fitView())
        for (const [id, key] of overlayControls)
            this.listen(this.elements[id], 'click', () =>
            {
                const visible = !configs.get(key)
                configs.set(key, visible)
                if (visible && key === 'occupancyWireframeVisible') this.setDiagnosticView(0)
            })
        this.setupRenderingDetails()
        this.setupGpuBenchmark()
        this.syncCameraSphereTuning = setupCameraSphereTuning(this.elements['camera-sphere-tuning-panel'], renderer.cameraSphereArray,
            () => experience.invalidate(), this.listeners.signal)
        renderer.on('resize.gui', () => this.updateViewSize())
        renderer.benchmark.on('change.gui', () => this.updateGpuBenchmark())

        for (const button of this.datasetButtons)
            this.listen(button, 'click', () =>
            {
                const detail = this.selectedDataset()?.detail ?? 'preview'
                experience.loadQuality(datasetQualities[button.dataset.dataset][detail])
            })

        for (const button of this.detailButtons)
            this.listen(button, 'click', () =>
            {
                const selection = this.selectedDataset()
                if (selection) experience.loadQuality(datasetQualities[selection.dataset][button.dataset.detail])
            })

        for (const button of this.spaceButtons)
            this.listen(button, 'click', () => configs.set('coordinateSpace', button.dataset.space))

        for (const button of this.cubeButtons)
            this.listen(button, 'click', () =>
            {
                const { cubeOverlay } = button.dataset
                configs.set('cubeOverlay', configs.cubeOverlay === cubeOverlay ? 'none' : cubeOverlay)
            })

        for (const button of this.cameraButtons)
        {
            this.listen(button, 'click', () =>
            {
                const mode = button.dataset.camera
                if (camera.mode === mode) return
                camera.setMode(mode)
                for (const control of this.cameraButtons)
                    control.setAttribute('aria-pressed', String(control === button))
                this.updateNavigationHelp()
            })
        }

        this.updateNavigationHelp()
        this.updateViewSize()
        this.updateGpuBenchmark()
        this.sync()
    }

    setDiagnosticView(view)
    {
        const { configs } = this.experience
        configs.set('diagnosticView', view)
        configs.set('debugEnabled', view !== 0)
    }

    updateDebugControls()
    {
        const configs = this.experience?.configs
        const disabled = this.elements['settings-fields'].disabled || !configs
        for (const [id, key] of overlayControls)
        {
            const button = this.elements[id]
            button.disabled = disabled
            button.setAttribute('aria-pressed', String(configs?.get(key) ?? false))
        }
        const hasPatientOrientation = Boolean(this.experience?.computes.volume?.patientOrientation)
        this.elements['orientation-status'].hidden = hasPatientOrientation
        for (const button of this.cubeButtons)
        {
            const { cubeOverlay } = button.dataset
            const available = cubeOverlay !== 'orientation' || hasPatientOrientation
            button.disabled = disabled || !available
            button.setAttribute('aria-pressed', String(available && configs?.cubeOverlay === cubeOverlay))
        }
        this.elements['debug-options'].hidden = !configs?.debugEnabled
        const activeView = configs?.effectiveDebugView ?? 0
        const shadingView = this.elements['shading-view']
        const shadingOption = Array.from(shadingView.options).find(option => option.value === String(activeView))
        shadingView.querySelector('[value="debug"]').hidden = Boolean(shadingOption)
        shadingView.value = shadingOption ? String(activeView) : 'debug'
        for (const group of this.polynomialGroups)
        {
            const view = configs?.diagnosticView
            if (view >= group.coefficientView && view <= group.coefficientView + group.degree)
                group.button.dataset.view = String(view)
        }
        for (const button of this.debugButtons)
        {
            const view = Number(button.dataset.view)
            const reason = configs ? debugViewUnavailableReason(view, configs) : ''
            button.disabled = disabled || Boolean(reason)
            button.title = reason || debugViewSources[view] || button.textContent
            button.setAttribute('aria-pressed', String(view === activeView))
            if (reason) button.setAttribute('aria-description', reason)
            else button.removeAttribute('aria-description')
        }
        this.updatePolynomialDebug()
    }

    setupRenderingDetails()
    {
        const details = this.elements['render-details']
        const button = this.elements['render-details-toggle']
        const popover = this.elements['render-readouts']
        const setOpen = open =>
        {
            popover.hidden = !open
            button.setAttribute('aria-expanded', String(open))
            button.querySelector('span').textContent = open ? '▴' : '▾'
        }

        this.listen(button, 'click', () => setOpen(popover.hidden))
        this.listen(document, 'click', event =>
        {
            if (!popover.hidden && !details.contains(event.target)) setOpen(false)
        })
        this.listen(document, 'keydown', event =>
        {
            if (event.defaultPrevented || event.key !== 'Escape' || popover.hidden) return
            event.preventDefault()
            setOpen(false)
            button.focus()
        })
    }

    setupGpuBenchmark()
    {
        const { benchmark } = this.experience.renderer
        const runButton = this.elements['run-gpu-benchmark']
        if (benchmark.extension)
            this.elements['gpu-benchmark-sample-count'].textContent = `Sample count per run · ${gpuBenchmarkSampleCount} frames after warm-up`

        this.listen(runButton, 'click', () =>
        {
            if (benchmark.run)
            {
                benchmark.stop('Benchmark canceled.')
                return
            }

            try
            {
                this.experience.startGpuBenchmark()
            }
            catch (error)
            {
                this.elements['gpu-benchmark-status'].textContent = error.message
            }
        })
        this.listen(this.elements['reset-gpu-benchmark'], 'click', () =>
        {
            benchmark.reset()
            runButton.focus()
        })
    }

    updateGpuBenchmark()
    {
        if (!this.experience) return

        const { ready, renderer } = this.experience
        const { history, run, extension, message } = renderer.benchmark
        const elements = this.elements
        const busy = elements['settings-fields'].disabled
        const runButton = elements['run-gpu-benchmark']
        runButton.disabled = !ready || !extension || busy
        const action = run ? 'Cancel' : 'Run'
        runButton.textContent = action
        runButton.setAttribute('aria-label', `${action} rendering benchmark`)
        elements['reset-gpu-benchmark'].hidden = !history.length
        elements['reset-gpu-benchmark'].disabled = Boolean(run) || busy
        elements['gpu-benchmark-results'].hidden = !history.length

        elements['gpu-benchmark-view'].textContent = run
            ? `Current run · ${run.target.width} × ${run.target.height} px`
            : extension ? 'Each run uses the current camera and full viewport resolution.' : ''
        elements['gpu-benchmark-status'].textContent = message

        elements['gpu-benchmark-runs'].replaceChildren(...history.map(result =>
        {
            const row = document.createElement('tr')
            const label = document.createElement('th')
            label.scope = 'row'
            label.textContent = `Run ${result.number}`
            row.append(label)
            row.insertCell().textContent = result.median.toFixed(2)
            row.insertCell().textContent = `${result.width} × ${result.height}`
            return row
        }))
    }

    updateViewSize()
    {
        const { drawingBufferWidth, drawingBufferHeight } = this.experience.context
        const size = drawingBufferWidth && drawingBufferHeight ? `${drawingBufferWidth} × ${drawingBufferHeight} px` : '—'
        const readout = this.elements['status-view-size']
        if (readout.textContent !== size) readout.textContent = size
    }

    updateNavigationHelp()
    {
        const fly = this.experience.camera.mode === 'fly'
        const hint = this.touchInput.matches
            ? (fly ? 'Drag to look · Pinch to zoom' : 'Drag to rotate · Pinch to zoom · Pan with two fingers')
            : (fly ? 'Click the viewport to focus · WASD to move · R/F to rise or descend · Drag or use arrow keys to look · Q/E to roll · Hold Space for speed or Shift for precision' : 'Drag to rotate · Scroll to zoom · Right-drag to pan')
        this.elements['navigation-help'].textContent = hint
    }

    syncThreshold()
    {
        const value = this.experience.configs.isosurfaceValue.toFixed(3)
        this.elements.isovalue.value = this.elements['isovalue-output'].value = value
    }

    setIsovalueTiming(elapsed)
    {
        this.elements['isovalue-timing'].textContent = elapsed == null ? ''
            : `Compute time · ${elapsed.toLocaleString(undefined, { maximumFractionDigits: 1 })} ms`
    }

    selectedDataset()
    {
        const quality = this.experience?.quality
        for (const [dataset, choices] of Object.entries(datasetQualities))
            for (const [detail, key] of Object.entries(choices))
                if (key === quality) return { dataset, detail }
        return null
    }

    sync()
    {
        const { configs, computes, quality } = this.experience
        this.elements['settings-error'].hidden = true

        for (const field of this.fields)
        {
            const value = configs.get(field.dataset.config)
            if (field.type === 'checkbox') field.checked = value
            else field.value = String(value)
        }

        this.syncThreshold()
        for (const button of this.spaceButtons)
            button.setAttribute('aria-pressed', String(button.dataset.space === configs.coordinateSpace))
        const analyticCells = configs.marchingMethod === 'digitalDifferentialAnalyzer'
        this.elements['ray-traversal'].value = analyticCells ? 'analyticCells'
            : configs.traceSpacing === 'perCell' ? 'sampledCells' : 'fixedTraces'
        this.elements['bernstein-control'].querySelector('input').disabled = !analyticCells
        this.updateDebugControls()
        if (this.variantMethod !== configs.skippingMethod) this.populateVariants()

        if (!quality) return

        this.syncPropagation()
        this.counterLegend.update(this.experience.world.viewer.material.uniforms.u_debug.value)
        const selection = this.selectedDataset()
        for (const button of this.datasetButtons)
            button.setAttribute('aria-pressed', String(button.dataset.dataset === selection?.dataset))
        for (const button of this.detailButtons)
            button.setAttribute('aria-pressed', String(button.dataset.detail === selection?.detail))

        const { dimensions, spacing } = computes.volumeMap

        if (this.variantVolume !== computes.volume || this.variantTimingKey !== computes.timingKey(configs.downscaleFactor))
            this.elements['variant-result'].textContent = ''

        const voxelGrid = dimensions.toArray().join(' × ')
        const blockGrid = computes.occupancyMap.dimensions.toArray().join(' × ')
        const { blockSize } = computes.extremaMap

        this.elements['volume-dimensions'].textContent = voxelGrid
        this.elements['volume-spacing'].textContent = spacing.toArray()
            .map(value => Number((value * 1000).toPrecision(3))).join(' × ') + ' mm'
        this.elements['volume-block-grid'].textContent = blockGrid
        this.elements['volume-block-size'].textContent = [blockSize, blockSize, blockSize].join(' × ') + ' cells'
        this.elements['status-voxel-grid'].textContent = voxelGrid
        this.elements['status-block-grid'].textContent = blockGrid
        this.elements['render-details'].hidden = false
        this.elements['open-volume-parameters'].disabled = false
        this.elements['empty-view'].hidden = !configs.surfaceVisible || computes.occupancyMap.boundingBox !== null || configs.effectiveDebugView !== 0
    }

    busy(busy)
    {
        this.elements['settings-fields'].disabled = busy
        this.elements['threshold-controls'].disabled = busy
        this.updateGpuBenchmark()
        this.updateDebugControls()
        this.elements['open-scan'].disabled = busy
        const cameraUnavailable = !this.experience?.ready || this.experience.measuringVariants
        this.elements['capture-view'].disabled = busy || cameraUnavailable
        this.elements['reset-view'].disabled = cameraUnavailable
        this.elements['fit-view'].disabled = cameraUnavailable
        for (const button of this.cameraButtons) button.disabled = cameraUnavailable
        for (const button of this.spaceButtons) button.disabled = busy || cameraUnavailable
        for (const button of this.datasetButtons) button.disabled = busy
        const detailUnavailable = busy || !this.selectedDataset()
        for (const button of this.detailButtons) button.disabled = detailUnavailable
    }

    startScanLoad(description)
    {
        this.elements['loading-description'].textContent = description
        this.elements.retry.hidden = true
        this.elements.loading.hidden = false
    }

    setProgress(fullViewport, label, loaded, total)
    {
        if (!this.elements['settings-error'].hidden) this.elements['settings-error'].hidden = true
        const bar = this.elements[fullViewport ? 'loading-progress' : 'quality-progress']
        if (fullViewport)
        {
            const title = this.elements['loading-title']
            if (title.textContent !== label) title.textContent = label
        }
        else
        {
            const status = this.elements['quality-status']
            if (status.textContent !== label) status.textContent = label
            this.elements['quality-notice'].hidden = false
        }

        bar.hidden = !fullViewport && loaded === undefined
        if (total > 0) bar.value = Math.min(1, loaded / total)
        else bar.removeAttribute('value')
    }

    ready()
    {
        this.elements.loading.hidden = true
        this.elements['quality-notice'].hidden = true
        const { scanTitle, scanName, scanDescription, scanDetail, configs } = this.experience
        this.elements['scan-title'].textContent = scanTitle
        this.elements['scan-description'].textContent = scanDescription
        this.elements['scan-description'].hidden = !scanDescription
        this.elements['volume-source'].textContent = scanName ?? scanTitle
        this.elements['volume-detail'].textContent = scanDetail
        this.elements['volume-resampling'].hidden = configs.downscaleFactor >= 1
        this.busy(false)
        this.sync()
    }

    fail(error, fatal)
    {
        const message = error.message || 'An unexpected error interrupted the viewer.'
        this.elements['quality-notice'].hidden = true
        if (fatal)
        {
            this.counterLegend?.update(null)
            this.busy(true)
            this.elements.loading.hidden = false
            this.elements['loading-title'].textContent = 'Viewer unavailable'
            this.elements['loading-description'].textContent = message
            this.elements['loading-progress'].hidden = true
            this.elements.retry.hidden = false
            this.elements['open-scan'].disabled = !this.experience || this.experience.contextLost
        }
        else
        {
            this.elements.loading.hidden = true
            this.busy(false)
            this.sync()
            const notice = this.elements['settings-error']
            notice.textContent = message
            notice.hidden = false
        }
    }

    destroy()
    {
        this.experience?.renderer.off('resize.gui')
        this.experience?.renderer.benchmark.off('change.gui')
        this.listeners.abort()
    }
}
