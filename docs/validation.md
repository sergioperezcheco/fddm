# 首轮验证记录

日期：2026-11-29。本地环境 Node.js v26.13.1、npm 11.20.0；CI 配置 Node.js 22，远端 CI 尚未实际运行。

## 已执行

- 最终本地自动测试 23/23 通过；公共数据校验、60 个公共仓库文件检查及 `git diff --check` 通过。
- 自动测试覆盖公共实体和引用、revision/墓碑、日期与字段语义、JSON 重复键、规范摘要、完整/损坏源响应、端点限制、重复导入与顺序变化、来源修正冲突、来源缺行保留、明确新身份、审核批准/过期基线、累计增量/损坏包、不可变版本、当前频道基线连续性、私人文件扫描和 NextTime Schema 自创样例。
- 自创 8 类公共记录以 CLI 完成 validate → build release 1 → verify（含 latest 与 manifest 摘要）。不以测试资料填充正式 data。
- NextTime 自创 manifest 通过 package-v2 Schema，contentSha256 与 JCS 内容匹配；不代表生产容器读写器已实现。
- 公开腾讯文档在线读取成功：工作表 596 行含表头、37 列；595 场演出，原表首日 2013-11-15、末日 2026-11-29，解析 576 个链接。首次导入报告的源修订为 4219。
- 转换得到 597 条候选：595 event、1 source、1 artist。公共 schema/引用校验通过；154 个类型待确认、1 个不符合要求的链接省略。候选保存在本机被忽略的 review/，不进入公共 Git。
- 使用第一次候选记录与候选映射，再次在线导入：0 changes、0 conflicts、0 missing。该验证没有把候选视为正式已审核基线。
- `npm audit --omit=dev` 返回 0 vulnerabilities（仅表示当次依赖数据库检查结果）。

可在本地重跑：

```sh
npm ci --ignore-scripts
npm test
npm run validate
npm run check:repository
npm audit --omit=dev
```

## 边界

2026-11-29 的初始 data 为空；2026-11-30 的本地采纳结果见末节。尚无正式公共发布包。在线文档会变化，行数、链接数和源修订不是固定协议保证。腾讯底层格式为兼容适配，结构变化时需维护。

GitHub 工作流只做模板与本地命令验证，未远端执行；main 保护、GitHub Release、CDN、签名和 App 接入未配置。审核应用脚本不提供多人并发事务或断电自动恢复；使用前保持 Git 工作树可审查，一次一个写操作。PWA/Swift 的 NTIME002 编解码、旧格式迁移和真机验收未在本轮实施。

独立代理审查因任务正文传递失败，未形成审查结论。主任务继续复核，修复了误用旧发布基线可能遗漏新记录的问题，并以两项先失败后通过的回归用例验证；不将这次自检表述为独立审查通过。

初始验证时，仓库由原远端克隆，origin 保留，未 push。本机未配置明确的 Git 作者姓名/邮箱，当时没有使用机器回退身份创建提交；成果保留为本地待提交变更。后续提交准备见末节。

## 分类对齐验证（2026-11-30）

按维护者要求，腾讯导入分类配置与 NextTime PWA 初始资料对齐。593 场共有记录逐条分类一致；在线来源另有 2026-11-28 重庆、2026-11-29 深圳两场，均按相同规则归为音乐节。

- 全部 595 场：巡演专场 126、音乐节 295、晚会商演 174。
- 原 154 条类型警告：巡演专场 14、音乐节 3、晚会商演 137。另纠正原宽泛关键词误判的 13 场巡演嘉宾，共 30 场分类发生改变。
- 再次在线读取源修订 4219，规范来源摘要与首次读取一致。595 场稳定 ID 不变，除 performanceType 外的演出 data 字段不变。
- 新候选位于被 Git 忽略的 review/tencent-pwa-types-2026-11-30/，分类比对证据为 classification-check.json；0 冲突、0 缺失，0 类型警告，只剩 2019-07-13 黄山场次 1 条链接省略警告。此前待审目录保留作历史对照。
- 自动测试 25/25 通过；新增用例覆盖 PWA 分类与巡演嘉宾边界、Finder 元数据不阻断资料读取。私人包仍拒绝读取，.DS_Store 仍禁止提交公共仓库。

