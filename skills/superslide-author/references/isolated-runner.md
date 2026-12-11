# Isolated Studio Runner (`superslide run`)

Run the full 4-stage SuperSlide authoring contract inside physically isolated workspaces powered by `js-agent-runtime`. This file is excluded when staging `staged/` so inner author sessions stay focused on deck authoring.

## Quick Commands

### 1. Start a New Isolated Run (Default: Full Auto `--auto`)
Using inline flags (no `brief.json` required; `--source` is repeatable and requires unique basenames):
```bash
node cli/superslide.js run \
  --slug my-topic \
  --title "My Presentation Title" \
  --prompt "Create a standalone visual essay explaining ..." \
  --source path/to/facts.md \
  --source path/to/notes.md
```

Using a frozen `brief.json`:
```bash
node cli/superslide.js run --brief path/to/brief.json
```

Minimal `brief.json` schema (`slug` must match `/^[a-z0-9][a-z0-9_-]*$/`):
```json
{
  "slug": "my-topic",
  "title": "Optional Display Title",
  "prompt": "Verbatim user request and framing.",
  "sources": {
    "facts.md": "Verified source text copied read-only into input/sources/."
  }
}
```

### 2. Pause After Stage 1 for Human Sign-Off
Pass `--pause-after-stage1` to stop once the isolated read-only Stage 1 Blind Critic returns 5/5 `PASS`:
```bash
node cli/superslide.js run --slug my-topic --prompt "..." --source facts.md --pause-after-stage1
# Inspect <runRoot>/staged/decks/my-topic/plan.md, then continue:
node cli/superslide.js run resume <runId|runRoot> --from stage2 --decision "Layer 1A locked; proceed with Direction A."
```

### 3. Inspect, Resume, and Adopt Runs
```bash
# List saved runs under SUPERSLIDE_RUNS_DIR (default: ~/.cache/js-superslide/runs)
node cli/superslide.js run list

# Read-only status report (verdicts, A4 strict verify gate, fix checkpoints, tokens, HTML path)
node cli/superslide.js run status <runId|runRoot>

# Resume an interrupted run or run an extra Stage 4 fix + critic round (inherits summary.config)
node cli/superslide.js run resume <runId|runRoot> --from stage4-fix --max-s4-rounds 1

# Promote verified outputs (requires stage4Passed && a4Check.pass, and will not overwrite existing decks/<slug>)
node cli/superslide.js run adopt <runId|runRoot>

# Copy only the offline preview HTML into dist/<slug>.html (leaves decks/ untouched)
node cli/superslide.js run adopt <runId|runRoot> --html-only

# Override gate checks or replace an existing decks/<slug>
node cli/superslide.js run adopt <runId|runRoot> --force
```

## Runtime Flags & Environment
- Defaults: `--adapter antigravity`, `--auth agy-login`, `--model gemini-4-neon-xhigh`, `--effort xhigh`, `--auto`.
- `--executable <bin|path>`: optional; defaults by adapter (`antigravity` → `agy`, `codex` → `codex`, `claude-code` → `claude`) and is automatically resolved to an absolute path from the host `PATH` before launching `js-agent-runtime`.
- On `resume` (or legacy `node scripts/run-isolated-deck.mjs --run-root <dir>`), runtime settings are inherited from the saved `summary.config`; explicit flags override them.
- Stage range & thresholds:
  - `--from <stage1|stage2|stage3|stage4|stage4-fix|build>` and `--stop-after <stage1|stage2|stage3|stage4|build>`.
  - `--max-s1-rounds <n>` (`2`), `--max-s2-fix <n>` (`2`), `--max-s3-fix <n>` (`2`), `--max-s4-rounds <n>` (`2`).
  - `--min-visual-mean <n>` (`8.2`), `--min-narrative-mean <n>` (`8.2`), `--confirm-ceiling <n>` (`8.4` — close visual passes in `[minVisualMean, confirmCeiling)` trigger an independent confirmation critic).
- Budgets, scope & recovery:
  - `--max-fix-total-input <n>` (`2000000`), `--max-fix-session-input <n>` (`1000000`), `--max-fix-session-turns <n>` (`25`), `--allowed-files <csv>`.
  - `--max-syntax-retries <n>` (default `2`, strictly scoped to failing `.js` files after host `node --check`) and `--no-resume-fix-clusters` (ignore saved `summary.stage4FixProgress` checkpoints).
- Copy-back flags on `run` / `resume`: `--no-copy-back` or `--force-copy-back`.
- Legacy compatibility: `node scripts/run-isolated-deck.mjs ...` remains as a thin forwarding shim to `cli/isolated/` and re-exports all isolated guard helpers.
- Environment variables:
  - `SUPERSLIDE_RUNS_DIR`: override default `~/.cache/js-superslide/runs` (must resolve strictly outside the repository root).
  - `FFMPEG_PATH`: override `ffmpeg` used to render 200% nearest-neighbor zoom verification crops.

## Physical Isolation Guarantees
- Runs live strictly **outside** the repository root (`staged/` never contains historical `decks/`, `inbox/`, `.git/`, `cli/isolated/`, or `references/isolated-runner.md`).
- Running `node cli/superslide.js run` from inside `staged/` is disabled and exits with code 1.
- `packages/`, filtered `cli/`, filtered `skills/`, `input/`, `docs/`, `package.json`, and `node_modules/` (including symlink targets and `node_modules/superslide`) are SHA-256 verified before and after author steps.
- Blind critics run in separate `read-only` workspaces (`critic-s1-rN/`, `critic-s4-rN/`) with zero `.js` source files and redundant `scene-*-strip.png` strips omitted.
- Automatic copy-back into `decks/<slug>` and `dist/<slug>.html` succeeds only when both the Stage 4 paired blind critic gate and host strict verify (A4) pass; below-bar HTML remains under `<runRoot>/staged/dist/<slug>.html`.
