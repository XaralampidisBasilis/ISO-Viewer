export default function setupTuningFields(container, groups, read, write, signal)
{
    const fields = []
    for (const [title, settings] of groups)
    {
        const group = document.createElement('fieldset')
        const legend = document.createElement('legend')
        group.className = 'control-group'
        legend.textContent = title
        group.append(legend)

        for (const [key, name, min, max, step, unit = ''] of settings)
        {
            const label = document.createElement('label')
            const input = document.createElement('input')
            const color = min === undefined
            const output = color ? null : document.createElement('output')
            label.className = color ? 'tuning-color-setting' : 'tuning-range-setting'
            input.name = key
            input.type = color ? 'color' : 'range'
            input.setAttribute('aria-label', name)
            label.append(name)
            if (output)
            {
                Object.assign(input, { min, max, step })
                output.setAttribute('aria-hidden', 'true')
                label.append(output)
            }
            label.append(input)
            group.append(label)

            const sync = () =>
            {
                input.value = read(key)
                if (output) output.value = input.value + unit
            }
            input.addEventListener('input', () =>
            {
                write({ [key]: color ? input.value : input.valueAsNumber })
                sync()
            }, { signal })
            fields.push(sync)
            sync()
        }
        container.append(group)
    }

    return () =>
    {
        for (const syncField of fields) syncField()
    }
}