本次完成分类规则调整与候选再生成；资料来源审核及正式 data 的采纳状态未改变。

## 首批本地采纳（2026-11-30）

维护者明确要求按 PWA 修正地区、城市、线上活动及已修复链接，并直接合并到本地 data。该指令作为本次采纳依据写入 imports/reviews/，保留来源与第三方权利声明，不宣称获得对原始在线文档或媒体的重新许可。

- 已应用 597 条记录：595 event、1 artist、1 source；595 场全部有 PWA 地区标签，588 场有城市，7 场线上城市为空且 mode=online。
- 沿用 PWA 修复后的黄山短链接，并兼容在线原文形式；保留在线资料中的完整片段地址；小红书笔记去除分享参数。共保存 577 条来源链接。
- 入库前核对源修订 4219、规范来源摘要与已核对候选相同。593 场与 PWA 地区、城市、分类及去除首尾空格后的歌单一致；全部 595 场 ID 保持不变，变更限于 location.region/city/mode 和明确处理的链接。
- 报告摘要：`8c54d124187598c41cef68a40b33a66c20b89571e24e4b1973a765fa1ab8fba5`；采纳状态摘要：`4010586ec6aabdfec708e7cfd14415e52fba4088fe4286aef5547a2df8608ec0`。
- 以正式 data 和 imports/tencent-map.json 再次在线导入：0 changes、0 conflicts、0 warnings、0 missing。后续修正继续走待审流程。
- 自动测试 31/31 通过，公共记录验证 597 条通过，仓库文件检查 659 个通过。新增回归覆盖地区城市、线上活动、精确链接修复、分享参数清理及聚合映射体积限制。

该采纳步骤只合入本地 data，当时没有 Git commit／push，也没有发布 GitHub Release。原工作簿和 PWA 初始资料未修改。

## 首次公共提交准备（2026-11-30）

维护者随后明确授权提交并推送至 solar-42/fddm。提交沿用仓库原始提交的作者署名，不修改全局 Git 配置；只包含独立 fddm 仓库的公共文件，review、dist、原始工作簿及个人内容不纳入提交。远端推送结果以 Git 提交历史为准，GitHub Actions 结果以对应运行记录为准。此次提交不创建 GitHub Release，也不配置发布频道。

## 公共图片模型扩展验证（2026-11-30）

- 本地全量自动测试 48/48 通过；597 条正式公共记录校验、675 个公共仓库文件检查及 `git diff --check` 通过。
- 图片用例覆盖 v1/v2 混合集合，演出/专辑/艺人封面引用，许可和变体限制，撤回与版本降级拒绝，图片摘要/大小/尺寸/MIME 校验和符号链接拒绝，v1→v2 增量，替换图片，撤回后旧图片缺失，以及失败更新保留原频道并允许重试。
- 腾讯来源更新保留手工增加的 v2 图片字段；v2 贡献包接受图片元数据，v1 拒绝该扩展。暂存 CLI 用自创单像素图片验证，未下载或添加真实第三方图片。
- NextTime 图片映射、精确快照/资产关系、署名、旧版本拒绝、本地缓存状态和两份自创 JSON 示例通过校验。这些检查不等于完整 NTIME002 文件读写或 data 往返验证。
- 对正式 data 以 CLI 构建并验证 release 1，输出在被忽略的 `dist/public-media-validation-VYzNrW/`；597 条记录、0 图片文件，仍使用 protocolVersion=1。状态摘要仍为 `4010586ec6aabdfec708e7cfd14415e52fba4088fe4286aef5547a2df8608ec0`。
- 与当前 HEAD 比较，正式 data JSON、imports/tencent-map.json、v1 公共 Schema 和旧 NextTime Schema 均未改变。新增模型不批量重写既有记录。

