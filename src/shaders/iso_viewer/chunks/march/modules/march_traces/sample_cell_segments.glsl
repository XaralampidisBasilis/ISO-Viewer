// Walk cells from cell_entry up to trace_end in grid-space ray distance.
// The caller owns both budgets and the trace seed so they carry across candidate blocks.
vec3 cell_far_distances = cellCoordsToFarDistances(cell_coords);
vec3 cell_step_distances = abs(ray.inv_direction);

#if SKIPPING_ENABLED == 1
for (int j = 0; j < MAX_CELLS_IN_BLOCK PROPAGATION_CONDITION(max_cells) PROPAGATION_CONDITION(max_traces); j++)
#else
for (int j = 0; j < MAX_CELLS PROPAGATION_CONDITION(max_cells) PROPAGATION_CONDITION(max_traces); j++)
#endif
{
    ivec3 exit_step;
    float cell_exit = intersectCellFarDistances(cell_coords, cell_far_distances, exit_step);
    // Clip the sampling interval at the caller's limit. The DDA still advances on cell faces.
    float cell_end = min(cell_exit, trace_end);
    if (cell_end > cell_entry)
    {
        PROPAGATION_ONLY(--max_cells;)
        #if RAY_CAPTURE == 1
        captureCandidateCell(cell_coords, cell_entry, cell_end, false);
        #endif
        #if DEBUG_ENABLED == 1
        stats.num_cells += 1;
        #endif

        // A shared endpoint already has a residual. A gap starts a fresh sign bracket.
        if (!trace_seeded || trace.distance != cell_entry)
        {
            trace.distance = cell_entry;
            trace.position = camera.position + ray.direction * trace.distance;
            #include "./sample_trace_seed"
            trace_seeded = true;
        }

        float step_distance = (cell_end - cell_entry) / float(TRACE_STEPS_PER_CELL);
        for (int i = 1; i <= TRACE_STEPS_PER_CELL PROPAGATION_CONDITION(max_traces); i++)
        {
            // Use the exact exit distance so the next cell can reuse this sample.
            float sample_distance = i == TRACE_STEPS_PER_CELL ? cell_end :
                min(cell_entry + float(i) * step_distance, cell_end);
            // Rounded duplicates give a zero-width bracket and consume no trace budget.
            if (sample_distance <= trace.distance) continue;

            PROPAGATION_ONLY(--max_traces;)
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
