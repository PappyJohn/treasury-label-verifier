# TTB Alcohol Label Verification Prototype

AI-assisted prototype for reviewing alcohol beverage label text against expected application fields. The app is designed as a standalone proof of concept for routine TTB-style checks such as brand name, class/type, alcohol content, net contents, bottler/producer, country of origin, and the mandatory government warning.

## Live Prototype

Deployment URL: https://treasury-label-verifier.vercel.app/

## What It Does

- Accepts either pasted label text or uploaded label images; both are not required.
- Runs client-side OCR on image uploads using bundled Tesseract.js assets served from this app.
- Supports large batch image upload with a paginated review queue designed to stay usable for hundreds or thousands of labels.
- Simulates secure internal application lookup with sample records, so expected fields can be loaded without manual data entry.
- Supports batch application review by assigning each queued label to its own application record; filenames can auto-match known application hints, and reviewers can change the selected label's application manually.
- Includes single-label and batch-label sample loaders to demonstrate one application review or multiple application reviews in one queue.
- Models additional TTB F 5100.31-style fields such as serial number, source of product, permit number, product type, formula reference, and application type.
- Shows prior public COLA registry-style references separately from the pending application record.
- Lets the reviewer select distilled spirits, wine, or malt beverage context.
- Compares extracted label text against expected application fields.
- Uses tolerant matching for capitalization and punctuation differences, such as `STONE'S THROW` vs. `Stone's Throw`.
- Normalizes alcohol content, including proof-to-ABV equivalence.
- Normalizes volume units such as mL, L, cL, and fluid ounces.
- Checks for the standard government warning, fails a non-uppercase `GOVERNMENT WARNING:` header, and flags partial warning language for agent review.
- Shows TTB context notes for beverage-specific review issues that should remain manual, such as warning statement type size and same-field-of-vision review.
- Produces pass, review, and fail results with confidence estimates and reviewer-facing explanations.
- Uses larger click targets, visible focus states, an obvious Auto/Light/Dark view control, and high-contrast/forced-colors support for accessibility.
- Uses a visual palette based on current TTB.gov colors, including federal blue, TTB navy, cyan accents, neutral grays, and USWDS-style status colors.

## Setup

```bash
npm install
npm run dev
```

Open:

```text
http://127.0.0.1:5173
```

## Production Build

```bash
npm run build
npm run preview
```

The production build is emitted to `dist/` and can be deployed as a static site on Vercel, Netlify, Azure Static Web Apps, GitHub Pages, or any static web host.

## Approach

The prototype keeps all processing in the browser. Uploaded images are resized locally before OCR to improve speed and avoid sending label images to an application server. Tesseract worker, core, and language files are bundled under `public/tesseract/` so OCR does not depend on external cloud APIs or CDN requests at runtime. The extracted text is then evaluated with deterministic checks informed by TTB labeling guidance:

- Fuzzy string matching for text fields.
- Numeric extraction and tolerance checks for ABV/proof and net contents.
- Phrase-level checks for the government warning.
- Beverage-type guidance for distilled spirits, wine, and malt beverages.
- Batch-level aggregation for a compliance review queue.
- Queue pagination that renders 50 label rows at a time, so very large importer batches do not turn into an unusable scroll wall.
- A prototype application-record selector that stands in for a future authenticated internal service. Each queued label can carry a different application assignment. In production, this would retrieve COLA/application data by application ID, submission package, barcode, filename convention, or secure queue metadata.
- A clear data boundary: pending application records drive verification; public registry-style references are shown only as historical context and do not replace the internal record.

This keeps the core behavior predictable and explainable for compliance agents. The app intentionally prefers flagging uncertain matches for review instead of silently approving ambiguous OCR results.

## Accessibility Approach

