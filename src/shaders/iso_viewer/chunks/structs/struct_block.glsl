#ifndef STRUCT_BLOCK
#define STRUCT_BLOCK

// Coarse traversal state. current_coords identifies the classified block while coords advances.
// Bounds describe the region crossed by that step, which can span multiple empty blocks.
struct Block
{
    bool  occupied;
    bool  terminated;
    ivec3 exit_normal;
    ivec3 coords;  
    ivec3 current_coords;
    ivec3 skip_coords;
    ivec3 max_coords;
    ivec3 min_coords;
    vec3  min_position;
    vec3  max_position;
    float entry_distance;
    float exit_distance;
    float span_distance;
    vec3  entry_position;
    vec3  exit_position;
};

Block block; // Global mutable struct

void set_block()
{
    block.skip_coords  = ivec3(0);
    block.occupied       = false;
    block.terminated     = false;
    block.coords         = ivec3(0);
    block.current_coords = ivec3(0);
    block.exit_normal    = ivec3(0);
    block.min_coords     = ivec3(0);
    block.max_coords     = ivec3(0);
    block.min_position   = vec3(0.0);
    block.max_position   = vec3(0.0);
    block.entry_distance = 0.0;
    block.exit_distance  = 0.0;
    block.span_distance  = 0.0;
    block.entry_position = vec3(0.0);
    block.exit_position  = vec3(0.0);
}

#endif // STRUCT_BLOCK
