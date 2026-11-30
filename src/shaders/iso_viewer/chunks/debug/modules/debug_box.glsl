// Display the full-volume interval relative to camera-to-volume distance bounds.

// entry distance
vec4 debug_box_entry_distance = to_color(map(box.min_entry_distance, box.max_exit_distance, box.entry_distance));

// exit distance
vec4 debug_box_exit_distance = to_color(map(box.min_entry_distance, box.max_exit_distance, box.exit_distance));

// span distance
vec4 debug_box_span_distance = to_color(map(0.0, box.max_span_distance, box.span_distance));

// entry position
vec4 debug_box_entry_position = to_color(map(box.min_position, box.max_position, box.entry_position));

// exit position
vec4 debug_box_exit_position = to_color(map(box.min_position, box.max_position, box.exit_position));


// PRINT DEBUG
switch (u_debug.option - 600)
{
    case 1: fragColor = debug_box_entry_distance;     break;
    case 2: fragColor = debug_box_exit_distance;      break;
    case 3: fragColor = debug_box_span_distance;      break;
    case 4: fragColor = debug_box_entry_position;     break;
    case 5: fragColor = debug_box_exit_position;      break;
    case 6: fragColor = to_color(map(box.min_position, box.max_position, box.min_position)); break;
    case 7: fragColor = to_color(map(box.min_position, box.max_position, box.max_position)); break;
    case 8: fragColor = to_color(map(box.min_entry_distance, box.max_exit_distance, box.min_entry_distance)); break;
    case 9: fragColor = to_color(map(box.min_entry_distance, box.max_exit_distance, box.max_exit_distance)); break;
    case 10: fragColor = to_color(box.max_span_distance / max(length(vec3(u_volume.dimensions)), 1.0)); break;
}
