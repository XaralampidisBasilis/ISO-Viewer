#ifndef POSITION_TO_CELL_COORDS
#define POSITION_TO_CELL_COORDS

// Interpolation cells are centered on integers and bounded by half-voxel planes.
ivec3 positionToCellCoords(vec3 position)
{
    return ivec3(floor(position + 0.5));
}

#endif
