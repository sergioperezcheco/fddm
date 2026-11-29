# NextTime 双分区包（content v3）

状态：2026-11-30，按用户确认的双分区方案实现。NTIME002 容器布局保持不变，containerVersion=2，contentSchemaVersion=3；旧内容版本的 Schema 不修改。公共仓库只保存协议、工具和自创测试，不提交任何真实私人包。

## 内容结构

content 为 `{format:"nexttime.content",schemaVersion:3,public,private}`，至少一个分区非 null。两个分区分别校验和计算摘要，manifest.partitionsSha256 为 `{public,private}`，不存在的分区对应 null。manifest.scope 为 public_catalog、private_content 或 combined，必须与分区存在性一致。

public 使用 public-partition-v1 Schema，字段为 format、schemaVersion、datasetId、coverage、recordSetSha256、records。coverage 固定为 full，表示完整保存本次输入 data 的记录集合，不证明它是远端最新或受信任版本。records 原样保留 v1/v2 记录，包括墓碑、无演出的专辑库及未被演出引用的合法记录；跨记录引用必须闭合。记录按 ID 排序，recordSetSha256 使用仓库 stateHash 算法。来源、revision、未知日期、空值、有序歌单、媒体角色和全部变体不得重新推断或简化。

private 使用 private-partition-v1 Schema，字段为 format、schemaVersion、scope、rootEventIds、content。content 复用现有 content-v2，保留私人事件、作者、回忆、资产、个人覆盖、事件关联和 publicSnapshots。这里的 publicSnapshots 是用户所依据的历史基线副本，可与公共分区的当前记录版本不同；它们不参与公共 data 的恢复，也不自动成为贡献。这样既不丢失旧包信息，也避免公共更新覆盖个人修改。私人分区自包含，公共引用必须带精确的历史快照。

## 媒体与文件布局

容器仍为 magic 8 字节 + UInt64BE 清单长度 + JCS 清单 + entries 顺序字节 + 前述所有字节的 SHA-256 32 字节。entries 每项增加 partition（public/private），另含 sha256、bytes、mimeType，按 partition 字典序、再按 sha256 排序。每个分区内按摘要去重，两个分区之间不共享物理条目；用户采用公共图片后可保留独立私人副本和原来源。包不加密，不压缩，不执行外部下载任务。

公共 entries 必须恰好等于 public.records 内所有 hosted media 的文件集合，保留全部变体。私人 entries 必须恰好等于 private.content.assets 的文件集合。不允许额外条目、缺失文件、跨分区替代、冲突 MIME/大小或未被内容引用的私人资产。分区独立性比跨分区节省少量重复字节优先。

解包输出为 public/data/<kind-directory>/<id>.json、public/catalog.json、public/media/sha256/xx/<hash>.<ext>，以及 private/content.json、private/media/sha256/xx/<hash>。catalog.json 保存公共分区摘要说明，不存入 data。私人目录可以直接用于再次打包，设备路径和下载状态不写入内容。

## 工具边界与验收

工具提供 pack、verify、unpack、public、migrate 五项操作。所有读写使用有界清单和分块字节处理。清单上限 16 MiB、包上限 4 GiB、单 blob 上限 2 GiB、总条目 20,000、私人事件 2,000、回忆 5,000、片段 100,000、JSON 深度 64；公共图片仍满足 20 MiB/文件和既有图片约束。公共图像验证头、尺寸、MIME、摘要，不声称完整解码或删除 EXIF；私人媒体验证摘要/长度和清单一致性，不执行内容转码。

pack 要求显式指定 --data 和/或 --private；缺媒体阻止生成包。verify 检查 Schema、分区/内容/文件/尾部摘要、引用与精确长度。unpack 只写新目录，默认输出两个分区，也可显式选择 public 或 private；先验证整个输入，提取结果是待审材料，不覆盖现有 data，不自动应用墓碑。public 生成只包含公共分区的新包，重建清单和条目，私人 JSON、文件和原包标识不进入输出。migrate 将合法 NTIME002 content 1/2 的原始内容完整保存在私人分区；v1 资产补 publicSource=null，不尝试从展示字段猜出公共 data。NTIME001、旧 JSON/Base64 和未知版本明确拒绝。

无损的验收范围为：记录集合 stateHash 一致、所有公共文件 SHA-256 一致、私人分区 JSON 值一致、所有私人文件 SHA-256 一致。JSON 空格、对象键顺序和记录文件枚举顺序不在保证范围；有序数组保持原样。仓库 Git 历史、导入映射、审核报告和客户端缓存不属于 data 的内容归档。

已采用的公共墓碑不能删除私人回忆。把外部包恢复到公共仓库前仍需来源/许可审核、版本与冲突检查；工具校验通过不赋予包公共基线的信任。公共-only 导出必须真正移除私人分区和私人字节，而非隐藏字段。PWA/Swift 的 UI 接入、同步采纳事务与旧应用专用迁移不属于此次仓库 CLI 实现。
