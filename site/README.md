# Portfolio (Astro + Tailwind)

This folder contains the Astro 7 + Tailwind CSS 4 build for the Dilanjan DK portfolio. The site is deployed to GitHub Pages via GitHub Actions.

## Setup

Requires Node.js 22.23.4 or later (CI uses Node 24; see `.nvmrc`).

```bash
cd site
npm ci
```

## Development

```bash
npm run dev
```

Open http://localhost:4321

## Build

```bash
npm run build
```

## Styling

Tailwind CSS 4 runs through the `@tailwindcss/vite` plugin (see `astro.config.mjs`). There is no `tailwind.config` file: theme colours and fonts live in the `@theme` block of `src/styles/global.css`, mapped to the light/dark CSS variables defined there.

## Validation

```bash
npm run check
```

Output is written to `../dist` (repo root). The GitHub Actions workflow runs this and deploys `dist/` to GitHub Pages.

## Firebase (Schedule page)

To enable the Schedule page with live collaboration:

1. Copy `public/assets/js/firebase-config.example.js` to `public/assets/js/firebase-config.js` (or create it with your Firebase config).
2. For GitHub Pages deployments, add the complete `window.FIREBASE_CONFIG = ...` assignment as the `FIREBASE_WEB_CONFIG` GitHub Actions secret. The deployment workflow writes it at build time.
3. Ensure Firebase Auth (Anonymous) and Firestore are enabled.

## Pages

- `/` — Home (hero, featured research, about, bento projects, contact)
- `/about` — About
- `/contact` — Contact form (Formspree)
- `/reading` — Reading list
- `/schedule` — When2Meet-style scheduler (Firebase)
- `/projects` — Projects grid
- `/projects/epiflow` — EpiFlow
- `/projects/feature_extraction_container` — Feature Extraction Container
- `/projects/qm_fft_feature_package` — QM FFT Feature Package
- `/projects/brainviz_dk` — BrainViz DK
- `/projects/fmri_processing_pipeline_epilepsy` — Redirects to EpiFlow
