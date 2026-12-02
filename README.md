# 房东的猫乐队公共资料库

房东的猫公共资料目录：现场演出、歌曲、录音版本、专辑、歌单和有明确分发依据的歌词。资料经审核后进入公共基线，客户端可下载全量快照或增量。个人到场状态、笔记、回忆及私人照片不进入公共资料。Git 源码不存 `.nexttime` 二进制；经过校验的公共包发布在 GitHub Release 附件中。

当前交付包含数据 Schema、公开腾讯文档只读导入器、待审差异与三方合并、公共记录校验、快照/增量构建及验证，以及 NextTime 双分区打包、校验、解包、公共提取和旧 NTIME002 迁移。2026-11-30 按维护者指示采纳首批本地基线：595 场演出、1 条艺人、1 条来源。地区、城市及分类与 PWA 初始资料对齐，7 场线上活动和已知畸形链接已修正。来源及第三方权利声明保留；本地采纳不构成对原始文档或媒体的重新许可。正式发布采用 `catalog-r<版本号>` 标签、发布协议 v3、公共 `.nexttime` 包和快照/增量。NextTime 客户端自动订阅、Cloudflare 镜像和 GitHub App 贡献入口尚未接入。

## 特别致谢

- 腾讯文档《[房东的猫演出现场记录等资料全集](https://docs.qq.com/sheet/DQ3JmbHROUWVvSUVo)》（主要维护者：蛋黄猫、Ray）

## 下载公共资料

- [最新正式版本和发布说明](https://github.com/solar-42/fddm/releases/latest)
- [固定订阅入口 latest.json](https://github.com/solar-42/fddm/releases/latest/download/latest.json)

在最新版本页面的 Assets 中下载 `fddm-public-r<版本号>.nexttime`。2026-12-02 起的新发布使用带版本号的附件名；已发布的 r1–r3 保留原名 `fddm-public.nexttime`。请通过版本页面或 `latest.json` 确认版本，不再使用固定的完整包附件地址。

完整包使用 NTIME002 / content v3，包含全部公共记录、墓碑和当前可分发图片，私人分区为 null。首个正式版本 [catalog-r1](https://github.com/solar-42/fddm/releases/tag/catalog-r1) 已于 2026-11-30（北京时间）发布：597 条记录，无实际图片、歌曲/专辑实体和歌词正文；歌单仍随演出记录保存。需支持新版格式的客户端或本仓库 CLI 才能读取，现有 PWA/Swift 界面尚未适配。

订阅方读取 latest，再按具体版本取得 manifest；核对摘要后下载快照或匹配本地基线的增量。不得用朋友分享包自报的版本号作为可信基线。详见 [发布与下载](docs/releases.md)。

## 一级目录

```text
.github/              PR 校验、贡献模板与审核责任
config/               公开来源与字段映射配置
data/                 已审核公共基线；一条记录一个 UUID 文件
docs/                 仓库设计、操作说明与验证记录
imports/              审核后采纳的来源身份映射与审核记录
LICENSES/             完整许可证文本
protocols/nexttime/    双分区包、私人内容及转换命令说明
schemas/              公共记录/发布/贡献协议及私人内容/包的 JSON Schema
scripts/              导入、审核应用、校验、发布及 NextTime 转换工具
tests/                自创测试数据与自动测试
```

`review/`、`media-staging/` 和 `dist/` 是命令生成的本地忽略目录，不提交 Git。项目根目录中的 NextTime 代码、原始工作簿及私人资料不属于此仓库。

## 本地使用

需要 Node.js 22 或更新版本、npm、Git。

```sh
npm ci
npm test
npm run validate
npm run check:repository

# 读取公开在线文档，输出全新待审目录
npm run import:tencent -- --out review/tencent-001
```

查看 `review/tencent-001/report.json` 的差异、冲突、警告和缺失项。每条候选都需要资料及来源权利审核；文档可公开阅读不等于原作者授予 CC BY。完整审核/采纳/PR 流程见 [腾讯导入](docs/tencent-import.md) 与 [贡献说明](CONTRIBUTING.md)。

```sh
# data 中已有经审核记录后：只构建本地产物
npm run build -- --version 1 --out dist
npm run verify -- --manifest dist/releases/1/manifest.json --channel dist/latest.json

# 变更已审核并已递增记录 revision 后，生成相对第 1 版的累积增量
npm run build -- --version 2 --out dist --previous dist/releases/1/manifest.json
npm run verify -- --manifest dist/releases/2/manifest.json --previous dist/releases/1/manifest.json
```

`build` 生成发布协议 v3、公共包和快照/增量；上述命令只写本地产物。`--previous` 支持最多 30 个旧 manifest。空基线、未显式声明的无变化发布、缺少图片、私有分区或完整性错误都会阻止发布。哈希不是作者签名，客户端仍需固定可信下载源。

## 维护者发布

审核改动并合入 main，确认 CI 通过后，在 Actions → **Publish public catalog** → Run workflow 中选择 main，输入新版本整数与更新说明。流水线会测试、恢复历史基线、构建、创建草稿、上传、下载回验，然后发布为 Latest。完整包附件自动命名为 `fddm-public-r<版本号>.nexttime`，发布说明使用同一文件名。首次输入 `1`；后续使用更大的未公开版本号，普通发布要求资料有变化。仅调整分发文件名或打包方式时，可在 `repackage_from` 填入当前最新版本号；工具强制核对公共记录与该版完全一致。

本地可先演练（要求工作树干净且 HEAD 等于远端 main）：

```sh
npm run release:github -- --version 2 --summary '修正演出资料' --mode prepare
# 确认已审核且需要正式发布时：
npm run release:github -- --version 2 --summary '修正演出资料' --mode publish
# 仅重新打包：例如沿用 r3 全部资料发布 r4
npm run release:github -- --version 4 --repackage-from 3 --summary '沿用 r3 数据，完整包改用带版本号文件名' --mode prepare
```

新图片需在本地以 `--media-root media-staging` 提供获准字节；GitHub 托管运行器只能复用上次发布已有图片，缺图会停止。日常优先使用串行工作流；不要同时在本地与 Actions 发布。失败草稿按同一提交和说明重跑，脚本仅补齐缺失附件并验证已有附件，绝不覆盖。完整流程及仓库保护配置见 [发布指南](docs/releases.md) 和 [GitHub 设置](docs/github-setup.md)。

## NextTime 公共包

```sh
npm run nexttime:pack -- --data data --out dist/fddm-public.nexttime
npm run nexttime:verify -- --file dist/fddm-public.nexttime
npm run nexttime:unpack -- --file dist/fddm-public.nexttime --out review/nexttime-import
```

有公共图片时需提供 `--public-media-root`，并包含全部变体字节；缺失时不会生成不完整包。组合包、私人包及公共提取见 [操作说明](protocols/nexttime/README.md)。解包只写全新目录，审核后才能合入正式 data。

## 资料与协议

- [公共资料仓库设计](docs/公共资料仓库设计.md)：目录、记录、审核、同步、私人存储和包格式的完整目标规范。
- [发布和增量](docs/releases.md)：版本、摘要、墓碑、构建与下载流程。
- [公共图片模型](docs/public-media.md)：封面、现场照片、暂存、发布验证、增量和 NextTime 映射。
- [NextTime 包格式](protocols/nexttime/README.md)：NTIME002 双分区、无损转换命令、旧版迁移和私人数据边界。
- [资料政策](DATA_POLICY.md)：歌词、第三方素材、来源署名及撤回。

## 许可证

代码、JSON Schema、测试与配置采用 **Apache-2.0**；原创文档及有权授权的原创数据编排采用 **CC BY 4.0**。第三方内容依各自许可，私人内容不因公开 Schema 而获得任何公开授权。具体范围见 [LICENSE](LICENSE)；历史 GPL-3.0 授权仍保留在原提交中。
