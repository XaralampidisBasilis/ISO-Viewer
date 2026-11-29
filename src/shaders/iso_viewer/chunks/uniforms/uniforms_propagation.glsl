// A negative budget never reaches zero as steps are consumed.
struct PropagationLimits
{
    int blocks;
    int cells;
    int traces;
};

#if RAY_CAPTURE == 1
const PropagationLimits u_propagation = PropagationLimits(-1, -1, -1);
#else
uniform PropagationLimits u_propagation;
#endif
