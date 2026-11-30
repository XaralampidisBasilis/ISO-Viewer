// Volume proxy vertex shader. Produce grid-space ray inputs for the fragment shader.
// Rasterization and optional hit-depth reconstruction use the display projection.

out vec3 v_position;
out vec3 v_camera_position;
out vec3 v_camera_direction;
out vec3 v_ray_direction;
#if WRITE_SURFACE_DEPTH == 1
out vec2 v_proxy_clip_zw;
flat out vec2 v_camera_clip_zw;
#endif

uniform mat4 uCustomModelMatrix;

void main()
{
    const vec3 cameraDirection = vec3(0.0, 0.0, -1.0);
  
    // The custom transform maps proxy-local points to voxel-grid coordinates.
    v_position = vec3(uCustomModelMatrix * vec4(position, 1.0));

    // Convert the world-space eye point and the view-space forward vector to the same grid.
    v_camera_position = vec3(uCustomModelMatrix * inverse(modelMatrix) * vec4(cameraPosition, 1.0));   
    v_camera_direction = vec3(uCustomModelMatrix * inverse(modelViewMatrix) * vec4(cameraDirection, 0.0));

    // Its length is also the grid-space distance to the proxy for depth reconstruction.
    v_ray_direction = v_position - v_camera_position;

    // Rasterize the proxy using the display transform.
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #if WRITE_SURFACE_DEPTH == 1
    // Column 3 is the projection of the eye at the view-space origin.
    v_proxy_clip_zw = gl_Position.zw;
    v_camera_clip_zw = projectionMatrix[3].zw;
    #endif
}
