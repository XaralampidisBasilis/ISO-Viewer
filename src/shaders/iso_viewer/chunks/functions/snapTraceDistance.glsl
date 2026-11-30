#ifndef SNAP_TRACE_DISTANCE
#define SNAP_TRACE_DISTANCE

// Quantize to a trace lattice with spacing in grid units and phase in steps.
float snapTraceDistanceFloor(float distance, float spacing, float phase)
{
    return spacing * (floor(distance / spacing - phase) + phase);
}

float snapTraceDistanceCeil(float distance, float spacing, float phase)
{
    return spacing * (ceil(distance / spacing - phase) + phase);
}

#endif
