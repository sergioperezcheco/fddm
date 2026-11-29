# Public media implementation plan

Goal: complete public image metadata, storage, release updates and NextTime content mapping without changing existing reviewed facts or publishing unreviewed images.

Architecture: v2 records coexist with immutable v1 records. Public image records reference immutable content-addressed files outside Git. Release v2 authenticates their metadata through the ordinary snapshot/state hash; image bytes are verified separately. NextTime keeps the NTIME002 byte layout with an explicit content schema version 2.

Spec: ../../public-media.md and 公共资料仓库设计.md §28.

Constraints: Node >=22; no personal data in Git; do not fetch source images automatically; retain all existing 597 records and source mappings unchanged; no cloud provisioning or client UI changes. Execute sequentially in this session.

- [x] Define schemas/v2/{record,protocol}.schema.json, schemas/nexttime/content-v2.schema.json and package-v2-content-v2.schema.json. Keep existing schema files unchanged. Add data/media/.gitkeep.
- [x] Test mixed v1/v2 records, valid cover/gallery references, invalid rights, link-only/withdrawn files, content-addressed path mismatches and downgrade prevention. Run `node --test tests/media.test.mjs` to observe failure, then update catalog validation.
- [x] Test v1 to v2 full/delta releases, byte verification, missing/corrupt files and unchanged images; implement scripts/lib/media.mjs, integrate release/build/verify media roots and protocol selection.
- [x] Test Tencent reimport preserves manually added media references and v2 schema version. Keep source projection v1 and merge only existing source-owned fields.
- [x] Test public media to NextTime content projection, exact public snapshot/asset linkage and version rejection; implement scripts/lib/nexttime-media.mjs and schema examples with synthetic assets.
- [x] Document storage key layout, public/private separation, review/upload order, image cache/delta semantics, rights withdrawal, offline package rules, migration and limits. Update both repository design document copies, README, DATA_POLICY, CONTRIBUTING, release docs and NextTime protocol.
- [x] Run full tests, validate 597 real records, check public files, build/verify actual metadata release in ignored dist, compare baseline state and original source mapping hashes, inspect diff. No real photo is added without an approved source.

Validation: 48/48 local tests; 597 reviewed records; repository and diff checks passed. Actual v1 release built and verified in ignored dist with unchanged state hash. See docs/validation.md. Independent review did not complete because the agent gateway omitted both task messages. No real image, cloud deployment, full NTIME002 codec, public catalog round trip, commit or push is included.
