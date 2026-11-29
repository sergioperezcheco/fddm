# 贡献公共资料

只提交你明确选择公开、可以公开的资料。个人笔记、到场标记、回忆、相册路径、登录凭据、私人媒体及 `.nexttime` 包不可提交。

1. 从当前 `main` 建立分支，编辑 `data/<kind目录>/<uuid>.json`；首次记录分配永久 UUID，revision 从 1 开始。
2. 保留来源 `sources`、字段依据和可公开链接。修改既有记录时保持 ID，revision 递增并更新 UTC `updatedAt`；删除改用同 ID 的 tombstone。
3. 腾讯来源使用 `npm run import:tencent` 生成待审候选。读取、审核与公共发布分为三个步骤；机器生成候选不自动合并。
4. 运行 `npm test`、`npm run validate`、`npm run check:repository`。已有基线时还须运行 `node scripts/validate.mjs --data data --previous <基线data目录>`。
5. 在 PR 中说明纠正内容、来源、可分发依据和验证结果。一个维护者审核通过后才能合并。若修改 Schema、脚本、依赖或 CI，须专项审核。

提交代码/Schema 表示你有权按 Apache-2.0 贡献；提交原创文档或可授权编排表示你有权按 CC BY 4.0 贡献。第三方资料必须注明其真实许可，不得代替权利人授权。贡献者不需转让著作权，不能用一份贡献声明覆盖所有来源。

从用户本地覆盖层提出的修正仅含被选中的公共字段；私人存储数据不随贡献上传。公共贡献包 Schema 位于 `schemas/v1/protocol.schema.json`（原协议）和 `schemas/v2/protocol.schema.json`（含图片的新协议），App 自动建 PR 的服务端入口目前尚未实现。

维护者应在 GitHub 配置保护 `main`、强制 PR 审核和 CI 检查。仓库中的模板与 CODEOWNERS 只是配置文件，不等同于已开启远端保护。

## 公共图片

按 [公共图片模型](docs/public-media.md) 准备 media 记录、来源和可公开的许可依据；公开资料与私人照片始终分开。只提交 JSON，不把图片、临时包或媒体暂存目录加进 Git。新增关联时升级对应 event/album/artist 至 schemaVersion=2 并增加 revision；维护者同时核对待发布文件摘要。图片/关联必须联合验证，撤回时联合移除使用关系。Schema/工具升级应先合并，再提出使用 v2 的数据 PR。

发布协议 v3 用于正式公共资料包，贡献请求仍使用 v1/v2，不能把整份私人 `.nexttime` 上传为贡献。维护配置及单维护者管理例外见 [GitHub 设置](docs/github-setup.md)。
