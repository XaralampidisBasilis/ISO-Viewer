// Build the grid-space ray from the interpolated camera-to-proxy vector.

// Normalize once so the ray parameter is a distance in voxel-grid units.
ray.direction = normalize(v_ray_direction);
ray.inv_direction = 1.0 / ray.direction;

// The step signs drive DDA. The octant indexes the signed distance maps.
ray.signs = ivec3(ssign(ray.direction));
ray.octant = compute_octant(ray.direction);

// The summed axis-plane crossing rate is the L1 norm of the unit direction.
// Its reciprocal is the reference spacing for fixed traces.
ray.spacing = 1.0 / sum(abs(ray.direction));
