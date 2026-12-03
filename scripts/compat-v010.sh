#!/usr/bin/env bash
# Runs v0.1.0's own decoder against the M2 code fixtures: new-species codes must come back as
# 'unknown-content' ("This pet needs a newer Critter Coop"), never a crash or a misread.
# Needs the v0.1.0 tag (CI checks out with fetch-depth: 0).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
cleanup() { git -C "$root" worktree remove --force "$tmp" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT

git -C "$root" worktree add --detach "$tmp" v0.1.0
mkdir -p "$tmp/tests/fixtures"
cp "$root"/tests/fixtures/sharecodes.m2.json "$root"/tests/fixtures/spar.m2.json "$tmp/tests/fixtures/"
# The compat file lives in tests/compat/ (typechecked there); here it becomes src/compat.test.ts, so
# its relative imports are rewritten to match.
sed -e "s#'../../src/#'./#" -e "s#'../fixtures/#'../tests/fixtures/#" \
  "$root/tests/compat/v010-reads-m2.compat.ts" > "$tmp/src/compat.test.ts"
grep -q "'./core/sharecode'" "$tmp/src/compat.test.ts"

cd "$tmp"
npm ci --no-audit --prefer-offline
npx vitest run src/compat.test.ts
