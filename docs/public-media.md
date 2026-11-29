# 公共图片资产（v2）

本规范补齐演出封面、现场照片、专辑封面和艺人图片。Git 保存可审阅的元数据，图片字节保存于独立公共文件存储；个人照片仍留在个人空间。现有 v1 Schema 和 597 条已审核记录保持不变。

## 记录模型

新增 `schemaVersion=2, kind=media`，文件为 `data/media/<uuid>.json`。公共图片使用来源、修订和墓碑机制，类型暂限 image。`data` 包含 title、description、availability、sourceUrl、rights、files。

availability 为 hosted、link_only、withdrawn：hosted 至少有一个 display 文件；link_only/withdrawn 的 files 必须为空。rights 包含 status（unknown/licensed/public_domain）、license、attribution、evidenceUrl、allowRedistribution、allowDerivatives。hosted 必须有明确许可状态、非空许可/署名/公开证据和 allowRedistribution=true。生成缩略图等改编版本还须 allowDerivatives=true；不允许改编时不生成 thumbnail，display/original 只能使用获准的原样字节。

files 每项为 role（display/thumbnail/original）、path、mimeType、sha256、bytes、width、height；同角色唯一。仅 JPEG/PNG/WebP，单文件不超过 20 MiB，尺寸每边不超过 16384，像素不超过 4000 万。文件路径由摘要确定：`media/sha256/<前两位>/<完整摘要>.<jpg|png|webp>`。path 不接受外部 URL 或设备路径。相同摘要只能有相同文件属性；以摘要共享字节，不合并作品身份或署名。

v2 event/album/artist 增加 `coverMediaId` 和 `media`；media 数组元素为 mediaId、role（poster/live_photo/album_cover/artist_photo/other）、caption。封面必须出现在自身 media 列表且引用 hosted 图片；不把 link_only 图片作为可离线封面。撤回或墓碑图片必须在同次变更中解除全部使用关联。

## 版本与现有数据

新校验器接受 v1 和 v2 混合集合；单条记录首次使用图片字段时升级 schemaVersion=2、revision+1。v1 缺失的图片字段在客户端视为空列表/null，不回写或批量重编号。已有 v2 记录不可降回 v1。腾讯导入继续产生 v1 来源投影，三方合并保留人工添加的图片字段和本地 schemaVersion。

图片扩展阶段的旧发布协议为 v2。当前正式发布统一使用 protocolVersion=3，包含 v2 记录时 recordSchemaVersion=2；它表示客户端必须支持 v1/v2 混合记录。v2 manifest 加入 media 的 fileCount/totalBytes 汇总，文件明细由快照里的 media 记录提供并受 stateSha256 保护。新客户端可从 v1 基线应用到 v2 的整记录增量；旧客户端须在写入前拒绝 v2 频道。v1 格式与旧文件不原地改变。

## 文件保存与发布顺序

本地候选字节位于忽略的 `media-staging/media/sha256/...`。公共存储发布根目录包含 releases、latest.json 和 media/sha256 三个区域；与用户私有媒体隔离。path 相对于管理员配置的可信发布根 URL 解析，不从 sourceUrl 自动下载，也不接受包内任意镜像配置。

维护者核对来源、许可、图片内容、尺寸和敏感元数据，准备显示图及许可允许的缩略图，计算摘要后提交元数据审核。文件工具校验大小、摘要、MIME 文件头和尺寸；它不转码、不去除 EXIF，也不进行完整图像解码。暂存前应处理方向、删除 GPS/设备等敏感元数据，并完成实际图片查看与内容审核。审核后先上传不可变图片，再上传快照/增量与 manifest，回读校验后最后切换 latest。失败不切换频道。不会自动配置云资源或上传未审核候选。当前 GitHub 发布脚本会把已审核且校验通过的图片作为 Release 附件上传，具体映射见发布指南。

客户端先验证元数据全量/增量，再按当前视图或离线选择下载图片。共享摘要只下载一次；新照片或字节变化下载新摘要，改说明/排序/封面无需重下相同字节。文本状态与图片就绪状态分别记录，图片失败显示占位与重试，不伪称已完成离线下载。更新不会删除个人回忆。

## NextTime 与本地数据

图片扩展阶段新增 content-v2；在该旧版包中 NTIME002 容器版本为 2，contentSchemaVersion=2 且匹配 content.schemaVersion。新版双分区采用 contentSchemaVersion=3，私人分区内部复用此 content-v2 模型。使用独立 package-v2-content-v2 Schema；旧 content=1 的 Schema/包继续有效，旧读取器拒绝未知内容版本。v2 publicSnapshots 接受 v1/v2 非墓碑公共记录；asset 新增 publicSource（私有素材为 null，公共素材为精确公共引用与文件 role），对应 media 快照必须随包携带，包含完整来源与权利字段。

导入客户端分别保存 publicRecords、publicMediaFiles（摘要/字节/类型/尺寸）和 publicMediaCache（下载/校验/缓存状态）；公用事件 cover/media 映射到 event.coverAssetId/publicMedia，个人 memory.coverAssetId 不受公共更新影响。元数据与本地路径/下载任务分离，后者不导出。

导出使用指定显示版本，把实际文件放到 entries/尾随字节；asset 的摘要、大小、类型、尺寸必须与 publicSource 引用的文件逐项相等，完整来源记录和许可随 publicSnapshots 保存。publicSource 只是来源声明，不赋予公共库信任。link_only 仅保留链接，withdrawn 不再导出；只选封面也必须在 publicMedia 中引用该素材。文件缺失阻止带图片的完整导出。仅文本导出必须明确移除素材引用，不生成指向缺失字节的 asset。

