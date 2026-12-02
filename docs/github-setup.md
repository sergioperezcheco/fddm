# GitHub 配置与维护

目标仓库 `solar-42/fddm`，默认分支 main，公开读取。代码与 Schema 使用 Apache-2.0；原创文档/可授权原创编排使用 CC BY 4.0，第三方权利声明独立保留。

## 发布入口

Actions → Publish public catalog，手动指定 main、新整数版本号和审核后的更新说明。工作流只在上游 main 运行，设置串行 concurrency，不取消已开始的发布。无需添加个人 Token；工作流使用 GitHub 提供的临时令牌。

仅重新打包时，将可选 `repackage_from` 填为当前最新版本号，并在更新说明中注明原因；工具要求公共记录与该版完全一致。普通资料更新留空该字段。

工作流包括完整测试、公共数据校验、仓库隐私文件检查和远端附件回读。只有通过全部步骤才更新正式 Latest。运行失败先阅读日志，重试必须保留相同来源提交和说明；工具修复后可从最新 main 恢复预留标签的数据，标签和产物不变；不要在网页里替换现有公开附件。

## 已生效的主分支保护

- 合并前要求 PR、1 个批准、CODEOWNERS 审核，新增提交撤销旧批准。
- 必需检查：`proposed-tools`、`trusted-data-validation`，要求分支跟上最新 main。
- 要求讨论解决，禁止强制推送和删除 main。
- 当前只有一位维护者，保留管理员例外（不对管理员强制执行保护）。外部贡献仍需维护者批准；维护者本人不能给自己 PR 批准，必要时在亲自核验 CI/差异后使用管理员合并权限。
- 合并后自动删除工作分支；CODEOWNERS 为 `@solar-42`。

初次部署经用户明确授权推送 main，保护在初始化推送及 CI 完成后设置。不要把管理员例外误解为独立双人审核，增加第二位维护者后可考虑强制管理员遵守批准规则。

## 已生效的 Actions 与 Release 设置

- Actions 默认 contents:read，禁止 Actions 自动批准 PR。
- 只允许 GitHub 官方 Actions，工作流中全部外部 Action 固定完整 commit SHA；发布 job 单独声明 contents:write，令牌只传给发布步骤。
- 不启用 Immutable Releases，以保留第三方素材撤回能力；应用层坚持公开版本不覆写。
- 无需配置 Pages、部署密钥、长期 PAT 或 Cloudflare 凭据；本轮只启用 GitHub 分发。

2026-11-30 已通过 GitHub API 配置并回读以上项目，首版工作流也已实际成功运行。配置以 GitHub Settings/API 的实际状态为准，执行结果记录在 `docs/validation.md`。如组织政策或账号权限阻止某项设置，应如实记录，不能只提交工作流文件就宣称保护已生效。

## 日常维护

1. 审核贡献与第三方来源权利，合并到 main。
2. 确认 CI，通过 Actions 手动发布新版本。
3. 检查 Release 包含 latest、manifest、snapshot、带版本号的完整公共包 `fddm-public-r<版本号>.nexttime`、适用增量及当前图片附件。历史 r1–r3 的完整包仍为原文件名。
4. 查看运行日志中的状态摘要和包摘要；必要时用仓库 CLI 下载验证。
5. 错误用新版本修正；撤回先发布替代基线，再下架不应继续分发的旧附件。
