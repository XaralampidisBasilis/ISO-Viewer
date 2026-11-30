
#if INTERPOLATION_METHOD == 0 || INTERPOLATION_METHOD == 1
// Pair the advancing sample with the residual already stored at trace.prev_distance.
trace.prev_residue = trace.residue;

#if INTERPOLATION_METHOD == 0
trace.residue = sample_residue_trilinear(trace.position);
#elif INTERPOLATION_METHOD == 1
trace.residue = sample_residue_tricubic(trace.position);
#endif

trace.intersected = sign_change(trace.residue, trace.prev_residue);
#endif

#if RAY_CAPTURE == 1
capturePoint(CAPTURE_TRACE_SAMPLE, trace.position, trace.distance);
#endif

#if DEBUG_ENABLED == 1
stats.num_traces += 1;
stats.num_intersection_tests += 1;
#endif




