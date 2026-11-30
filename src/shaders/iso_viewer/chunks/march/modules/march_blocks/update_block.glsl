// The update advances block.coords. Fine traversal and capture need the block just classified.
block.current_coords = block.coords;

#if SKIPPING_METHOD == 0
#include "./update_block/update_block_occupancy"

#elif SKIPPING_METHOD == 1
#include "./update_block/update_block_isotropic"
    
#elif SKIPPING_METHOD == 2
#include "./update_block/update_block_anisotropic"

#elif SKIPPING_METHOD == 3
#include "./update_block/update_block_extended_isotropic"
   
#elif SKIPPING_METHOD == 4
#include "./update_block/update_block_extended_anisotropic"
#endif    

block.terminated = block.exit_distance >= ray.end_distance;

#if RAY_CAPTURE == 1
captureBlock();
#endif
