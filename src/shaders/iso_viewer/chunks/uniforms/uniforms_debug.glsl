#ifndef UNIFORMS_DEBUG
#define UNIFORMS_DEBUG

// Diagnostic selector and display parameters supplied by the viewer.
// counter_maximum overrides the reference scale when positive.
struct UniformsDebug
{
    int option;
    float counter_reference;
    float counter_maximum;
    int max_groups;         
    int max_blocks;         
    int max_cells;             
    float variable1; 
    float variable2; 
    float variable3; 
    float variable4; 
    float variable5; 
};

uniform UniformsDebug u_debug;

#endif
