# 公共资料版本发布与持续更新

正式版本采用独立整数 `releaseVersion`，标签为 `catalog-r1`、`catalog-r2`。单条记录的 `revision`、公共记录 Schema、发布协议和 NextTime 内容版本彼此独立。数据先审核进入 main，再生成正式版本。普通发布要求资料有变化；仅调整分发方式时可显式重新打包，公共记录必须与当前最新版本完全一致。删除使用同 ID 墓碑，不让旧 ID 静默消失。

## 下载入口

- 最新正式版：https://github.com/solar-42/fddm/releases/latest
- 完整公共包：在最新正式版页面的 Assets 中下载 `fddm-public-r<releaseVersion>.nexttime`。
- 固定订阅入口：https://github.com/solar-42/fddm/releases/latest/download/latest.json

读取一次 latest 后固定其中 releaseVersion，后续使用具体标签下载：`https://github.com/solar-42/fddm/releases/download/catalog-r<releaseVersion>/<附件名>`。禁止对每个文件重复使用 latest，以免下载时跨越版本。

GitHub Release 附件名不能带目录。可信下载器按下表映射逻辑路径，不接受清单中的任意远端 URL：

| 清单/记录逻辑路径 | 当前版本的 Release 附件名 |
| --- | --- |
| `releases/42/manifest.json` | `manifest.json` |
| `releases/42/snapshot.ndjson.gz` | `snapshot.ndjson.gz` |
| `releases/42/delta-from-41.ndjson.gz` | `delta-from-41.ndjson.gz` |
| `releases/42/fddm-public.nexttime` | `fddm-public-r42.nexttime` |
| `media/sha256/ab/<hash>.jpg` | `<hash>.jpg` |

每版携带该版所有当前 hosted 图片，客户端按 hash 复用本地缓存。GitHub 首版负责分发；Cloudflare 同源镜像尚未部署，PWA 的 GitHub 重定向/CORS 和网络可用性仍需实测。公共下载不需要用户 GitHub 登录，客户端不得内置 GitHub Token。

2026-12-02 起的新发布为完整包附件添加版本号，具体下载地址为 `https://github.com/solar-42/fddm/releases/download/catalog-r<releaseVersion>/fddm-public-r<releaseVersion>.nexttime`。已发布的 r1–r3 保留 `fddm-public.nexttime`，其附件、清单和标签不改写。旧版本按既有附件名下载；新版本按上表映射。`latest.json`、manifest、snapshot、delta 和图片附件的名称规则保持原样。

manifest 的 `publicPackage.path` 与本地 `build` 的逻辑目录继续使用 `releases/<releaseVersion>/fddm-public.nexttime`，保持发布协议 v3 和现有客户端校验兼容。发布器将经过验证的文件复制到本次输出目录的 `github-upload/`，用带版本号的 basename 上传；`--mode prepare` 也会生成该目录供检查。回读时按映射恢复逻辑目录，再校验全部摘要。手动下载后，`nexttime:verify` 可直接校验带版本号的包；使用 `verify` 校验整版时，应先按表恢复逻辑目录。文件名变化不改变包字节、Schema 或摘要。

## 发布协议 v3

`schemas/v3/protocol.schema.json` 定义 channel 和 manifest。v1/v2 保留读取；贡献协议仍按公共记录类型使用 v1/v2，不因发布协议升级而改动。

channel 保留 datasetId、releaseVersion 和 manifest 的 path/bytes/sha256，protocolVersion 为 3。manifest 保留来源提交、固定 publishedAt、summary、记录统计、stateSha256、snapshot、deltas，并总是包含 media 汇总与 publicPackage。

publicPackage 必须具有：

| 字段 | 约束 |
| --- | --- |
| path | `releases/<releaseVersion>/fddm-public.nexttime` |
| bytes、sha256 | 完整文件实际字节数及 SHA-256 |
| containerVersion、contentSchemaVersion | 2、3 |
| scope | `public_catalog` |
| recordSetSha256 | 必须等于 manifest.stateSha256 |

