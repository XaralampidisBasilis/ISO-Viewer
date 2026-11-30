
#include "../update_cubic"

// Test Bernstein coefficient signs before reconstructing the power basis.
cubic.bernstein_coeffs = cubic.residuals * cubic_bernstein;

// A surviving candidate still needs a sampled or monotone-interval crossing test.
if (sign_change(cubic.bernstein_coeffs))
{
    // Convert to the power basis expected by the root tests.
    cubic.coeffs = cubic.residuals * cubic_inv_vander;

    // check cubic intersection and sign crossings for degenerate cases
    #if INTERSECTION_TEST == 0
    cell.intersected = sign_change(cubic.residuals) || cubic_has_root(cubic.coeffs, 0.0, 1.0);

    #elif INTERSECTION_TEST == 1
    cell.intersected = sign_change(cubic.residuals) || cubic_has_root_sample(cubic.coeffs, 0.0, 1.0);
    #endif

    #if DEBUG_ENABLED == 1
    stats.num_intersection_tests += 1;
    #endif
}

#if DEBUG_ENABLED == 1 || RAY_CAPTURE == 1
else
{
    #if RAY_CAPTURE == 1
    capture_bernstein_rejected = true;
    #endif
    #if DEBUG_ENABLED == 1
    stats.num_bernstein_rejections += 1;
    #endif
}
#endif
