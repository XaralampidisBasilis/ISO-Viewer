// The float readback layout is shared with RayInspectionCapture.js.
// Columns 0 and 1 are headers. The remaining columns carry one event each.
int column = int(gl_FragCoord.x);
int row = int(gl_FragCoord.y);
if (column == 0)
{
    // The hit flag is -1 for an empty ray interval, 0 for a miss, and 1 for a hit.
    if (row == 0) fragColor = vec4(camera.position, ray.start_distance);
    else if (row == 1) fragColor = vec4(ray.direction, ray.end_distance);
    else if (row == 2) fragColor = vec4(hit.position, ray.span_distance <= 0.0 ? -1.0 : float(!hit.discarded));
    else fragColor = vec4(box.entry_distance, box.exit_distance, hit.distance, 1.0);
}
else if (column == 1)
{
    // Row 0 counts traversal events. Row 1 counts fetches and root refinements.
    if (row == 0) fragColor = vec4(float(capture_count), float(stats.num_cells), float(stats.num_traces), float(stats.num_blocks));
    else if (row == 1) fragColor = vec4(float(stats.num_volume_fetches), float(stats.num_occupancy_fetches), float(stats.num_distance_fetches), float(stats.num_root_solves));
    else if (row == 2)
    {
        // Capture the occupied-box interval for the overlay even when clipping is off.
        #if BBOX_ENABLED == 1
        vec2 bounds = bbox_entry_exit;
        #else
        vec2 bounds = max(intersect_box(u_bbox.min_position, u_bbox.max_position, camera.position, ray.inv_direction), 0.0);
        #endif
        bool intersects = u_bbox.occupied && bounds.x < bounds.y;
        fragColor = vec4(bounds, float(intersects), 0.0);
    }
    // Row 3 holds the counts needed to split block and cell visits by outcome.
    else fragColor = vec4(float(capture_empty_block_visits), float(stats.num_bernstein_rejections), 0.0, 0.0);
}
else
{
    // Intervals use three rows. Point events write position and distance into the first two.
    if (row == 0) fragColor = capture_min;
    else if (row == 1) fragColor = capture_max;
    else if (row == 2) fragColor = capture_exit;
    else fragColor = vec4(0.0);
}
