# NextTime 包格式与双分区转换

当前仓库 CLI 支持 NTIME002 容器的 content v3：公共资料与私人内容分区保存、独立校验，可单独打包和提取。公共仓库只保存协议、Schema、工具及自创示例，真实私人内容和 `.nexttime` 文件均不提交 Git。完整约束见 [双分区规范](../../docs/nexttime-partitions.md) 和 [设计 §30](../../docs/公共资料仓库设计.md)。

## 分区与 Schema

| 模式 | public | private | 用途 |
| --- | --- | --- | --- |
| public_catalog | 完整记录集合及公共图片 | null | 公共资料归档、data 往返 |
| private_content | null | 个人内容及采用的历史基线 | 私人导出、旧包迁移 |
| combined | 完整记录集合及公共图片 | 个人内容及采用的历史基线 | 同包保存两类信息 |

`content-v3.schema.json` 组合 `public-partition-v1.schema.json` 和 `private-partition-v1.schema.json`；清单用 `package-v2-content-v3.schema.json`。公共记录继续复用 v1/v2 record Schema，包括墓碑；无需创建演出才能保存歌曲或专辑资料。public.coverage=full 表示完整保存输入 data，不代表自动确认它是远端最新或受信任版本。

private.content 复用 content-v2 的 authors、events、memories、assets、overrides、publicSnapshots、eventBindings，保留本地事件身份及私人修正。publicSnapshots 是个人采用时的精确历史基线，可以不构成完整公共目录；公共分区更新或撤销不改写这些副本。私人分区中的快照不会被反向提取进公共 data。

私人分区保留既有 public_event/full_event/fragments/library_export 四种内容选择范围和 rootEventIds；包的 scope 表示分区组合，两者不能混用。私人内容中的公共图片 asset.publicSource 保留精确来源与变体，私人自建资产为 null。每个资产必须被本分区内容引用，公共来源资产必须带对应快照；用户作者署名不等于已验证登录身份。

## NTIME002 字节布局

| 字节 | 内容 |
| --- | --- |
| 8 | 精确 ASCII 字节 NTIME002 |
| 8 | UInt64BE，清单 UTF-8 字节长度 M |
| M | JCS 编码 manifest，内嵌两个分区 |
| Σ entries.bytes | 按 entries 顺序连接的媒体原始字节 |
| 32 | 前述全部字节的 SHA-256 二进制摘要 |

containerVersion=2；contentSchemaVersion=3 且 content.schemaVersion=3。manifest 同时包含 contentSha256 和 partitionsSha256；缺失分区的摘要为 null。entries 含 partition、sha256、bytes、mimeType，按 partition 再按 sha256 排序。总长度必须精确匹配，不允许尾随字节。

媒体在各自分区内按摘要去重；相同字节出现在两个分区时分别占有条目，避免跨分区依赖。公共清单包含 hosted media 的全部变体，私人清单包含所有被选内容引用的资产；不接受额外或缺失文件。文件不压缩、不加密、不携带外部下载任务；完整性校验不证明来源身份。

限额：manifest 16 MiB、整包 4 GiB、单 blob 2 GiB、总 entries/私人 assets 20,000、私人 events 2,000、memories 5,000、fragments 100,000、JSON 深度 64。公共图片继续遵守 20 MiB/文件、尺寸和许可限制。读写按块处理，缺文件、摘要不符、非法引用或未知版本均拒绝。

## 可执行命令

在仓库目录运行。所有输出都必须是新文件或新目录，工具不会覆盖已有 data 或导出文件。

```sh
# 当前正式 data 无图片时即可执行；有图片时补 --public-media-root media-staging
npm run nexttime:pack -- --data data --out dist/fddm-public.nexttime
npm run nexttime:verify -- --file dist/fddm-public.nexttime
npm run nexttime:unpack -- --file dist/fddm-public.nexttime --out review/nexttime-import

# 同时打包两分区；私人输入文件必须符合 private-partition-v1 Schema
npm run nexttime:pack -- --data data --public-media-root media-staging --private private-export/content.json --private-media-root private-export --out dist/combined.nexttime

# 只有私人内容时省略 --data 和 --public-media-root
npm run nexttime:pack -- --private private-export/content.json --private-media-root private-export --out dist/private.nexttime

# 从组合包生成全新的公共包，实际剥离私人 JSON、媒体和原包标识
npm run nexttime:public -- --file dist/combined.nexttime --out dist/public-only.nexttime

# 只提取某个分区；默认提取两个分区
npm run nexttime:unpack -- --file dist/combined.nexttime --partition private --out private-export/restored

# 迁移合法 NTIME002 content 1/2，原包保留
npm run nexttime:migrate -- --file private-export/old.nexttime --out private-export/migrated.nexttime
```

解包结果：

```text
输出目录/
├── public/
│   ├── catalog.json             分区摘要和记录数
│   ├── data/<分类>/<uuid>.json   原始公共记录
│   └── media/sha256/xx/<hash>.<jpg|png|webp>
└── private/
    ├── content.json             private-partition-v1 对象
    └── media/sha256/xx/<hash>    私人原始字节
```

不存在的分区不生成目录。再次打包时，可使用解包后的 public/data、public 作为 --data/--public-media-root，private/content.json、private 作为 --private/--private-media-root。全量包校验通过后才提取；提取结果仍是待审资料，不直接更新公共基线，不自动应用墓碑或贡献。

## 无损范围与旧版兼容

当前工具保证所接受数据的 JSON 信息往返：原始公共 ID、revision、来源、墓碑、引用、有序歌单、歌词、全部图片元数据都保留；私人分区 JSON 值及其媒体独立保留。验收使用公共 stateHash、私人分区摘要及全部 blob SHA-256。JSON 排版/对象键顺序、Git 历史、导入映射、审核报告、设备路径、账号凭据和缓存状态不属于该归档范围。

旧 content 1/2 的 Schema 不修改。verify 能读取合法旧 NTIME002；migrate 将其完整应用内容放入新版私人分区，保留 scope/rootEventIds，content 1 资产仅补 publicSource=null。不会从展示字段推断公共基线，旧 public_event 包也按采用副本保留。旧读取器必须拒绝 content 3；NTIME001、原型 JSON/Base64 和未知版本不在此迁移器支持范围。

PWA/Swift 的生产界面、数据库采纳事务和已有应用导出格式适配仍需后续接入。仓库 CLI 已具备转换能力，不代表当前 App 已能读取新版包。

## 正式公共发布与订阅

手工执行 nexttime:pack 仅生成可交换文件，不授予它官方版本身份。`npm run build` 现在同时生成发布协议 v3 清单及 fddm-public.nexttime；manifest.publicPackage 绑定其文件摘要、大小、容器/内容版本和公共状态摘要，私人分区必须为 null。

用户可从 GitHub 最新 Release 下载完整包；首次导入后，应用需向可信频道验证清单及包摘要，再记录 releaseVersion/stateSha256/manifestSha256，之后按增量或快照更新公共分区。私人分区独立保留。应用接入尚未完成，现阶段可用仓库 CLI 验证/解包。操作及限制见 [发布指南](../../docs/releases.md)。
