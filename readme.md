# ISOViewer

ISOViewer is a browser-based research viewer for **interactive GPU isosurface rendering**. Change the isovalue to explore scalar voxel data, then inspect the surface or follow a single ray through the volume.

[Live demo](https://xaralampidisbasilis.github.io/ISO-Viewer/) · [Research paper](https://doi.org/10.1109/BIBE66822.2025.00019) · [Architecture](ARCHITECTURE.md)

![ISOViewer showing the detailed head-and-neck CTA at isovalue 0.350, with rendering controls and the patient orientation cube](static/images/isoviewer-cta.webp)

*All screenshots show the detailed `CTA-Head-and-Neck.nii.gz` volume at 512 × 512 × 295 voxels.*

## Get started

1. Open ISOViewer in a browser with hardware-accelerated WebGL2. It starts with a 10.8 MiB CTA preview. Choose **Detailed** under **File** for the full-resolution CTA.
2. With the default **Trackball** controls, drag to rotate, scroll or pinch to zoom, and right-drag to pan. Choose **View → Fly** for first-person navigation. Use **Fit** to frame the volume and **Reset** to restore its opening angle.
3. Move the **Isovalue** slider or enter a normalized value from 0 to 1. **Controls → Rendering** selects the interpolation, ray traversal, and empty-space skipping settings.
4. Choose a benchmark under **File** or use **File → Open volume…** to load a local file. Local files are processed in the browser.

Use **View → Fly** for keyboard navigation, or click a face on the orientation cube to align the camera when patient orientation is available. The **Capture PNG** button exports the viewport. **Rendering details** shows the voxel grid, block grid, and draw-buffer size.

## Inspect the rendering

### Surface normals and curvature

Under **Controls → Shading → View**, choose **Normals** to color the surface by orientation or **Curvature** to highlight how it bends. The two captures use the same camera and isovalue.

| Surface normals | Principal curvatures |
| :---: | :---: |
| ![Surface normal directions encoded as color on the detailed CTA](static/images/cta-surface-normals.webp) | ![Principal curvatures highlighting the detailed CTA’s edges and fine structures](static/images/cta-surface-curvature.webp) |

### Ray inspection

Open **Controls → Ray inspection**, enable inspection, then choose **Select ray** and click a point in the viewport. Rotate the view to see the frozen ray from the side. The overlay marks skipped regions, tested cells, and the first hit. **Ray results** shows traversal counts and the sampled intensity profile.

![A selected ray across the detailed CTA, with entry, hit, and exit markers, a shaded intensity profile, and traversal counts](static/images/cta-ray-inspector.webp)

### Texture-fetch diagnostics

Open **Controls → Debug**, enable debug, and choose **Counters → Texture fetches**. The heatmap totals instrumented volume, occupancy, and distance-map reads per pixel. The individual counters, intersection tests, root solves, and Bernstein rejections are available in the same panel. Edit the legend maximum to bring out differences across the image.

![Debug view of per-pixel texture fetches on the detailed CTA, with the color scale set to 120](static/images/cta-texture-fetches.webp)

## Volumes and benchmarks

| Local format | Supported files |
| --- | --- |
| **NIfTI** | Single-file scalar volumes, `.nii` or `.nii.gz` |
| **NRRD** | Attached scalar volumes with raw or gzip encoding, `.nrrd` |
| **MetaImage** | Embedded binary scalar volumes with raw or zlib-compressed data, `.mha` |

Choose a benchmark under **File**, then use the shared **Preview / Detailed** control. The selected detail level carries over when you switch benchmarks. The table shows the stored grids.

| Benchmark | Preview grid | Detailed grid |
| --- | --- | --- |
| Head & Neck CT | 256 × 256 × 148 | 512 × 512 × 295 |
| King Snake CT | 256 × 256 × 198 | 512 × 512 × 397 |
| Stag Beetle CT | 256 × 256 × 152 | 512 × 512 × 304 |

ISOViewer may resample the detailed king snake and stag beetle to fit its voxel budget. **Rendering details** shows the grid actually rendered. [Dataset provenance](static/data/deakin-2020/README.md)

Use **View → Camera benchmarks** for repeatable viewpoints. **Controls → Benchmarks** measures GPU frame time and reports preprocessing time and peak TensorFlow.js texture memory. For comparisons, keep the dataset, isovalue, camera, and draw-buffer size fixed. Turn off diagnostics, ray inspection, and wireframes before timing the surface.

## How it works

TensorFlow.js prepares interpolation features and conservative intensity bounds for blocks of cells. A WebGL2 fragment shader uses distance maps to skip empty regions and can reject cell segments using Bernstein bounds. The cell-roots mode solves for the nearest crossing and shades it directly from the voxel field. Three.js manages the scene and camera. [Architecture and validation guide](ARCHITECTURE.md)

## Run locally

```bash
npm ci
npm run dev
```

Open the address printed by Vite. Run `npm run build` to generate the GitHub Pages site in `docs/`.

## Publication

**High-Quality Analytic Isosurface Rendering for Web-Based Cardiac Imaging**

Vasileios Lazaros Charalampidis, M. Louis Handoko, Eduard Ródenas-Alesinao, Folkert W. Asselbergs, Konstantinos Votis, Paschalis Bizopoulos, and Andreas Triantafyllidis. IEEE BIBE 2025, pp. 63–70.

[Published paper](https://doi.org/10.1109/BIBE66822.2025.00019) · [Open-access manuscript](https://discovery.ucl.ac.uk/id/eprint/10227221/)

## License

[MIT License](LICENSE.txt) for the application. [Benchmark data notices](static/data/deakin-2020/README.md)
