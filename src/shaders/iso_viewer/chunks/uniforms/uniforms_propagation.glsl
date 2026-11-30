// Per-ray budgets count block advances, cell tests, or advancing trace samples.
// A negative budget never reaches zero. The compile-time loop ceilings still apply.
struct PropagationLimits
{
    int blocks;
    int cells;
    int traces;
};

#if RAY_CAPTURE == 1
// Capture follows the full traversal independently of the viewport budgets.
const PropagationLimits u_propagation = PropagationLimits(-1, -1, -1);
#else
uniform PropagationLimits u_propagation;
#endif
