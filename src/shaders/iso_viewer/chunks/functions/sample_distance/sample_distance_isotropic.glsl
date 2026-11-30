#ifndef SAMPLE_DISTANCE_ISOTROPIC
#define SAMPLE_DISTANCE_ISOTROPIC

// The R8UI map stores a Chebyshev radius in blocks. Zero marks a candidate.
ivec3 sample_distance_isotropic(in ivec3 block_coords, out bool occupied)
{
#if DEBUG_ENABLED == 1
    stats.num_distance_fetches += 1;
#endif
    uint distance = texelFetch(u_textures.distance_map, block_coords, 0).r;
    occupied = (distance == 0u);
    return ivec3(distance);
}

#endif
