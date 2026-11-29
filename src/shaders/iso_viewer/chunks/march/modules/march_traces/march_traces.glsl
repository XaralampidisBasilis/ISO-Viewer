int max_traces = u_propagation.traces;

#if SKIPPING_ENABLED == 1
#include "./march_traces_in_blocks"

#else
#include "./march_traces_in_traces"
#endif
