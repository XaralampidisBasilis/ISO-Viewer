#ifndef STRUCT_CAMERA
#define STRUCT_CAMERA

struct Camera 
{
    vec3  position;       // Eye point in voxel-grid coordinates.
    vec3  direction;      // Unit camera-forward vector in the same grid.
};

Camera camera; // Global mutable struct

void set_camera()
{
    camera.position = v_camera_position;
    camera.direction = normalize(v_camera_direction);
}

#endif // STRUCT_CAMERA