验证器读取完整包，要求私人分区为 null、datasetId 一致、完整公共状态与快照一致，逐个验证图片字节。普通分享包即使声明 `coverage=full`，也不自动具有正式版本身份。导入官方包后，客户端还要经固定可信入口核对该版本 manifest 和包摘要，才能保存订阅游标。

当前包内容无需添加 releaseVersion：外部发布清单绑定包，避免相互嵌套摘要。单个包仍可离线校验内部完整性，但离线校验本身不证明发布者身份。

## 全量、增量与摘要

原始记录为 `data/<kind目录>/<uuid>.json`。snapshot/delta 使用 RFC 8785 JCS，一行完整记录、按 ID 排序、LF 结尾，再 gzip；不是字段 JSON Patch。

- `recordHash`：整条 JCS 记录的 SHA-256。
- `stateSha256`：按 ID 排序后拼接 `id + TAB + recordHash + LF`，对全部记录（含墓碑）计算 SHA-256。
- 文件 `sha256`：实际下载字节的摘要；gzip 在解压前验证，清单同时记录确切解压字节数。

每版最多提供最近 30 个成功版本到本版的直接累计增量。增量不小于全量时省略；客户端自然退回全量。30 是项目策略，不是 GitHub 限制。每份增量在构建时模拟应用，并与目标完整状态比对。

客户端仅在本地版本和 stateSha256 都匹配 fromVersion/fromStateSha256 时采用增量，否则使用快照。下载、校验和应用都在暂存代次完成，验证记录数、引用和目标状态后原子切换公共代次及游标。失败继续使用旧资料。个人回忆、到场标记、私人媒体、覆盖及待提交贡献不被公共更新覆盖。

客户端策略：启动/回到前台时检查，上次检查不足 6 小时则跳过；提供手动检查，失败退避，离线沿用本地；可利用 HTTP 缓存验证。未知发布/记录/包版本必须在写入前拒绝并提示更新 App。客户端同步事务、下载恢复、图片缓存 UI 还未实现。

## 本地构建与验证

```sh
npm ci --ignore-scripts
npm test
npm run validate
npm run check:repository

# 指定新输出目录；有图片时补 --media-root media-staging
npm run build -- --version 1 --out dist/local-r1 --published-at 2026-11-30T00:00:00Z
npm run verify -- --manifest dist/local-r1/releases/1/manifest.json --channel dist/local-r1/latest.json

# 已有第一版后，第二版至少包含当前频道基线
npm run build -- --version 2 --out dist/local-r1 --previous dist/local-r1/releases/1/manifest.json
npm run verify -- --manifest dist/local-r1/releases/2/manifest.json --previous dist/local-r1/releases/1/manifest.json --channel dist/local-r1/latest.json
```

输出含 latest、版本目录中的 manifest、snapshot、fddm-public.nexttime、适用的 delta，以及 media/sha256。`--previous` 用逗号分隔旧 manifest，必须同时保存相应快照和增量。已有频道时，必须包含其精确 manifest，防止拿过时基线误删后续记录。历史基线不要求旧图片或旧完整包，以允许素材撤回。

`build` 默认记录当前 HEAD 为 sourceCommit；本地草稿可以构建，但正式发布必须来自已提交、已推送、干净的 main。CLI `verify` 默认校验包及全部当前图片；`--media-mode metadata` 只省略独立图片文件校验，仍验证完整包，不能作为上线图片全部下载验收结果。

固定记录、版本、sourceCommit、publishedAt、summary 和工具链可得到相同产物。官方 GitHub 脚本将提交时间规范化为 UTC，作为固定清单时间和 package.createdAt；GitHub 的 published_at 记录真正上线时间。packageId 由固定发布身份生成 UUIDv5；不是用户身份或随机会话标识。

## GitHub 发布操作

首选 Actions → **Publish public catalog** → Run workflow → main，输入 version 和 summary。此工作流仅手动触发，不从 PR 或腾讯文档自动发布；相同仓库发布串行执行。

流程：检查已推送 main → 测试/数据/仓库扫描 → 取得最新正式频道和最多 30 个旧基线 → 构建 → 验证 → 按附件名暂存并校验待上传文件 → 保留标签 → 创建 Draft Release → 上传 → 下载全部附件、恢复逻辑目录、逐字节摘要比对并重新验证 → 检查 Latest 未被其他发布改变 → 正式发布并设为 Latest。

