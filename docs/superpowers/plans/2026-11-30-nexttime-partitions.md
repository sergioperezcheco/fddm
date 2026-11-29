# NextTime Partitions Implementation Plan

> Execute the approved design sequentially in this session; preserve the existing uncommitted public-media work. Use test-driven development and verification-before-completion.

**Goal:** Implement isolated public/private NextTime partitions with lossless catalog/archive CLI conversion.

**Architecture:** NTIME002 container version 2, new content version 3. Public canonical records and private adopted/personal content have separate hashes and blob entries. Existing content schemas remain immutable.

**Tech Stack:** Node >=22, existing AJV/JCS modules, Node filesystem and crypto; no new dependencies.

**Spec:** ../../nexttime-partitions.md

## Global Constraints

Preserve 597 records and source mapping. No real photos/private content in Git, no cloud/App changes, no automatic contribution adoption. Bounded streaming, no overwriting existing outputs, explicit failures for corruption/version/unknown arguments. No commit/push is part of this request.

## Task 1: Partition schemas and semantics

Files: schemas/nexttime/{public-partition-v1,private-partition-v1,content-v3,package-v2-content-v3}.schema.json; scripts/lib/nexttime-partitions.mjs; scripts/lib/catalog.mjs; tests/nexttime-partitions.test.mjs.

Interface: makePublicPartition(records), validatePartitionedContent(content), expectedEntries(content), validatePrivatePartition(privatePartition).

- [x] Add a test importing the module dynamically, then exercising complete catalog/tombstone/private-scope validation. Run `node --test tests/nexttime-partitions.test.mjs` and observe missing implementation failure.
- [x] Define exact schemas from the spec; register them without modifying old schema files. Implement record set hashing, private references/author/event/asset/baseline checks, exact partition ownership and limits.
- [x] Run the same tests and fix only demonstrated failures.

## Task 2: Streaming container and conversion CLI

Files: scripts/lib/nexttime-package.mjs; scripts/nexttime.mjs; tests/nexttime-package.test.mjs; package.json.

Interface: packPackage({records,privatePartition,publicMediaRoot,privateMediaRoot,out}), verifyPackage(file), unpackPackage({file,out,partition}), publicPackage({file,out}), migratePackage({file,out}).

- [x] Write behavior tests: public record/byte round trip; combined/private round trip; public-only removal of sentinel private JSON and bytes; corruption/extra entries/missing bytes; immutable outputs; legacy v1/v2 migration; no-event catalog/tombstones. Confirm tests fail before codec implementation.
- [x] Implement canonical manifest read/write with 16 MiB bound, chunked hashing and copying, exact footer/length verification, generated paths, atomic no-clobber package publication and new-directory extraction. Register CLI actions pack/verify/unpack/public/migrate.
- [x] Run focused tests and direct CLI synthetic round trips. Cover missing/corrupt inputs and unsupported versions.

## Task 3: Documentation and baseline verification

Files: protocols/nexttime/README.md; both 公共资料仓库设计.md; docs/validation.md; project docs/technical/数据与同步设计.md and PWA技术选型.md.

- [x] Document executable commands and input/output formats, isolated baseline copies, scope/migration limits and review requirements. Update old capability statements while retaining historical context.
- [x] Run full tests, public record validation, repository check and diff check. Use CLI to round-trip real data in ignored dist and compare exact parsed records and stateHash, without changing data.
- [x] Request independent review if the skill/tool transport supports it; otherwise record the limitation and complete self-review. Record evidence and mark completed checks; leave local changes ready for review.

Completed: 71/71 tests passed on Node 26.13.1 and Node 22.23.5; 597 records validated. Real CLI pack → verify → unpack → repack preserved parsed records, stateHash and content JSON. Output: dist/nexttime-v3-validation-z0iKQ4/. Public repository check: 688 files. Independent reviewer could not read the forwarded task; no independent review conclusion is claimed. No App integration, commit or push was performed.
