// The previous exit supplies both the feature vector and residual at t = 0.
quintic.features[0] = quintic.features[3];

// Along this cell segment, four samples determine the cubic in each packed feature channel.
// The remaining three samples include t = 1 so the next cell can reuse it.
#pragma unroll
for (int i = 1; i < 4; i++) 
{
    vec3 position = mix(cell.entry_position, cell.exit_position, sampling_points[i]);

    quintic.features[i] = tricubic_features(position);
    quintic.biases[i-1] = tricubic_bias(position);
}

// Keep the entries that pair each feature sample with the quadratic bias at the same t.
mat4x3 residuals = transpose(quintic.biases) * quintic.features - u_volume.isovalue;

quintic.residuals = vec4(quintic.residuals[3], residuals[1][0], residuals[2][1], residuals[3][2]);