The interface is designed for agents with a wide range of technical comfort levels. Primary actions use plain labels, the three work areas are marked as Step 1, Step 2, and Step 3, form controls and queue rows use larger click targets, and keyboard focus states are visible. The view control lets a reviewer choose Auto, Light, or Dark mode. Auto follows the user's operating system or browser preference through `prefers-color-scheme`; Light and Dark provide simple manual overrides. The app also supports high-contrast/forced-colors environments through CSS media queries.

The light palette follows current TTB.gov public-site colors such as federal blue, TTB navy, neutral grays, and USWDS-style pass/warning/error colors. The dark palette is derived from the same TTB navy, blue, and cyan color family so the interface remains visually related to TTB while staying readable in dark mode.

Browsers do not reliably expose a colorblindness preference to web apps, so the prototype avoids relying on color alone. Statuses are shown with text, icons, counts, and stronger borders in addition to pass/review/fail colors.

## Prototype Scope

This submission is intentionally scoped as a standalone proof of concept, not a production Treasury system.

- Runs as a static web app with browser-side OCR and browser-side verification logic.
- Uses bundled OCR assets instead of external cloud OCR or ML endpoints, reducing the risk of blocked outbound network calls during evaluation.
- Uses local mock application records to simulate a future secure internal COLAs-style lookup.
- Does not connect directly to COLAs Online, Treasury identity systems, Azure services, or internal .NET applications.
- Does not store uploaded labels, extracted OCR text, application records, or review decisions after the browser session.
- Does not require API keys, database credentials, remote model access, or sensitive production data for the demo.
- Keeps the agent in the approval loop by presenting decision-support results rather than issuing final compliance determinations.
- Adds deployment security headers through `vercel.json`, including Content Security Policy, no-referrer policy, MIME sniffing protection, permissions restrictions, and same-origin cross-origin policies.

## Future Production Requirements

A production deployment would require additional federal architecture, security, compliance, and operations work before handling official submissions or sensitive records.

- Azure or approved government cloud deployment with FedRAMP-aligned hosting, security review, and authority-to-operate planning.
- Authenticated integration with the authorized internal COLAs Online/application data source, likely through approved internal APIs or queue metadata rather than direct prototype access.
- Role-based access control, identity integration, and least-privilege permissions for agents, supervisors, administrators, and system services.
- Audit logging that records uploaded artifacts, extracted text, rule results, reviewer actions, overrides, timestamps, and application IDs.
- Records retention and disposal controls aligned with Treasury and TTB document-retention policy.
- PII and sensitive-document handling, including encryption in transit, encryption at rest, data minimization, access logging, and incident-response procedures.
- Network approval for any runtime dependencies. If external OCR, ML, or AI services were considered later, they would need firewall approval, data-use review, and procurement/security assessment.
- Background processing and durable queue infrastructure for very large submissions, including thousands of labels, retries, job status, and recovery after browser or network interruption.
- Performance testing against an agent workflow target of returning routine verification results in about five seconds when source text is already available.
- Computer-vision validation for warning-statement presentation, including text bounding boxes, approximate type size, bold/header treatment, contrast, separation from surrounding text, and whether required text is buried in low-legibility areas.
- Section 508 accessibility testing, usability testing with lower-tech-comfort agents, and cross-browser validation on the agency environment.
- Monitoring, error reporting, backup/recovery planning, change management, and operational support procedures.
- Human-in-the-loop governance so automated checks assist reviewers without replacing required legal or compliance judgment.

## Warning Formatting Review

The prototype verifies warning-statement text and the required all-caps `GOVERNMENT WARNING:` header. It intentionally leaves visual presentation issues to the human reviewer because OCR text alone cannot reliably prove bold styling, point size, contrast, placement, or whether the warning is visually buried in dense label artwork.

A production version could automate more of this review by adding an image-layout pipeline:

