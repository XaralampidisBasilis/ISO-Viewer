
#if INTERPOLATION_METHOD == 0
#include "./intersected_trace/intersected_trace_trilinear"

#elif INTERPOLATION_METHOD == 1
#include "./intersected_trace/intersected_trace_tricubic"
#endif

#if RAY_CAPTURE == 1
capturePoint(CAPTURE_TRACE_SAMPLE, trace.position, trace.distance);
#endif

#if DEBUG_ENABLED == 1
stats.num_traces += 1;
stats.num_intersection_tests += 1;
#endif




