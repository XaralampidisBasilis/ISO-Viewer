# ISOViewer

**A WebGL2 research playground for Chebyshev empty-space skipping in GPU isosurface rendering.**

ISOViewer brings together two graphics papers to study how a ray can skip empty regions of a scalar volume and still find the first isosurface crossing under higher-order interpolation. The viewer is built for research, teaching, and academic curiosity. You can compare the algorithms, inspect individual rays, and measure the cost of rendering and preprocessing in the browser.

[Live demo](https://xaralampidisbasilis.github.io/ISO-Viewer/) · [Architecture and validation](ARCHITECTURE.md) · [Benchmark data](static/data/deakin-2020/README.md)

![ISOViewer rendering the detailed head-and-neck CTA at isovalue 0.350, with rendering controls and the patient orientation cube](static/images/isoviewer-cta.webp)

*The gallery uses the detailed head-and-neck CTA at 512 × 512 × 295 voxels.*

## Research foundations

| Paper | Role in ISOViewer |
| --- | --- |
| [Efficient ray casting of volumetric images using distance maps for empty space skipping](https://doi.org/10.1007/s41095-019-0155-y) · Lachlan J. Deakin and Mark A. Knackstedt, 2020 | Supplies the occupancy and Chebyshev distance-map approach. ISOViewer applies it to first-hit isosurface rays and exposes occupancy-only, isotropic, anisotropic, and extended skipping variants for comparison. |
| [Beyond Trilinear Interpolation: Higher Quality for Free](https://doi.org/10.1145/3306346.3323032) · Balázs Csébfalvi, 2019 | Supplies the higher-order reconstruction. ISOViewer uses trilinearly filtered second differences to evaluate Csébfalvi’s tricubic interpolant and extends the occupancy and skipping pipeline to account for it. |

### From trilinear to tricubic skipping

Empty-space skipping depends on proving that a block cannot contain the current isovalue. For trilinear interpolation, the cell corners bound the reconstructed values. Csébfalvi’s correction can produce extrema between corners, so ISOViewer computes conservative Bernstein bounds for the tricubic field. The selected interpolant’s bounds determine occupancy at the current isovalue, and the distance map tells the ray how far it can advance through empty blocks.

In **Cell roots** mode, the ray traverses candidate cells and searches for the earliest root in each cell segment. The residual along the ray is cubic for trilinear reconstruction and can be quintic for the tricubic reconstruction. An optional Bernstein test rejects cell segments whose residual cannot cross zero. TensorFlow.js prepares the maps, and a Three.js WebGL2 shader traverses and shades the surface. [Implementation details](ARCHITECTURE.md)

## Explore the methods

### Follow a single ray

Under **Controls → Ray inspection**, enable inspection, choose **Select ray**, and click the volume. Rotate the view to see the frozen ray from the side. The overlay marks skipped regions, tested cells, and the first hit. **Ray results** shows traversal counts and the intensity profile along that ray.

![A selected ray across the detailed CTA, with entry, hit, and exit markers, an intensity profile, and traversal counts](static/images/cta-ray-inspector.webp)

### See where rays do the most work

Under **Controls → Debug**, enable debug and choose **Counters → Texture fetches**. The heatmap shows instrumented volume, occupancy, and distance-map reads per pixel. Use the same camera and isovalue to see how those reads change when you switch the empty-space map. The panel also exposes individual fetch counts, intersection tests, root solves, and Bernstein rejections.

![Per-pixel texture-fetch heatmap on the detailed CTA, with the color scale set to 120](static/images/cta-texture-fetches.webp)

### Inspect surface geometry

Under **Controls → Shading → View**, choose **Normals** to see how surface orientation varies or **Curvature** to see where the surface bends. Both captures use the same camera and isovalue.

| Surface normals | Principal curvatures |
| :---: | :---: |
| ![Surface normal directions encoded as color on the detailed CTA](static/images/cta-surface-normals.webp) | ![Principal curvatures highlighting edges and fine structures on the detailed CTA](static/images/cta-surface-curvature.webp) |

## Run a comparison

1. Choose a volume under **File**. ISOViewer opens with the **Head & Neck CT** preview. Use **Preview / Detailed** to switch grids and **Rendering details** to see the grid in use.
2. Set the **Isovalue**, then choose the interpolation, ray traversal, and empty-space map under **Controls → Rendering**. To check for missed crossings, compare with the same interpolant and traversal with **Empty space skipping** and **Bounding box** disabled.
3. For timing, hold the dataset, rendered grid, camera, isovalue, and draw-buffer size fixed. **View → Camera sphere array** provides repeatable viewpoints. Turn off diagnostics, ray inspection, and wireframes before running **Controls → Benchmarks**. The panel reports GPU frame time separately from preprocessing time and peak TensorFlow.js texture memory.

### Bundled volumes

| Dataset | Preview grid | Detailed grid |
| --- | --- | --- |
| Head & Neck CT | 256 × 256 × 148 | 512 × 512 × 295 |
| King Snake CT | 256 × 256 × 198 | 512 × 512 × 397 |
| Stag Beetle CT | 256 × 256 × 152 | 512 × 512 × 304 |

King Snake and Stag Beetle are reduced-resolution copies of datasets evaluated by Deakin and Knackstedt. The table shows stored grids. ISOViewer can resample large volumes further to fit its voxel budget. [Dataset provenance](static/data/deakin-2020/README.md)

Use **File → Open volume…** to load a local scalar volume. Supported files include single-file NIfTI (`.nii`, `.nii.gz`), attached NRRD (`.nrrd`, raw or gzip), and embedded binary MetaImage (`.mha`, raw or zlib-compressed). Local files are processed in the browser.

## Detailed head-and-neck CTA benchmark

The benchmark used **Cell roots** on the detailed head-and-neck CTA at **512 × 512 × 295 voxels**, with isovalue **0.350** and a block size of **2 × 2 × 2 cells**. The **1920 × 1080** fullscreen viewport produced a **1632 × 918** draw buffer under the viewer’s pixel cap.

Each configuration ran at all **14 preset angles in the Camera sphere array**, in World space at 100% fit. At each angle, we measured the median GPU rendering time across 200 frames after 20 warm-up frames. Each table entry averages those 14 medians and is reported in **ms/frame**.

| Empty-space map | Trilinear, Bernstein off | Trilinear, Bernstein on | Tricubic, Bernstein off | Tricubic, Bernstein on |
| --- | ---: | ---: | ---: | ---: |
| No skipping | 5.558 | 4.755 | 6.966 | 5.533 |
| Occupancy | 1.384 | 1.340 | 1.525 | 1.444 |
| Isotropic distance | 0.797 | 0.734 | 0.912 | 0.831 |
| Anisotropic distance | 0.703 | **0.661** | 0.795 | **0.746** |
| Extended isotropic distance | 0.866 | 0.805 | 0.982 | 0.916 |
| Extended anisotropic distance | 0.750 | 0.715 | 0.806 | 0.809 |

Measured on an AMD Radeon RX 9060 XT (driver 32.0.32029.2010) using Chrome 158.0.8127.38, WebGL2, and ANGLE D3D11. Bounding-box clipping was enabled for every configuration, including **No skipping**. Timings cover GPU rendering and exclude preprocessing and browser presentation. [Per-view medians, camera poses, and run metadata](static/benchmarks/cta-head-neck-detail/results.json)

## Run locally

Use a browser with hardware-accelerated WebGL2.

```bash
npm ci
npm run dev
```

Open the address printed by Vite. Run `npm run build` to generate the GitHub Pages build in `docs/`.

## Related publication

Vasileios Lazaros Charalampidis, M. Louis Handoko, Eduard Ródenas-Alesinao, Folkert W. Asselbergs, Konstantinos Votis, Paschalis Bizopoulos, and Andreas Triantafyllidis. **High-Quality Analytic Isosurface Rendering for Web-Based Cardiac Imaging.** IEEE BIBE, 2025, pp. 63–70. [Published paper](https://doi.org/10.1109/BIBE66822.2025.00019) · [Open-access manuscript](https://discovery.ucl.ac.uk/id/eprint/10227221/)

## License

[MIT License](LICENSE.txt) for the application. [Benchmark data notices](static/data/deakin-2020/README.md)
