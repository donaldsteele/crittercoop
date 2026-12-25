#!/usr/bin/env bash
# Runs v0.1.0's own code against the M2 to M5 fixtures: new-species codes must come back as
# 'unknown-content' ("This pet needs a newer Critter Coop"), never a crash or a misread; an M3 save
# (pets with a training record) must restore; and M4's adults and drifted traits (aloof, clingy) must decode
# exactly, spar to the same result and restore from an M4 save (pets with a drift record). M5: hybrids (species
# 13-20) and a hybrid's child must come back as 'unknown-content', while a two-parent pet of species 1-6 decodes
# exactly (lineage included), spars to the same result and restores from an M5 save (combinedAt, recipes). A ready
# hybrid egg makes v0.1.0's tick throw (a pinned known limit: time stops there until the update). M6: a backup of a
# coop v0.1.0 can't read says schema 2, which v0.1.0 refuses as newer; one it can read restores.
# M12: Game night entry (kind 3) and trophy (kind 4) codes come back as 'newer-version'.
# M14: gift (kind 5) and team (kind 6) codes come back as 'newer-version'.
# M15: a backup holding hats, a title and a tally (schema 1, no diary) restores and keeps every pet's stats.
# M16: a backup holding a festival, a festival hat, a tally and a comfort setting (schema 1) restores and keeps every pet's stats.
# M17: a backup holding a season setting, a seasonal hat and a seasonal title (schema 1) restores and keeps every pet's stats.
# M18: a backup holding decor, a yard and a decor title (schema 1, no diary) restores and keeps every pet's stats.
# M19: a backup holding a keeper look (schema 1, no diary) restores and keeps every pet's stats.
# M20: a backup holding a garden bed and a forage record (schema 1, no diary) restores and keeps every pet's stats.
# M21: a backup holding an orchard record (schema 1, no diary) restores and keeps every pet's stats.
# An old tab left open across an update keeps every newer field (a v0.13.0 pet diary included) when it ticks and saves.
# Runs every tests/compat/*.compat.ts.
# Needs the v0.1.0 tag (CI checks out with fetch-depth: 0).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
cleanup() { git -C "$root" worktree remove --force "$tmp" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT

git -C "$root" worktree add --detach "$tmp" v0.1.0
mkdir -p "$tmp/tests/fixtures"
cp "$root"/tests/fixtures/sharecodes.m2.json "$root"/tests/fixtures/spar.m2.json "$root"/tests/fixtures/save.m3.json \
  "$root"/tests/fixtures/sharecodes.m4.json "$root"/tests/fixtures/spar.m4.json "$root"/tests/fixtures/save.m4.json \
  "$root"/tests/fixtures/sharecodes.m5.json "$root"/tests/fixtures/spar.m5.json "$root"/tests/fixtures/save.m5.json \
  "$root"/tests/fixtures/backups.m6.json "$root"/tests/fixtures/backups-more.m6.json "$root"/src/store/v010-content.json \
  "$root"/tests/fixtures/sharecodes.m12.json "$root"/tests/fixtures/sharecodes.m14.json "$root"/tests/fixtures/backup.m15.json "$root"/tests/fixtures/backup.m16.json "$root"/tests/fixtures/backup.m17.json "$root"/tests/fixtures/backup.m18.json "$root"/tests/fixtures/backup.m19.json "$root"/tests/fixtures/backup.m20.json "$root"/tests/fixtures/backup.m21.json \
  "$tmp/tests/fixtures/"
# The compat files live in tests/compat/ (typechecked there); here each becomes src/compat-<name>.test.ts, so
# its relative imports are rewritten to match. v010-content.json is copied into tests/fixtures/ (v0.1.0 has no such
# file under src/), so its path is rewritten first: sed applies the expressions in order.
for f in "$root"/tests/compat/*.compat.ts; do
  out="$tmp/src/compat-$(basename "$f" .compat.ts).test.ts"
  sed -e "s#'../../src/store/v010-content.json'#'../tests/fixtures/v010-content.json'#" -e "s#'../../src/#'./#" -e "s#'../fixtures/#'../tests/fixtures/#" "$f" > "$out"
  grep -q "'\./" "$out"
done

cd "$tmp"
npm ci --no-audit --prefer-offline
npx vitest run src/compat-*.test.ts