## 撤回

图片撤回写 availability=withdrawn、files=[]、revision+1，清空关联封面并移除图库引用，或使用 media tombstone。删除线上对象/旧 Release 附件前核对该摘要仍否被其他有效公共记录引用，记录需要清理的历史发布产物。客户端最新基线不再展示/下载，清理无引用公共缓存；个人数据与独立合法保存副本不级联删除。历史 Git、他人离线文件无法保证远程撤回。

## 实施边界

本次提供 Schema、公共校验、发布文件验证与 NextTime 图片映射工具。真实图片尚未入库；云存储部署、客户端缓存 UI、PWA/Swift 包读取器仍需各自接入。仓库 CLI 已新增双分区 content v3 编解码与无损归档，见 [双分区规范](nexttime-partitions.md)。允许图片的公开分发不等于允许个人内容进入公共仓库。

## 使用与文件清单

```text
data/media/<uuid>.json                            已审核图片元数据
schemas/v2/record.schema.json                      公共 v2 记录
schemas/v2/protocol.schema.json                    公共 v2 频道/发布/贡献
schemas/nexttime/content-v2.schema.json            公私素材及公共图片来源映射
schemas/nexttime/package-v2-content-v2.schema.json NTIME002 + content 2
schemas/client/public-media-cache-v1.schema.json  仅本机缓存状态
media-staging/media/sha256/xx/<hash>.png           本地待审字节，Git 忽略
dist/media/sha256/xx/<hash>.png                    已验证的本地发布字节，Git 忽略
```

```sh
# 输入为已完成方向、敏感元数据和内容检查的本地图片。
# 命令只暂存并输出 files[] 描述符，不宣称已审核或获授权。
npm run stage:media -- --file /path/to/prepared.png --out media-staging --role display
npm run validate
npm run build -- --version 1 --out dist --media-root media-staging
npm run verify -- --manifest dist/releases/1/manifest.json --channel dist/latest.json
# 后续版本沿用上一 manifest，未变图片可复用 dist 中已有字节。
npm run build -- --version 2 --out dist --media-root media-staging --previous dist/releases/1/manifest.json
# 只有元数据的审查不等于图片可用；输出明确标记 metadata only。
npm run verify -- --manifest dist/releases/2/manifest.json --previous dist/releases/1/manifest.json --media-mode metadata
```

构建过程在临时目录校验全量/增量和所有当前图片，再发布不可变文件及切换本地 latest；文件失败保持原频道。历史基线只验证元数据，允许被撤回的历史图片已下线；当前版本默认必须验证全部图片。工具不会自动删除旧字节，也不会自动上传。

自创完整示例位于 `docs/examples/public-media.json` 和 `docs/examples/nexttime-public-media.json`。示例图片字节由 tests/fixtures/media.mjs 现场生成，不存入 Git，也不混入正式 data。

`projectPublicMedia(records, ownerId, {releaseVersion, variant})` 返回 assets、publicMedia、coverAssetId、publicSnapshots、links；只负责媒体映射，不写二进制包。`validatePublicMediaContent` 校验图片来源快照、字段一致性和素材引用；不替代完整包的作用域/作者/字节/签名校验。完整仓库归档使用新增的 nexttime:pack 等命令，保留全部变体；项目实际 PWA/Swift 数据模型接入仍需迁移实现。

## 审核与持久化细则

新增 media 记录 revision=1；已有演出/专辑/艺人首次加图时保留 ID，schemaVersion=2、revision 递增。新增图片元数据、使用关联和首次文件发布必须在同一审核批次中核对。代码/schema 升级先独立合并，之后数据 PR 才能使用 v2，避免旧基线校验器无法识别新模型。

同一个媒体 ID 可有显示图、缩略图和原图三种变体，各变体有自己的摘要；替换同一逻辑图片时 revision 递增，禁止覆盖旧摘要路径。不同作品即使字节相同也保留不同 mediaId/许可，不按 hash 合并作者。图片使用顺序由 owner.media 数组定义，封面不复制字节。公共图片 ID 不等于用户本地 asset ID；导出映射以公共 ID、变体、内容摘要生成稳定 assetId，许可/署名修订更新资产 revisionId。

publicMediaCache 使用 `schemas/client/public-media-cache-v1.schema.json`，状态为 absent/downloading/ready/failed。ready 要求完整字节计数、摘要一致的相对 blobKey 和 verifiedAt。校验器只验证状态一致性，真实下载器必须先完成字节校验再写 ready；设备路径、任务状态不进入导出包。

客户端的 PublicCatalogSync 游标只代表公共元数据版本，不代表图片已全部离线。公共文件缓存可按空间策略回收，但已被个人内容采用且需离线保存的资产先取得独立持久引用；清理只考虑公共缓存的无引用对象，不影响个人素材、最近删除和进行中的导出。用户自选演出封面保存在本地采用副本中，公共默认封面更新只提示差异，不覆盖用户选择，也不直接形成 GitHub 贡献。

第三方图库页面仍是 sourceUrl；hosted 文件地址必须来自可信发布根，下载器禁止携带登录凭据、禁止跳转任意域名。公开文件服务需要允许应用读取二进制并提供正确 MIME、长度；同源路由或明确 CORS 在部署时实测。当前没有部署公共图片服务，因此不能承诺现有 App 已能联网显示这些新记录。
