# Prototype Instructions

## Confirmed direction (2026-12-07)

- User selected the personal desktop concept in `../previews/codex/round-02/desktop-type-refined.png`; preserve the physical open notebook, laptop, photos, and overall composition.
- Replace the overly saturated blue/yellow with low-saturation slate blue-grey, stone ivory, and soft sage; use restrained Apple-system-like typography with platform fallbacks.
- The user has approved the current muted interactive homepage and requested a frontend handoff and PR. This workspace stops after packaging the handoff; the main workspace will open a new frontend workspace for implementation. Do not continue backend, authentication, or product implementation as part of this handoff.
- Start with `../FRONTEND-HANDOFF.md`, `../design-spec.md`, and `../frontend-integration.md`. Requirement PR #1 is merged into main at `819c05f` and included in this branch; current requirements live in `../../backend/README.md`. Approval covers this homepage and demonstrated browsing interactions; other production and admin pages and the production frontend stack are not approved.
- The next frontend workspace must write development documentation for user review before implementation. Until that review passes, only inspect existing material and write documentation; do not initialize a production project, add dependencies, or write product code.
- Article and project content are illustrative. Do not invent real achievements, contact details, or career history.
- Other agents' files under `../previews/zcode/` are outside this implementation's ownership.

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.
