# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## Project Notes: Jimeng Auto

Keep these notes in sync with the current implementation when working on Jimeng Auto.

**Core Technology Stack**:
- Frontend: React 18, TypeScript, Vite, Tailwind CSS v4.
- Backend/Desktop: Tauri v2 (Rust).
- Automation Engine: Playwright (Node.js script, triggered via Tauri shell plugin).

**Architecture & Security**:
- Zero-backend architecture: All data parsing and generation processes run locally to ensure maximum privacy for long texts (30k+ words).
- `plugin-fs`, `plugin-dialog`: Handlers for local JSON file loading and native dialog.
- `plugin-shell`: Used to spawn the local Node.js worker that runs Playwright.
- `plugin-single-instance`: Guards against multiple GUI windows racing for Playwright's `userDataDir` locks.
- `plugin-store`: Secure credential storage for local Account Pool.

**Key Directories**:
- `src/App.tsx`: The primary UI, implementing dark-mode React components, tracking progress state (`shots`), and piping standard output from Playwright into the DOM console.
- `src-tauri/worker/index.js`: The Node.js Playwright engine. Responsible for navigating to Seedance, picking elements, simulating typing, and emitting structured logs back to Tauri via `stdout`.
- `src-tauri/capabilities/default.json`: Must list `shell:allow-execute` for `run-worker` explicitly; otherwise, the UI cannot spawn Playwright.

**Development Protocol**:
- When touching `worker/index.js`, always account for human-like delays (`waitForTimeout`) and robust DOM waiting to avoid being flagged as a bot by Seedance.
- Any new Rust plugin must have its `init()` added to `lib.rs` AND its permissions mapped into `capabilities/default.json`.
