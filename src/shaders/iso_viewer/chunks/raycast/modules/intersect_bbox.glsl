// Refine the ray interval using the occupied block bounds supplied by the CPU.
// The local bbox_entry_exit is also read by the capture header writer.

vec2 bbox_entry_exit = intersect_box(u_bbox.min_position, u_bbox.max_position, camera.position, ray.inv_direction);

// Clamp the entry for a camera already inside the occupied bounds.
bbox_entry_exit = max(bbox_entry_exit, 0.0); 

if (u_bbox.occupied && bbox_entry_exit.x < bbox_entry_exit.y)
{
    ray.start_distance = bbox_entry_exit.x;
    ray.start_position = bbox_entry_exit.x * ray.direction + camera.position;
    ray.end_distance   = bbox_entry_exit.y;
    ray.end_position   = bbox_entry_exit.y * ray.direction + camera.position;
    ray.span_distance  = bbox_entry_exit.y - bbox_entry_exit.x;
}
#if DISCARDING_ENABLED == 1
// Discarding variants reject an empty clip. Other diagnostics retain the volume interval.
else
{
    ray.span_distance = 0.0;
}
#endif
