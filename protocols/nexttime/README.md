# NextTime 私人内容与交换包

这里公开协议，不存放用户的私人实例或导出包。完整字段、作用域、身份合并、旧格式迁移和验收标准见 [设计第 16–24 节](../../docs/公共资料仓库设计.md)。Schema 位于 `schemas/nexttime/content-v1.schema.json` 和 `package-v2.schema.json`；公共 snapshot 引用复用公共记录 Schema。

内容体定义 authors、events、memories、assets、overrides、publicSnapshots 和 eventBindings。可用于 PWA IndexedDB/OPFS 的应用层数据契约；物理数据库、媒体引用计数、云同步账号、凭据和同步游标不写入包。公开字段覆盖仍保留其公共基线，私人修改不能自动变成 GitHub 贡献。

## NTIME002 布局

`.nexttime` 文件使用顺序容器，MIME 为 `application/octet-stream`。

| 字节 | 内容 |
| --- | --- |
| 8 | ASCII `NTIME002` |
| 8 | UInt64BE，清单 UTF-8 字节长度 M |
| M | JCS 编码的 package-v2 manifest（内嵌 content） |
| Σ entries.bytes | 按 entries 顺序连接的媒体原始字节 |
| 32 | 前述全部字节的 SHA-256 原始二进制摘要 |

总长度恰为 `16 + M + Σbytes + 32`，不允许尾随字节。entries 按 sha256 排序、无重复；素材按摘要共享 blob，所有引用/大小/MIME 必须匹配。不带外部下载任务、路径或 Base64 媒体；文件不压缩、不加密，完整性哈希不证明作者身份。

## 导出范围

| scope | 范围 |
| --- | --- |
| public_event | 一场公共信息与允许分发的公共资料；无个人回忆、标记和覆盖 |
| full_event | 一场信息和本人回忆及已保存的他人内容，保留原作者/版本 |
| fragments | 一场精简背景及当前作者选择的片段；不带整场笔记、标记和未选媒体 |
| library_export | 所选场次、回忆与覆盖基线；不承诺完整账号备份 |

导入先有界读取、验证 magic/版本/Schema、所有摘要、引用和范围，再预览并事务提交。收到的作者身份是署名，不能冒充登录账号。重复包去重、朋友内容保留独立版本；缺失对象不触发本地删除。

限额：manifest 16 MiB、整包 4 GiB、单 blob 2 GiB、20,000 assets/entries、2,000 events、5,000 memories、100,000 fragments、JSON 深度 64。媒体应流式读写，设备可更早报告空间不足。旧 PWA JSON、原型 JSON/Base64 和 NTIME001 必须使用单独的显式迁移器。

当前交付为格式说明和 Schema；PWA/Swift NTIME002 生产编解码器及迁移器未在本仓库实现。
