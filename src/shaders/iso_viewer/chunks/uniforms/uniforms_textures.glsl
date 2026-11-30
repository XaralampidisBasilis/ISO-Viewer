#ifndef UNIFORMS_TEXTURES
#define UNIFORMS_TEXTURES

// Volume sampling uses a filtered feature texture. Coarse traversal uses integer texel fetches.
// The distance-map layout is selected by SKIPPING_METHOD.
struct UniformsTextures 
{
    sampler3D interpolation_map; // RGB holds pure second differences. Alpha holds intensity.
    usampler3D occupancy_map;
    usampler3D distance_map;
};

uniform UniformsTextures u_textures;

#endif