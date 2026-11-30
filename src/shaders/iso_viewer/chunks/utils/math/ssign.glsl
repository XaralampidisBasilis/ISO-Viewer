#ifndef SSIGN
#define SSIGN

// Binary sign for axis steps and octants. Zero maps to +1.
float ssign(float v) { return step(0.0, v) * 2.0 - 1.0; }
vec2  ssign(vec2  v) { return step(0.0, v) * 2.0 - 1.0; }
vec3  ssign(vec3  v) { return step(0.0, v) * 2.0 - 1.0; }
vec4  ssign(vec4  v) { return step(0.0, v) * 2.0 - 1.0; }

#endif // SSIGN