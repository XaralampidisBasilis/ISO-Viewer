int max_traces = u_propagation.traces;
trace.spacing = ray.spacing / 5.0;

#if SKIPPING_ENABLED == 1
#include "./march_traces_in_blocks"

#else
#include "./march_traces_in_traces"
#endif
