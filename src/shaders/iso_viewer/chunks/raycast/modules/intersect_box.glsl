// Intersect the full volume. Keep its entry and exit for diagnostics and ray profiles.

// Volume coordinates span [0, dimensions]. The half-voxel offset belongs to cell faces.
box.min_position = vec3(0.0);
box.max_position = vec3(u_volume.dimensions);

// Direction-independent distance bounds give debug views a common scale.
vec2 box_min_max = intersection_box_bounds(box.min_position, box.max_position, camera.position);

vec2 box_entry_exit = intersect_box(box.min_position, box.max_position, camera.position, ray.inv_direction);

// An eye inside the volume begins marching at the eye.
box_entry_exit = max(box_entry_exit, 0.0); 

// Only a positive forward interval seeds the marcher.
if (box_entry_exit.x < box_entry_exit.y)
{
    box.min_entry_distance = max(box_min_max.x, 0.0);
    box.max_exit_distance  = box_min_max.y;
    box.max_span_distance  = box.max_exit_distance - box.min_entry_distance;

    box.entry_distance = box_entry_exit.x;
    box.entry_position = box_entry_exit.x * ray.direction + camera.position;
    box.exit_distance  = box_entry_exit.y;
    box.exit_position  = box_entry_exit.y * ray.direction + camera.position;
    box.span_distance  = box_entry_exit.y - box_entry_exit.x;
    
    // Start with the volume interval. The occupied box may narrow it below.
    ray.start_distance = box.entry_distance;
    ray.start_position = box.entry_position;
    ray.end_distance   = box.exit_distance;
    ray.end_position   = box.exit_position;
    ray.span_distance  = box.span_distance;
}