- Use OCR with word-level bounding boxes to locate the warning block on the source image.
- Estimate type size from bounding-box height and image scale, then compare it against the size expected for the container volume.
- Detect whether the `GOVERNMENT WARNING:` header is visually distinct from the body text through weight, height, or contrast analysis.
- Measure foreground/background contrast and flag low-legibility warning areas.
- Check the warning block's separation from surrounding marketing text and whether the complete warning appears in one contiguous readable area.
- Return these checks as conservative `pass`, `review`, or `fail` signals with cropped image evidence for the agent.

Even with those additions, final approval should remain human-in-the-loop because lighting, glare, label curvature, image compression, and unusual fonts can make visual compliance uncertain.

## Tools Used

- React
- TypeScript
- Vite
- Tesseract.js
- Lucide React
- OpenAI Codex was used as an AI coding assistant during development.

## Assumptions

- This is a standalone prototype and does not integrate with COLA or any Treasury system.
- TTB.gov is used for labeling guidance, form modeling, and public-reference context only. Expected application data is represented by local sample records in this prototype; production use would retrieve it from secure internal services rather than public TTB.gov pages.
- The Public COLA Registry is treated as a prior-approval reference source, not as the source of pending-review data.
- No application data is stored by the app.
- OCR runs locally in the browser against user-provided images and does not call a remote OCR or ML endpoint.
- Each queued label can be assigned to a different sample application record. Unmatched uploaded filenames default to the currently selected application record and can be changed by the reviewer.
- The prototype focuses on common label-verification checks and does not represent a final legal determination.
- OCR quality depends on image clarity, lighting, angle, and browser/device performance.
- Large batches are queued in the browser and OCR is processed label-by-label; production use would likely add background processing, queue persistence, and per-application data import.
- Production security, accessibility, audit logging, retention controls, and integration planning are listed separately under Future Production Requirements.

## Limitations

- OCR can misread text on curved bottles, glare, low-resolution images, or unusual fonts.
- The interface is designed for very large batches, but a browser-only prototype is not a substitute for production queue infrastructure for thousands of official submissions.
- The prototype is not FedRAMP certified, does not have an authority to operate, and is not connected to Treasury production systems.
- The prototype checks warning text content and the all-caps header, but font size, bold formatting, contrast, separation, and visual placement still require manual review.
- The prototype cannot prove that distilled spirits brand name, alcohol content, and class/type appear in the same field of vision; it can only flag whether the text values appear in the extracted text.
- Class/type and bottler checks use text similarity and should be treated as decision support, not final agency determination.
- Processing time may vary. Pasted text verification is immediate; image OCR depends on local browser performance.

## TTB Sources Reviewed

- Distilled spirits mandatory label information: https://www.ttb.gov/regulated-commodities/beverage-alcohol/distilled-spirits/ds-labeling-home/ds-brand-label
- Distilled spirits health warning statement: https://www.ttb.gov/regulated-commodities/beverage-alcohol/distilled-spirits/ds-labeling-home/ds-health-warning
- Wine labeling overview: https://www.ttb.gov/regulated-commodities/beverage-alcohol/wine/labeling
- Wine health warning statement: https://www.ttb.gov/regulated-commodities/beverage-alcohol/wine/labeling-wine/wine-labeling-health-warning-statement
- Malt beverage mandatory label information: https://www.ttb.gov/regulated-commodities/beverage-alcohol/beer/labeling/malt-beverage-mandatory-label-information
- Malt beverage alcohol content: https://www.ttb.gov/regulated-commodities/beverage-alcohol/beer/labeling/malt-beverage-alcohol-content
- Malt beverage health warning statement: https://www.ttb.gov/regulated-commodities/beverage-alcohol/beer/labeling/malt-beverage-health-warning

## Verification

Current local checks:

```bash
npm run build
npm audit --omit=dev
```

Additional smoke tests performed:

- Pasted sample label text verified all expected fields as pass.
- Uploaded synthetic label image completed local OCR in about 0.7 seconds on the test machine and produced conservative review output for uncertain warning text.
- Title-case `Government Warning:` was verified as a failed warning-header check.

Both commands above should complete successfully before submission.
