# 首个公共资料版本发布实施计划

> **For agentic workers:** 使用 superpowers:executing-plans 按步骤执行；发布前依照 superpowers:requesting-code-review 检查实现。

**Goal:** 将已审核公共基线发布为可校验、可持续更新的 GitHub Release，并配置仓库维护流程。

**Architecture:** 发布协议 v3 绑定原有快照、累计增量和公共 `.nexttime` 包。公开版本使用 `catalog-r<整数>` 标签、同名 `latest.json` 附件作为稳定入口。发布先创建草稿、上传及回读校验，最后设为正式 Latest。

**Tech Stack:** Node.js 22、JSON Schema 2020-12、GitHub CLI、GitHub Actions。

**Spec:** 用户已确认的发布方案及 `docs/公共资料仓库设计.md` 的版本发布章节。

## 全局约束

- `data` 的 597 条现有记录保持原样；公共产物私人分区必须为 null。
- 资料版本、记录 revision、发布协议和包格式分别管理。
- 不覆写已公开版本；最多保留 30 个累计增量基线；无变化不发布。
- 版本产物使用固定提交、固定时间及确定性 packageId，可在同一工具链复现。
- GitHub 附件均小于 2 GiB，总数不超过 1000；超限明确失败。
- 原始工作簿、testdata、私人资料、生成包和媒体字节不加入 Git。
- 首次只部署 GitHub 分发；Cloudflare 镜像、PWA 自动更新属于后续接入，文档如实区分。

## 任务 1：发布协议及包绑定

- [x] 新增 `tests/distribution.test.mjs`：真实打包验证、确定性重建、私有包拒绝、包与快照不符、损坏、基线连续性及媒体。
- [x] 先运行 `node --test tests/distribution.test.mjs`，确认新契约尚未实现。
- [x] 新增 `schemas/v3/protocol.schema.json`，扩展清单的 `publicPackage`、媒体统计和兼容版本；保留 v1/v2 验证。
- [x] 新增 `scripts/lib/distribution.mjs` 的 `buildPublicRelease(options)`；复用原发布器，原子发布前验证完整包。
- [x] CLI `npm run build` 默认生成 v3，`npm run verify` 验证包及媒体；历史增量基线只需元数据快照。
- [x] 运行新测试及已有测试，确保失效情形不会切换 latest。

## 任务 2：GitHub 发布流水线

- [x] 新增 `scripts/github-release.mjs`：固定仓库/标签命名、检查干净且已推送的 main、恢复最多 30 个历史基线、构建、草稿上传、回读验证、正式发布。
- [x] 版本号和摘要通过 CLI/手动工作流明确输入；草稿恢复只接受相同字节，禁止 clobber。
- [x] `.github/workflows/release.yml` 使用 workflow_dispatch、串行发布、固定 Actions SHA、Node 22；仅发布步骤具备 contents:write。
- [x] 新增运输映射与发布前检查测试，覆盖目录逃逸、超限、重名附件及非法标签。
- [x] 更新 README、发布指南、GitHub 设置说明、双分区包说明和两份仓库设计。

## 任务 3：验证、提交与远端发布

- [x] 运行全部测试、validate、check:repository 和 diff 检查；确认 data 与原始基线完全一致。
- [x] 审查实际 Git diff；提交本次及已授权的图片、双分区改动，推送 main。
- [x] 等待远端只读验证成功，触发首版 `catalog-r1` 工作流；回读正式附件验证 597 条记录与无私人分区。
- [x] 配置 main 审核和状态检查保护，禁止强推/删除，保留单维护者管理例外；Actions 默认只读且不能代批 PR，不启用 Immutable Releases。
- [x] 记录真实发布链接、SHA-256、工作流结果和配置边界；确认工作树和远端一致。
