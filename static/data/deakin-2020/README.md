# Stag beetle and king snake volumes

These are reduced-resolution copies of two datasets evaluated by Deakin and Knackstedt. In ISOViewer, choose **File → Open volume…** and select an NRRD below. Use the 256-wide copies to render the file's full grid within the viewer's default local-volume budget. The viewer can resample the 512-wide copies further during import. [Paper, Table 1](https://d-nb.info/1212328132/34#page=7)

| File | Voxel grid | Sample type |
| --- | --- | --- |
| [Stag beetle 256](stag-beetle-256.nrrd) | 256 × 256 × 152 | Unsigned 16-bit |
| [Stag beetle 512](stag-beetle-512.nrrd) | 512 × 512 × 304 | Unsigned 16-bit |
| [King snake 256](kingsnake-256.nrrd) | 256 × 256 × 198 | Unsigned 8-bit |
| [King snake 512](kingsnake-512.nrrd) | 512 × 512 × 397 | Unsigned 8-bit |

The **stag beetle** copies use weighted voxel averages of the 832 × 832 × 494 DAT grid, rounded to the source sample type. Nominal isotropic source spacing of 1 mm preserves the proportions of the published grid. Credit to Eduard Gröller, Georg Glaeser, and Johannes Kastner. [TU Wien dataset](https://www.cg.tuwien.ac.at/research/publications/2005/dataset-stagbeetle/)

The **king snake** files retain the stored voxel values and spacing of OME-Zarr scales 2 and 1, respectively. Credit to DigiMorph.org, the University of Texas High-Resolution X-ray CT Facility, and NSF grant IIS-9874781. [OME-Zarr Open SciVis dataset](https://github.com/InsightSoftwareConsortium/OMEZarrOpenSciVisDatasets#kingsnake)