本轮独立审查代理两次未收到可读任务正文，因此没有独立审查结论；上述结果来自主任务自查和本地自动测试。新增修改尚未提交或推送，未运行对应远端 CI。公共图片服务部署、PWA/Swift 接入、完整 NTIME002 编解码器与公共目录无损归档仍未实施，详见设计 §28–29。


## NextTime 双分区转换验证（2026-11-30）

- 新增 content v3、public/private partition v1 和 package-v2-content-v3 四份 Schema，保留旧公共与 NextTime Schema；容器继续使用 NTIME002。
- Node.js v26.13.1 与 v22.23.5 各完成全量 71/71 测试，0 失败、0 跳过；597 条正式记录验证通过。新增 23 项覆盖公共/私人/组合包、全分类与墓碑、全部图片变体、同摘要跨分区隔离、私人文字/媒体剥离、历史基线及回忆保留、旧 content 1/2 含媒体迁移、多块字节读写、引用与范围错误、未知版本、非法文件头/长度/尾随数据、摘要篡改、非普通文件与符号链接拒绝、输出不覆盖。
- 文件头高位字节误判和 FIFO 输入阻塞均先通过失败用例复现，再修复并完成两种 Node 版本全量回归。
- 实际 CLI 对当前 data 完成 pack → verify → unpack → repack。生成 `dist/nexttime-v3-validation-z0iKQ4/fddm-public.nexttime`，大小 1,525,091 字节，含 597 条公共记录、0 媒体条目，私人分区为 null。
- 解包后公共记录逐条 JSON 值一致，状态摘要仍为 `4010586ec6aabdfec708e7cfd14415e52fba4088fe4286aef5547a2df8608ec0`；再次打包的 content 也完全一致。包 UUID/生成时间可变，不要求整包字节相同。证据为同目录 `roundtrip-report.json`。
- 对比 HEAD，data JSON、imports/tencent-map.json、旧公共 v1 Schema、旧 content-v1/package-v2 Schema 未变。原工作簿、testdata 和 App 实现未修改。
- 公共仓库检查 688 个文件通过；生成包、解包副本和临时媒体均位于忽略的 dist 或临时目录，未纳入公共 Git。文档中的组合包 JSON 示例为自创数据，不含真实私人内容。

本轮再次尝试独立代码审查，但代理未收到可读取的任务正文，未形成独立结论。CLI 已实现，PWA/Swift 客户端导入、用户采纳事务和云端接入尚未实施；不把仓库测试等同于 App 验收。修改仍保留为本地未提交内容，未推送或执行对应远端 CI。

## 公共发布协议 v3 与首发准备（2026-11-30）

新增 v3 channel/manifest、公共包绑定、确定性构建、GitHub 扁平附件映射和手动串行发布工作流。完整公共包与快照必须同状态，私人分区为 null；草稿附件回读校验通过后才正式发布为 Latest。

本地 Node 26.13.1 与 Node 22 测试均为 83/83 通过，无跳过；597 条公共记录校验通过，698 个仓库文件检查通过，git diff --check 通过。与 65c33eb 比较，data/**/*.json、imports/tencent-map.json、v1 Schema 和旧 NextTime v1 Schema 完全未改。新增 12 个测试覆盖正式包绑定、私有分区拒绝、包损坏/状态替换、确定性重建、基线连续性、v1→v3、媒体完整性与下载路径限制。

独立审查调用再次因代理收到的任务正文缺失而未形成结论，不声称独立审查通过；本轮证据来自实际代码自查和自动测试。首发真实 GitHub 运行与保护配置需在推送后回读，结果追加在后续段落。PWA/Swift 自动订阅、Cloudflare 镜像和独立签名不属于已交付能力。


