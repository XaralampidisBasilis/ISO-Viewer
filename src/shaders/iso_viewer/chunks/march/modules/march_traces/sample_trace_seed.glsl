// Evaluate the first residual of a trace run. Capture records this sample even
// though the trace budget counts only advancing steps.

#if INTERPOLATION_METHOD == 0
trace.residue = sample_residue_trilinear(trace.position);

#elif INTERPOLATION_METHOD == 1
trace.residue = sample_residue_tricubic(trace.position);
#endif

#if RAY_CAPTURE == 1
capturePoint(CAPTURE_TRACE_SAMPLE, trace.position, trace.distance);
#endif
