# Intent Memory

Intent Memory is a human intent & decision memory layer for codebases.

Code explains _what_ happens.  
Intent Memory preserves _why_ decisions were made.

This VS Code extension allows developers to attach intent, tradeoffs, and risk
directly to code symbols (functions, methods, blocks) — not as comments,
but as structured decision memory.

---

## What this is

- A decision memory layer for code
- Human-declared intent (not AI-generated)
- Intent bound to code symbols, not files
- Inline visibility inside VS Code
- Designed for fast-changing and AI-written codebases

---

## What this is NOT

- ❌ Documentation generator
- ❌ Code comments
- ❌ Linter
- ❌ Bug predictor
- ❌ AI code explainer

---

## Current Features (MVP)

- Add intent to functions via right-click or command
- Capture intent text and risk level (low / medium / high)
- Intent is versioned (v1, v2, v3...)
- Latest intent shown inline via CodeLens
- All past intent versions are preserved locally
- No source code is stored — metadata only

---

## Why Intent Memory exists

Modern codebases change faster than human memory.

AI can rewrite code, but it cannot remember:

- why a decision was made
- what risk was accepted
- what tradeoff was intentional

Intent Memory preserves this reasoning explicitly.

---

## Status

🚧 Early MVP  
Local-first storage  
VS Code extension only

Backend sync and collaboration planned.

---

## Philosophy

This tool makes no magic claims.

It does not predict bugs.  
It does not explain code.

It remembers human decisions — honestly and explicitly.