### 首轮远端发布发现与修复

远端验证工作流 46294330473 成功，83 个测试通过；main 直接推送场景按设计跳过 trusted-data-validation（该检查只在 PR 执行）。首轮发布工作流 46294422972 在创建草稿后失败：GitHub `releases/tags/catalog-r1` 对草稿返回 404，而已认证的 releases 列表可返回草稿。此时附件数为 0，尚无正式发布。

修复为从已认证的发布列表查找精确标签；新增草稿查找与保留原来源 data 的恢复测试。已预留的 catalog-r1 继续指向 7290bd8f0e47a563db92f37ab0de3d2ed9611360，修复工具从最新 main 执行时只恢复该祖先提交的资料和时间，逐一对比草稿说明/已有附件，禁止标签移动或内容替换。发布前测试增加到 85 项。


### catalog-r1 正式发布及 GitHub 设置验收

北京时间 2026-11-30 02:21:29（GitHub UTC 2026-11-29T18:21:29Z）发布 `catalog-r1`，为正式 Latest，非草稿、非预发布。标签及 manifest.sourceCommit 保持 7290bd8f0e47a563db92f37ab0de3d2ed9611360；修复后的发布工具提交为 32cdb23fdcba4c31aebb126f7bf64db1a332fb88。

- Release：https://github.com/solar-42/fddm/releases/tag/catalog-r1
- 成功发布工作流：https://github.com/solar-42/fddm/actions/runs/46294729450
- 修复后 CI：https://github.com/solar-42/fddm/actions/runs/46294660740
- 发布工作流 Node 22：85/85 测试通过，597 条记录验证、698 个仓库文件检查通过。

| 附件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| fddm-public.nexttime | 1525091 | f0bb996d4e05424d6de0d4c3e2b0ca1c41bc45ad1cf8c37b501dcb4b66d83c23 |
| snapshot.ndjson.gz | 193363 | 384060f42e14b0eb4d7d48cb66fce11beed3847571e72f87a52bad7d8e0e0115 |
| manifest.json | 1016 | 1600e80562d134356234f17b8c6649b146eaffac6bd3b84cf4cd2d5401b96280 |
| latest.json | 221 | 7c14a99bdd424b516c63e8b9e7eef651d95224b619413e790e605fff56e267a5 |

状态摘要为 `4010586ec6aabdfec708e7cfd14415e52fba4088fe4286aef5547a2df8608ec0`。包含 595 event、1 artist、1 source，无实际媒体条目，private=null；首版 previousReleaseVersion=null、deltas=[]。本机下载正式附件后 verify 成功，解包后的全部 JSON 信息与 data 精确相等。证据保存在忽略目录 `dist/gh-public-r1-download/report.json`。

无认证 curl 对固定 latest.json 和完整包返回 HTTP 200，字节和摘要与认证回读完全相同。系统 Python urllib 曾停在 TLS 握手，已停止该探测并用 curl/gh 完成实测；不将此视为 PWA 浏览器 CORS 验收。

已生效并回读：main 严格要求 proposed-tools/trusted-data-validation、1 个批准、CODEOWNERS、撤销旧批准和解决讨论；禁止强推/删除；保留单维护者管理员例外。Actions 默认只读、禁止代批 PR、只允许 GitHub 官方 Actions、要求 SHA 固定；合并后自动删除分支。Immutable Releases 未启用，未创建 Pages/Cloudflare 资源或长期 Token Secret。

首次部署和发布修复由用户明确授权直接推送 main，GitHub 如实报告使用了管理员保护例外。后续贡献通过 PR 审核；维护者自己无法批准自己的 PR，应核验检查后明确使用管理员合并权限。该配置不构成双人审核。

后续发布演练：在正式 r1 上尝试 --version 2 --mode prepare，远端历史基线恢复及校验成功，随后因状态未变化以 `Catalog unchanged; no release needed` 拒绝，未写新标签或 Release。
