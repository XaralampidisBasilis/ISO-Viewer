int max_traces = u_propagation.traces;

#if TRACE_SPACING == 1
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

#include "./end_trace"
