# 全量与增量发布

公共源文件为 `data/<kind目录>/<uuid>.json`，可按 PR 审阅。空基线不生成发布。记录 revision 只在内容改变时递增，删除必须保留同 ID tombstone，不能让 ID 静默消失。更新不得撤销已退休 ID。

本地构建输出：

```text
dist/
  latest.json
  releases/1/manifest.json
  releases/1/snapshot.ndjson.gz
  releases/2/manifest.json
  releases/2/snapshot.ndjson.gz
  releases/2/delta-from-1.ndjson.gz
```

记录使用 RFC 8785 JCS 编码。recordHash 覆盖整个记录；stateHash 是按 ID 排序后拼接 `id + TAB + recordHash + LF` 的 SHA-256。snapshot/delta 每行是一条完整 JCS 记录，按 ID 排序，以 LF 结尾，再 gzip。文件描述符摘要覆盖实际压缩字节，manifest 同时记录解压字节数。

增量从指定旧版本直接到目标版本，包含新增、修改和墓碑完整记录，不是字段 JSON Patch。构建时模拟应用每份增量并与目标全量状态摘要比较；验证器还检查外键、版本、计数、路径和文件摘要。无变化不新发版本；已有版本目录拒绝覆写。固定输入、sourceCommit、publishedAt 与构建工具链可得到可重复产物。

```sh
npm run build -- --version 1 --published-at 2026-11-29T00:00:00Z
npm run verify -- --manifest dist/releases/1/manifest.json --channel dist/latest.json

npm run build -- --version 2 --previous dist/releases/1/manifest.json
npm run verify -- --manifest dist/releases/2/manifest.json --previous dist/releases/1/manifest.json --channel dist/latest.json
```

多基线使用逗号分隔 `--previous`，最多 30 个。每个基线必须携带它的 snapshot，保持 releases/<version>/ 目录布局。`--source-commit` 可明确指定实际构建来源的 40 位 Git commit；省略则读取 HEAD。构建前提交并核对工作树，避免把未提交资料错误标为 HEAD 内容。

当输出目录已有 `latest.json` 时，工具先验证它对应的清单和快照，并要求 `--previous` 包含该清单的准确版本与文件摘要；不能只提供更旧基线或同版本号的另一份清单。这样上一版新增的记录仍受“不能静默删除”的检查约束。使用全新输出目录时，应先放入当前已发布的频道、清单和快照，保留这一连续性检查。

客户端先取得可信来源的 latest，按摘要取 manifest；本地版本及 stateHash 同时匹配 delta 基线才应用，否则下载 snapshot。在暂存资料代际中校验、合并、验证目标 stateHash，最后切换活跃代际。失败不破坏旧基线；私人覆盖与回忆始终独立。本仓库现在提供构建和验证工具，客户端事务、下载恢复和缓存切换仍需实现。

发布器目前只写本地 dist。GitHub Release 上传、Cloudflare/CDN 镜像、可信频道更新及签名机制尚未接入；手动发布也应先上传完整版本目录并回读验证，最后更新 latest。不要为修复内容重用已公开版本号。该本地工具上限为解压后每文件 64 MiB，未来资料增长时需改为流式处理。
