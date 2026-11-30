#ifndef STRUCT_TRACE
#define STRUCT_TRACE

// Consecutive trace samples in grid-space ray distance. A sign change gives a refinement bracket.
struct Trace 
{
    bool  intersected;          // The current and previous residuals straddle zero by the sign test.
    bool  terminated;           // Traversal reached the ray limit.
    vec3  position;             // Current sample in voxel-grid coordinates.
    float distance;             // current distance traveled from camera
    float spacing;             // Step length for the fixed-spacing variants.
    float residue;           
    float prev_distance;           
    float prev_residue;         
};

Trace trace; // Global mutable struct

void set_trace()
{
    trace.intersected   = false;
    trace.terminated    = false;
    trace.position      = vec3(0.0);
    trace.distance      = 0.0;
    trace.spacing       = 0.0;
    trace.residue       = 0.0;
    trace.prev_distance = 0.0;
    trace.prev_residue  = 0.0;
}

#endif // STRUCT_TRACE
