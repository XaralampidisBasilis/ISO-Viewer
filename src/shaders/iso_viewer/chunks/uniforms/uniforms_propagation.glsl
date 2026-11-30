// Per-ray budgets count groups, block advances, cell tests, or advancing trace samples.
// A negative budget never reaches zero. The compile-time loop ceilings still apply.
#if defined(PROPAGATION_ENABLED) && PROPAGATION_ENABLED == 1 && RAY_CAPTURE == 0
struct PropagationLimits
{
    int groups;
    int blocks;
    int cells;
    int traces;
};

uniform PropagationLimits u_propagation;

#define PROPAGATION_ONLY(statement) statement
#define PROPAGATION_CONDITION(counter) && (counter) != 0
#else
#define PROPAGATION_ONLY(statement)
#define PROPAGATION_CONDITION(counter)
#endif
