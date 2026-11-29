const boxEdges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
    [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]

export function appendBox(positions, minimum, maximum, dimensions)
{
    const corners = Array.from({ length: 8 }, (_, corner) => dimensions.map((size, axis) =>
        (corner & (1 << axis) ? maximum[axis] : minimum[axis]) / size - 0.5))

    for (const [a, b] of boxEdges) positions.push(...corners[a], ...corners[b])
}
