# Local style review

StyleGuard 0.4 provides a six-view comparison, prompt retrieval and an optional supervised classifier for each asset category. The supplied reference image defines the intended direction. It cannot establish the distribution of acceptable and unacceptable styles across designs. Human review remains required.

## Start

Run these commands inside `styleguard`. The optional installer uses uv with Python 3.12 when available. Otherwise set `PYTHON` to a Python 3.12 executable with venv support. Setup needs curl and network access. Inference runs on CPU locally.

```sh
npm ci
npx playwright install chromium
npm run setup:vision
npm run build
npm run dev
```

Open [StyleGuard](http://127.0.0.1:5180/), select the reference preset, then choose **Analyze style**. Click an isolated thumbnail to select a camera. Compare the submitted material with neutral geometry. Click the images to save them. Open **Record a human review** to save a labeled bundle. **Export JSON** saves the validation report separately. Rerun style analysis after selecting another preset or rerunning motion checks.

The CLI automatically renders when given `--style`. Each report directory contains twelve standard PNGs and, on successful analysis, twelve isolated PNGs. Use both switches for combined motion and visual evidence.

```sh
./bin.mjs validate fixtures/valid/crew.glb --style --report reports/style
./bin.mjs validate fixtures/motion/strand.vrm --style --motion --report reports/combined
npm run test:vision
npm test
npm run test:browser
```

An explicit style request with unavailable inference exits 2 and records skipped analysis. Technical errors block rendering. Static and motion checks run without the vision environment. The Vite development and preview servers support the local inference endpoint. A static deployment of dist alone has no Python runtime.

## Reading the evidence

The model inputs use the submitted asset alone in the neutral pose, excluding the canonical body, UI overlays and other garments. Standard character previews retain their usual context. Style inputs reuse the cameras and lighting. Transparent renders retain the submitted materials in Production and a neutral double-sided material in Geometry. The dashboard and CLI verify all twelve SHA-256 hashes, mode order, asset, preset and category before attaching findings.

| Signal | Interpretation |
|---|---|
| CLIP nearest text | Each production view retrieves the closest of four category-specific descriptions. The counts indicate views. A smooth white top can match different prompts at different angles. A match cannot determine a physical material or artistic acceptance. |
| DINOv2 inspection view | The view furthest from the mean normalized feature vector may reveal a different silhouette or construction. Inspect the angle without penalizing asymmetry. |
| Silhouette fill | Percentage of the tight geometry bounds covered by occupied pixels. Open designs and fragmented parts naturally vary. |
| Fine detail | Percentage of shared interior pixels whose luminance differs from the four-neighbor average by at least 6 on a scale of 255. Compare neutral and production values to investigate texture, material and shading changes. |
| Tonal range and highlights | Difference between the 95th and 5th luminance percentiles and the percentage of visible pixels at or above 245. Lighting and palette affect both. |
| Category classifier | A threshold selected on a separate calibration split yields an advisory suggestion. The nearest labeled examples are referenced by hash. Held-out balanced accuracy describes the evaluation corpus. |

The [policy](../standards/visual.standard.json) contains the prompts, subjects and initial quality gates. These measurements and text prompts guide inspection. StyleGuard provides no asset probability, numerical art grade or automated publication approval. The review cues use measured features and CLIP retrieval. They do not use a generative captioning service. Inspect shape, material and construction against the [art rubric](../standards/ART_DIRECTION.md). Preserve creative freedom in garment design, color, hairstyle, length, skin tone and identity.

## Build the reviewed library

1. Collect independently reviewed examples with verified category, contributor, license and provenance. Include diverse correct designs, visually similar counterexamples, photorealistic shading, over-simplification, uncontrolled texture detail, poor construction and original silhouettes. Include same-shape alternatives within one split. Keep the test designs unseen during training and selection.
2. Record the human decision, rationale, reviewer, stable design family and split. Exclude ambiguous examples. Audit labels independently of the model prompts to reduce bias. The downloaded review contains isolated PNGs and metadata. It grants no approval and never enters training automatically.
3. Maintainers should open and verify the record, including the declared contributor and a fresh render of the source. Place trusted files under `reference-assets/approved/<category>/*.review.json` or `reference-assets/rejected/<category>/*.review.json`. Keep the same contributor and family in one split. Keep a single copy of each asset. A file extension or reviewer name cannot authenticate a label.
4. Run `npm run train:vision -- upper-clothing` for that category. The command verifies view order and hashes and recomputes embeddings locally. It rejects category mixing, repeated assets, copied renders and contributor or family leakage. Curators must also check near duplicates and aliases manually.

The initial minimum is 6 distinct design families **per label** for training, 3 per label for calibration and 3 per label for testing. That is at least 24 examples per category. This is a starting policy for evaluation. Larger, diverse held-out sets are needed for production decisions.

The classifier fits a regularized linear model to pooled normalized CLIP and DINOv2 embeddings. Calibration selects a decision threshold using balanced accuracy. Calibration and held-out testing must each reach 75% balanced accuracy and 66% recall in each class. The report includes the test confusion counts. Keep a fresh independent test split when adjusting thresholds. These checks cannot establish fairness, and the embeddings may encode color or identity.

Only a successful run replaces the category model in `optional/vision/calibrated`. A failed candidate leaves previously installed models intact. Known asset hashes and exact repeated views abstain. A model with a different pipeline fingerprint is unusable. Human approval remains a separate signed step.

## Model sources

[Quantized CLIP ViT-B/32](https://huggingface.co/Xenova/clip-vit-base-patch32) supplies the vision and text encoders and tokenizer. [Quantized DINOv2 Small](https://huggingface.co/Xenova/dinov2-small) supplies the second vision encoder. The [installer](../optional/vision/models.py) pins the source revisions and verifies each SHA-256 digest before use. Model data totals about 180 MB and stays outside version control. Evaluate the source licenses before redistributing weights.
