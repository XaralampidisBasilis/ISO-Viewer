#ifndef UNIFORMS_BBOX
#define UNIFORMS_BBOX

// Grid-space bounds of the candidate blocks, clipped to the volume.
// The occupied flag is false when the threshold selects no candidate blocks.
struct UniformsBbox 
{
    vec3 min_position;
    vec3 max_position;
    bool occupied;
};

uniform UniformsBbox u_bbox;

#endif
