#ifndef UNIFORMS_VOLUME
#define UNIFORMS_VOLUME

// Grid and sampling configuration supplied by ISOViewer.sync().
// spacing is the scan spacing. spacing_normalized is the metric used for shading.
struct UniformsVolume 
{
    float isovalue;
    ivec3 dimensions;    
    vec3  spacing;           
    vec3  spacing_normalized;           
    vec3  inv_dimensions;   // Grid positions times this scale give normalized texture coordinates.
    int   block_size;
    ivec3 blocked_dimensions;
};

uniform UniformsVolume u_volume;

#endif
