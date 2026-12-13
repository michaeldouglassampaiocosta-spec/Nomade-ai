# Third-party notices

The NÔMADE source is licensed under Apache-2.0. The following direct dependencies retain their own licenses; keep these notices when distributing builds that include them.

| Component | License |
|---|---|
| `@wllama/wllama` and its bundled WebAssembly runtime | MIT |
| `@mediapipe/face_detection`, its WebAssembly runtime, and included face-detection model | Apache-2.0 |
| React and React DOM | MIT |
| Three.js | MIT |
| `lucide-react` | ISC |
| `pdfjs-dist` | Apache-2.0 |
| `tesseract.js` and `tesseract.js-core` | Apache-2.0 |
| `@tesseract.js-data/por` Portuguese OCR data | MIT |
| Vite and `@vitejs/plugin-react` | MIT |
| TypeScript | Apache-2.0 |
| esbuild | MIT |

The resolved dependency tree and versions are recorded in `package-lock.json`. It also includes packages under BSD-2-Clause, BSD-3-Clause, ISC, Apache-2.0, and CC-BY-4.0. In particular, `caniuse-lite` is CC-BY-4.0; its data is used by the build toolchain, not as application content. Review each package's license and attribution notices when preparing a commercial distribution.

No language model is bundled. GGUF files and other files selected by users are governed by their respective owners' terms, not by the NÔMADE license.
