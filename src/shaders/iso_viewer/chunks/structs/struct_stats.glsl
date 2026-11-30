#ifndef STRUCT_STATS
#define STRUCT_STATS

// Per-ray instrumentation. Fetch counters track instrumented texture lookups.
struct Stats
{
    int num_volume_fetches;
    int num_occupancy_fetches;
    int num_distance_fetches;
    int num_groups;
    int num_cells;
    int num_blocks;
    int num_traces;
    int num_intersection_tests;
    int num_root_solves;
    int num_bernstein_rejections;
};

Stats stats; // Global mutable struct

void set_stats()
{
    stats.num_groups  = 0;
    stats.num_blocks  = 0;
    stats.num_cells   = 0;
    stats.num_traces  = 0;
    stats.num_volume_fetches = 0;
    stats.num_occupancy_fetches = 0;
    stats.num_distance_fetches = 0;
    stats.num_intersection_tests  = 0;
    stats.num_root_solves = 0;
    stats.num_bernstein_rejections = 0;
}

#endif // STRUCT_STATS
