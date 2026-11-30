// Select the gradient and Hessian used for shading. Analytic mode follows the
// active interpolant. The Sobel and spline modes estimate filtered derivatives.

#if GRADIENTS_METHOD == 0
#if INTERPOLATION_METHOD == 0
#include "./compute_gradient/compute_gradient_trilinear_analytic"

#elif INTERPOLATION_METHOD == 1
#include "./compute_gradient/compute_gradient_tricubic_analytic"
#endif

#elif GRADIENTS_METHOD == 1
#include "./compute_gradient/compute_gradient_trilinear_sobel"

#elif GRADIENTS_METHOD == 2
#include "./compute_gradient/compute_gradient_triquadratic_bspline"

#elif GRADIENTS_METHOD == 3
#include "./compute_gradient/compute_gradient_tricubic_bspline"
#endif
