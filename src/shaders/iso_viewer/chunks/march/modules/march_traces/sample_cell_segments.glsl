vec3 cell_far_distances = cellCoordsToFarDistances(cell_coords);
vec3 cell_step_distances = abs(ray.inv_direction);

#if SKIPPING_ENABLED == 1
for (int j = 0; j < MAX_CELLS_IN_BLOCK && max_traces != 0; j++)
#else
for (int j = 0; j < MAX_CELLS && max_traces != 0; j++)
#endif
{
    ivec3 exit_step;
    float cell_exit = intersectCellFarDistances(cell_coords, cell_far_distances, exit_step);
    float cell_end = min(cell_exit, trace_end);
    if (cell_end > cell_entry)
    {
        #if RAY_CAPTURE == 1
        captureCandidateCell(cell_coords, cell_entry, cell_end);
        #endif
        #if DEBUG_ENABLED == 1
        stats.num_cells += 1;
        #endif

        // Keep the shared endpoint of touching cells and reseed after a skip.
        if (!trace_seeded || trace.distance != cell_entry)
        {
            trace.distance = cell_entry;
            trace.position = camera.position + ray.direction * trace.distance;
            #include "./sample_trace_seed"
            trace_seeded = true;
        }

        float step_distance = (cell_end - cell_entry) / float(TRACE_STEPS_PER_CELL);
        for (int i = 1; i <= TRACE_STEPS_PER_CELL && max_traces != 0; i++)
        {
            float sample_distance = i == TRACE_STEPS_PER_CELL ? cell_end :
                min(cell_entry + float(i) * step_distance, cell_end);
            // Short segments can have fewer than five distinct float distances.
            if (sample_distance <= trace.distance) continue;

            --max_traces;
            trace.prev_distance = trace.distance;
            trace.distance = sample_distance;
            trace.position = camera.position + ray.direction * trace.distance;
            #include "./intersected_trace"

            if (trace.intersected) break;
        }
    }

    if (trace.intersected || cell_exit >= trace_end) break;
    cell_coords += exit_step * ray.signs;
    cell_far_distances = advanceCellFarDistances(cell_far_distances, cell_step_distances, cell_exit, exit_step);
    cell_entry = max(cell_entry, cell_exit);
}
