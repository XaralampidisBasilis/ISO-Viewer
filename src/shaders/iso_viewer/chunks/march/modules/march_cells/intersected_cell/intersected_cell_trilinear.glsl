
#include "../update_cubic"

// Recover the cubic in normalized cell distance from its four residual samples.
cubic.coeffs = cubic.residuals * cubic_inv_vander;

// The existing samples can supply a crossing before the polynomial test runs.
#if INTERSECTION_TEST == 0
cell.intersected = sign_change(cubic.residuals) || cubic_has_root(cubic.coeffs, 0.0, 1.0);

#elif INTERSECTION_TEST == 1
cell.intersected = sign_change(cubic.residuals) || cubic_has_root_sample(cubic.coeffs, 0.0, 1.0);
#endif

// Count the intersection test.
#if DEBUG_ENABLED == 1
stats.num_intersection_tests += 1;
#endif