流水线只在发布步骤向 `gh` 传入临时 GITHUB_TOKEN；没有长期个人 Token Secret。PR 校验使用只读权限和可信基线验证器，不运行拥有发布凭据的贡献者脚本。仓库配置见 [GitHub 设置](github-setup.md)。

本地 GitHub CLI 也可执行：

```sh
# 先演练：读取 GitHub 历史并生成新本地产物，不写 GitHub
npm run release:github -- --version 2 --summary '本次已审核的资料变化' --mode prepare
# 正式发布：已具备本仓库写权限的 gh 登录
npm run release:github -- --version 2 --summary '本次已审核的资料变化' --mode publish
```

默认输出全新 `dist/github-release-*`。GitHub 按标签接口不返回草稿，发布器通过已认证的发布列表查找草稿。修复发布工具后，可从最新 main 重试已有草稿：只恢复预留标签所指祖先提交的 data 与时间，不采用新 main 的资料；重新构建必须与草稿说明中的状态/包摘要及已有附件一致，否则停止。标签不移动。新图片在本地另加 `--media-root media-staging`；运行器只能自动复用上一正式版的同摘要图片，不从来源页面抓取。不要同时本地和 Actions 发布。工作流的串行锁约束 Actions，外部维护者仍应避免并发；脚本在提交前再次核对频道并拒绝同版本覆盖。

## 仅重新打包

当公共记录不变，但需要新的附件名称或打包方式时，在工作流中设置新 `version`、说明原因的 `summary`，并将可选 `repackage_from` 填为当前最新正式版的整数版本号。例如沿用 r3 发布 r4：`version=4`、`repackage_from=3`，新附件为 `fddm-public-r4.nexttime`。普通发布留空此字段，继续拒绝无变化发布。

本地构建和 GitHub 发布命令都支持 `--repackage-from 3`；`build` 仍须用 `--previous` 提供当前基线，`release:github` 自动下载并验证历史基线。例如：

```sh
npm run release:github -- --version 4 --repackage-from 3 --summary '沿用 r3 数据，完整包改用带版本号文件名' --mode prepare
# 使用相同参数，将 prepare 改为 publish 执行正式发布
```

重新打包只接受最新基线，且要求全部公共记录（含 revision、墓碑、图片描述）的 `stateSha256` 不变；有数据变更时必须使用普通发布。新版本保留相同记录与快照内容，版本清单、来源提交、包身份和创建时间可以变化，因此完整包 SHA-256 可以不同。旧标签、附件和记录不改写，私人分区仍为 null。

没有变更的来源版本不生成空增量；其他旧版本到本版的有效累计增量继续提供。客户端若没有适用增量，按现有协议使用快照更新订阅游标，无需更改 Schema。草稿重试应保留原 `repackage_from`、summary 和版本号。

## 失败、撤回与限制

- 校验失败不上传或发布；上传失败留下草稿，latest 保持旧版。
- 同一来源提交、summary、版本重跑可复现相同字节，仅上传缺失附件；已有附件全部下载核对，绝不使用 `--clobber`。
- 已发布内容不能重写；修正使用更高版本。不可恢复的草稿/标签需维护者检查后处理，号码不用于其他内容。
- 需要撤回素材时发布新版本，清理旧公共附件/镜像并保留版本号。客户端遇到旧附件 404 时重新获取最新可信快照。首版不启用平台 Immutable Releases，Git 历史和已下载副本不能远程保证删除。
- 当前 GitHub 适配器要求单附件小于 2 GiB、单 Release 最多 1000 附件，超限中止而非遗漏图片。大规模图片库需要显式升级到公共对象存储/分卷方案。
- 本地快照验证器每文件解压上限 64 MiB；NextTime JCS 清单上限 16 MiB、容器上限 4 GiB，但 GitHub 分发另受更严格的单附件限制。
- SHA-256 是完整性验证，不是签名。信任根为固定 HTTPS 仓库/分发端点和受控发布流程；独立签名、密钥轮换、PWA 自动同步及 Cloudflare 镜像尚未部署。
