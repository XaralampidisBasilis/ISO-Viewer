// Build and test the residual polynomial on the current cell interval.
// Compile-time selection chooses the interpolant and the optional Bernstein screen.

#if INTERPOLATION_METHOD == 0
#if BERNSTEIN_ENABLED == 1
#include "./intersected_cell/intersected_cell_trilinear_bernstein"
#else
#include "./intersected_cell/intersected_cell_trilinear"
#endif

#elif INTERPOLATION_METHOD == 1
#if BERNSTEIN_ENABLED == 1
#include "./intersected_cell/intersected_cell_tricubic_bernstein"
#else
#include "./intersected_cell/intersected_cell_tricubic"
#endif
#endif




