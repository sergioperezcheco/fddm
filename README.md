# fddm

房东的猫公共资料目录：现场演出、歌曲、录音版本、专辑、歌单和有明确分发依据的歌词。资料经审核后进入公共基线，客户端可下载全量快照或增量。个人到场状态、笔记、回忆、照片及 `.nexttime` 文件不存入本仓库。

当前交付包含数据 Schema、公开腾讯文档只读导入器、待审差异与三方合并、公共记录校验、快照/增量构建及验证。2026-11-30 按维护者指示采纳首批本地基线：595 场演出、1 条艺人、1 条来源。地区、城市及分类与 PWA 初始资料对齐，7 场线上活动和已知畸形链接已修正。来源及第三方权利声明保留；本地采纳不构成对原始文档或媒体的重新许可。尚未发布线上资料版本，也未实现 NextTime 客户端接入或 GitHub App 贡献入口。

## 一级目录

```text
.github/              PR 校验、贡献模板与审核责任
config/               公开来源与字段映射配置
data/                 已审核公共基线；一条记录一个 UUID 文件
docs/                 仓库设计、操作说明与验证记录
imports/              审核后采纳的来源身份映射与审核记录
LICENSES/             完整许可证文本
protocols/nexttime/    私人内容及导入导出包格式说明（仅规范）
schemas/              公共记录/发布/贡献协议及私人内容/包的 JSON Schema
scripts/              导入、审核应用、校验、发布和验证工具
tests/                自创测试数据与自动测试
```

`review/` 和 `dist/` 是命令生成的本地忽略目录，不提交 Git。项目根目录中的 NextTime 代码、原始工作簿及私人资料不属于此仓库。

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

空目录不会生成正式快照。`--previous` 可接受逗号分隔的多个旧 manifest，最多 30 个。工具不执行 Git push、不发布 GitHub Release、不更新远端频道。哈希验证用于发现损坏，并非作者签名；客户端还必须固定可信下载源。

## 资料与协议

- [公共资料仓库设计](docs/公共资料仓库设计.md)：目录、记录、审核、同步、私人存储和包格式的完整目标规范。
- [发布和增量](docs/releases.md)：版本、摘要、墓碑、构建与下载流程。
- [NextTime 包格式](protocols/nexttime/README.md)：NTIME002 字节格式、四种分享范围和私人数据边界。
- [资料政策](DATA_POLICY.md)：歌词、第三方素材、来源署名及撤回。

## 许可证

代码、JSON Schema、测试与配置采用 **Apache-2.0**；原创文档及有权授权的原创数据编排采用 **CC BY 4.0**。第三方内容依各自许可，私人内容不因公开 Schema 而获得任何公开授权。具体范围见 [LICENSE](LICENSE)；历史 GPL-3.0 授权仍保留在原提交中。
