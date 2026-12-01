# ISOViewer

**Fast isosurface rendering in your web browser.**

How much of a volume do we actually need to examine to render an isosurface?

ISOViewer is an interactive implementation of GPU isosurface rendering techniques using Chebyshev distance maps, higher-order interpolation, and polynomial root finding. You can compare different rendering algorithms, examine individual rays, and explore the geometry of the reconstructed surfaces.

If you are interested in volume rendering, give it a try!

[**Live Demo**](https://xaralampidisbasilis.github.io/ISO-Viewer/) · [Implementation](ARCHITECTURE.md) · [Datasets](static/data/deakin-2020/README.md) · [Related Paper](https://doi.org/10.1109/BIBE66822.2025.00019)

![Isosurface rendering of a head-and-neck CT angiogram](static/images/isoviewer-cta.webp)

*Head & Neck CTA, 512 × 512 × 295 voxels, at an isovalue of 0.350.*

## Rendering Methods

The renderer combines three ideas from computer graphics research: Chebyshev distance maps for skipping empty regions, higher-order interpolation for reconstructing the scalar field, and polynomial root finding for locating surface intersections.

- **Reconstruction:** trilinear and tricubic interpolation.
- **Empty-space skipping:** occupancy maps, isotropic and anisotropic distance maps, and their extended variants.
- **Intersection:** cell-wise polynomial root finding with optional Bernstein rejection.
- **Shading:** surface shading, normal directions, and principal curvatures.

All rendering is performed on the GPU using WebGL2 and Three.js. TensorFlow.js is used for GPU preprocessing.

### How do we skip empty space with higher-order interpolation?

With trilinear interpolation, the minimum and maximum values at the corners of a cell bound the scalar field inside it. If the isovalue is outside this range, the entire cell can be skipped. This is not necessarily true for higher-order interpolation, where extrema can occur between the corners.

ISOViewer uses Bernstein polynomial bounds to conservatively estimate the range of Csébfalvi's tricubic interpolant within each cell. These bounds are used to construct isovalue-dependent block occupancy and Chebyshev distance maps.

Once a ray reaches a candidate cell, the **Cell roots** method searches for the first intersection by solving a polynomial of degree at most three for trilinear interpolation, or five for the tricubic interpolant used here. A Bernstein sign test can identify segments with no roots and avoid unnecessary root finding.

### How do we find the roots?

The polynomial solver follows [Cem Yuksel's method](https://www.cemyuksel.com/research/polynomials/), which uses the roots of a polynomial's derivative to identify monotonic intervals and combines Newton iterations with bisection to find real roots robustly. The GPU implementation is adapted from [Ray Tracing Spherical Harmonics Glyphs](https://momentsingraphics.de/VMV2023.html) by Christoph Peters and colleagues.

[Implementation details and validation](ARCHITECTURE.md)

## Performance

How much faster is rendering with empty-space skipping? The following results were obtained using a head-and-neck CTA volume of **512 × 512 × 295 voxels** and a drawing buffer of **1632 × 918 pixels**.

| | Trilinear | Tricubic |
| :--- | ---: | ---: |
| No skipping | 4.755 ms | 5.533 ms |
| Anisotropic distance maps | **0.661 ms** | **0.746 ms** |
| Speedup | **7.19×** | **7.42×** |

*Average of the median GPU rendering times at 14 camera viewpoints on an AMD Radeon RX 9060 XT. Bernstein rejection and bounding-box clipping are enabled in both cases.*

Interestingly, with anisotropic distance maps and Bernstein rejection enabled, the tricubic interpolant takes only about **13% longer to render** than the trilinear interpolant in this experiment. Preprocessing costs are not included in these timings.

<details>
<summary>Complete results and experimental setup</summary>

### GPU rendering time (ms/frame)

| Empty-space map | Trilinear | Trilinear + Bernstein | Tricubic | Tricubic + Bernstein |
| --- | ---: | ---: | ---: | ---: |
| No skipping | 5.558 | 4.755 | 6.966 | 5.533 |
| Occupancy | 1.384 | 1.340 | 1.525 | 1.444 |
| Isotropic | 0.797 | 0.734 | 0.912 | 0.831 |
| Anisotropic | 0.703 | **0.661** | 0.795 | **0.746** |
| Extended isotropic | 0.866 | 0.805 | 0.982 | 0.916 |
| Extended anisotropic | 0.750 | 0.715 | 0.806 | 0.809 |

### Experimental setup

| Parameter | Value |
| --- | --- |
| Volume | Head & Neck CTA, 512 × 512 × 295 voxels |
| Isovalue | 0.350 |
| Block size | 2 × 2 × 2 cells |
| Ray traversal | Cell roots |
| Viewport / drawing buffer | 1920 × 1080 / 1632 × 918 |
| GPU | AMD Radeon RX 9060 XT |
| Driver | 32.0.32029.2010 |
| Browser | Chrome 158.0.8127.38 |
| Graphics API | WebGL2 / ANGLE D3D11 |

Each configuration was evaluated at all 14 preset camera viewpoints (World space, 100% fit), using 20 warm-up frames followed by 200 measured frames per viewpoint. The reported times are the arithmetic mean of the per-view medians. Bounding-box clipping was enabled for every configuration, including the no-skipping baseline. Timings exclude preprocessing and browser presentation.

[Raw results, camera poses, and run metadata](static/benchmarks/cta-head-neck-detail/results.json)

</details>

## Explore the Renderer

### What happens along a ray?

Select any ray to see the regions it skips, the cells it examines, and where it first intersects the isosurface. You can also examine the scalar intensity profile along the ray and rotate the camera to see the traversal from the side.

![Ray traversal, first intersection, and scalar intensity profile](static/images/cta-ray-inspector.webp)

*Controls → Ray inspection → Select ray.*

### Where does the GPU spend its work?

The debug views show how much work is performed for each pixel, including texture fetches, intersection tests, polynomial root solves, and Bernstein rejections. Try switching between distance maps to see how the distribution of work changes.

![Per-pixel texture-fetch counts](static/images/cta-texture-fetches.webp)

*Texture-fetch counts visualized with a color scale of 120. Controls → Debug → Counters.*

### What does the surface geometry look like?

Apart from regular surface shading, you can visualize the normal directions and principal curvatures of the reconstructed implicit surface.

| Surface normals | Principal curvatures |
| :---: | :---: |
| ![Surface normals](static/images/cta-surface-normals.webp) | ![Principal curvatures](static/images/cta-surface-curvature.webp) |

*Both images use the same camera and isovalue. Controls → Shading → View.*

### Try your own experiments

Use **Controls → Rendering** to change the reconstruction, traversal, and empty-space skipping methods. To check for missed intersections, compare against the same reconstruction and traversal with empty-space skipping and bounding-box clipping disabled.

For performance experiments, keep the volume, rendered grid, camera, isovalue, and drawing-buffer size fixed. Disable diagnostic views, ray inspection, and wireframes. The **Camera sphere array** under **View** provides repeatable camera poses, and **Controls → Benchmarks** reports GPU rendering time, preprocessing time, and peak TensorFlow.js texture memory separately.

## Volume Data

The application includes three CT volumes at two resolutions.

| Dataset | Preview | Detailed |
| --- | --- | --- |
| Head & Neck CT | 256 × 256 × 148 | 512 × 512 × 295 |
| King Snake CT | 256 × 256 × 198 | 512 × 512 × 397 |
| Stag Beetle CT | 256 × 256 × 152 | 512 × 512 × 304 |

King Snake and Stag Beetle are reduced-resolution copies of datasets used in the distance-map paper by Deakin and Knackstedt. The table shows stored dimensions; the actual rendering grid may be smaller depending on the voxel budget.

You can also load your own scalar volume using **File → Open volume…**. Supported formats are NIfTI (`.nii`, `.nii.gz`), attached NRRD (`.nrrd`, raw or gzip), and embedded binary MetaImage (`.mha`, raw or zlib). Local files are processed in the browser.

[Dataset sources and attribution](static/data/deakin-2020/README.md)

## Source Code

To run the application locally, use a browser with hardware-accelerated WebGL2 support.

```bash
git clone https://github.com/XaralampidisBasilis/ISO-Viewer.git
cd ISO-Viewer
npm ci
npm run dev
```

Open the address printed by Vite. Use `npm run build` to generate the GitHub Pages build in `docs/`.

## References

**Efficient ray casting of volumetric images using distance maps for empty space skipping.**  
Lachlan J. Deakin and Mark A. Knackstedt, 2020.  
[Paper](https://doi.org/10.1007/s41095-019-0155-y)

**Beyond Trilinear Interpolation: Higher Quality for Free.**  
Balázs Csébfalvi, 2019.  
[Paper](https://doi.org/10.1145/3306346.3323032)

**A Fast & Robust Solution for Cubic & Higher-Order Polynomials.**  
Cem Yuksel, ACM SIGGRAPH 2022 Talks.  
[Paper](https://doi.org/10.1145/3532836.3536266) · [Full HPG paper](https://doi.org/10.1145/3543865) · [Project page](https://www.cemyuksel.com/research/polynomials/)

**Ray Tracing Spherical Harmonics Glyphs.**  
Christoph Peters, Tark Patel, Will Usher, and Chris R. Johnson, VMV 2023.  
[Paper](https://doi.org/10.2312/vmv.20231223) · [Project page and GLSL code](https://momentsingraphics.de/VMV2023.html)

### Related Publication

**High-Quality Analytic Isosurface Rendering for Web-Based Cardiac Imaging.**  
Vasileios Lazaros Charalampidis, M. Louis Handoko, Eduard Ródenas-Alesinao, Folkert W. Asselbergs, Konstantinos Votis, Paschalis Bizopoulos, and Andreas Triantafyllidis.  
IEEE BIBE, 2025, pp. 63–70.  
[Paper](https://doi.org/10.1109/BIBE66822.2025.00019) · [Open-access manuscript](https://discovery.ucl.ac.uk/id/eprint/10227221/)

## License

[MIT License](LICENSE.txt) · [Dataset notices](static/data/deakin-2020/README.md)
