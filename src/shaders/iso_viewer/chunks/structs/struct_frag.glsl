#ifndef STRUCT_FRAG
#define STRUCT_FRAG

// Material and lighting terms retained for the fragment diagnostics.
struct Frag 
{
    float depth;             // Reserved. The depth-writing pass calculates gl_FragDepth directly.
    vec3  position;          // Reserved. Shading reads the solved hit position.
    vec3  color_material;      // color mapped from the selected isovalue
    vec3  color_ambient;
    vec3  color_diffuse;
    vec3  color_specular;
    vec3  color_directional;
    vec3  color;           // color after shading has been applied
};

Frag frag; // Global mutable struct

void set_frag()
{
    frag.depth             = 0.0;
    frag.position          = vec3(0.0);
    frag.color_material    = vec3(0.0);
    frag.color_ambient     = vec3(0.0);
    frag.color_diffuse     = vec3(0.0);
    frag.color_specular    = vec3(0.0);
    frag.color_directional = vec3(0.0);
    frag.color             = vec3(0.0);
}

#endif // STRUCT_FRAG
