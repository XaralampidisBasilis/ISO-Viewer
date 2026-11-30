// Fixed-spacing traces without block skipping. Advance on one ray-phased lattice.

#include "./start_trace"

for (int i = 0; i < MAX_TRACES PROPAGATION_CONDITION(max_traces); i++)
{
    PROPAGATION_ONLY(--max_traces;)
    #include "./update_trace"
    #include "./intersected_trace"

    if (trace.intersected || trace.terminated) break;
}
