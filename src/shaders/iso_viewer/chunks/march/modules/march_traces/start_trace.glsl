
// start trace
#if SKIPPING_ENABLED == 1
trace.distance = block.entry_distance;
trace.position = block.entry_position;

#else
trace.distance = ray.start_distance + snapTraceDistanceFloor(0.0, trace.spacing, -random(ray.start_position));
trace.position = camera.position + ray.direction * trace.distance; 
#endif

// start interpolant
#if INTERPOLATION_METHOD == 0
trace.residue = sample_residue_trilinear(trace.position);

#elif INTERPOLATION_METHOD == 1
trace.residue = sample_residue_tricubic(trace.position);
#endif

#if RAY_CAPTURE == 1
capturePoint(CAPTURE_TRACE_SAMPLE, trace.position, trace.distance);
#endif

