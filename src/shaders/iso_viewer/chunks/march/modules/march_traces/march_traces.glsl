// Trace marcher dispatch. Skipping selects a block loop. TRACE_SPACING selects
// fixed ray steps or equal subdivisions of each visited cell segment.

PROPAGATION_ONLY(int max_traces = u_propagation.traces;)

#if TRACE_SPACING == 1
PROPAGATION_ONLY(int max_cells = u_propagation.cells;)
bool trace_seeded = false;
#else
trace.spacing = ray.spacing / float(TRACE_STEPS_PER_CELL);
#endif

#if SKIPPING_ENABLED == 1
#include "./march_traces_in_blocks"

#elif TRACE_SPACING == 1
#include "./march_traces_in_cells"

#else
#include "./march_traces_in_traces"
#endif
