# 腾讯在线文档导入

当前适配公开工作表「演出现场记录」，来源 URL 和 sheet ID 见 `config/tencent-source.json`。脚本只读取这张表；专辑、歌曲、录音和歌词的 Schema 已提供，其他工作表导入器尚未实现。

## 读取与完整性

`readOnline` 请求公开页面，从页面提供的 opendoc 地址获取数据，匿名会话 Cookie 只留在内存。随后根据 max_row/max_col 请求完整矩形，校验工作表 ID/名称、行列范围、文档修订号、协议版本、单元格索引和列标题。脚本只解析 JSON/JSONP 外壳和受限 protobuf 数据，不执行返回的 JavaScript。

当前腾讯格式并非本项目可控制的稳定公共 API；适配器依据公开页面实际响应实现。平台修改结构、要求登录、返回不完整分块或两次读取间修订号变化时会停止并报错，需要重试或维护适配器，不生成删除操作。最多接受 10,000 行、100 列、16 MiB 网络响应；解压后上限 64 MiB。不要传入登录 Cookie 或保存平台原始响应到 Git。

## 生成候选

```sh
npm run import:tencent -- --out review/tencent-001
```

输出：

| 文件 | 用途 |
| --- | --- |
| report.json | 来源覆盖、规范化输入摘要、基线摘要、完整变更、冲突、警告、来源缺失行 |
| data/ | 合并后的候选目录，仅供检查；正式应用以 report 中的记录为准 |
| proposed-changes.ndjson | 候选完整记录增量；不是已经发布的公共 delta |
| mapping.next.json | 候选来源身份与上次来源字段，审核采纳时才成为公共映射 |
| review-decision.example.json | 绑定 report SHA-256 的审核决定模板，默认 approved=false |

`--input <文件>` 可读取本地规范表格 JSON，用于自创测试或受控诊断：`{complete:true, rows:[[{text:"...",links:[]}]], height, width, revision}`。本地文件声明的 complete 不是在线完整性证据，只能由维护者核对。生产更新默认使用在线读取。可用 `--config`、`--mapping`、`--aliases`、`--data`、`--now` 指定配置、已采纳映射、身份修正表、基线和固定时间。

## 字段处理与身份

- 日期转换为真实日历日期，不填写猜测的开场时间或时区；status 保持 unknown。
- 原「演出类型」保留为 title/originalType。默认 typeRules 按维护者指定的 NextTime PWA 初始资料规则分类：名称含「音乐节」或精确匹配「音乐祭／青春电音节／摇滚美食节」为 festival；精确匹配专场名单为 concert；其余为 commercial_gala。三类分别对应「音乐节／巡演专场／晚会商演」，最后一类是产品分类，不据此推断每场活动是否收费或属于商业活动。
- 专场必须精确命中名单，不再仅因包含「巡演／专场」就判为 concert，避免把其他歌手的巡演嘉宾误分类。规则顺序有意义，最后的默认规则必须保留在末尾。以后新增专场名称需维护该名单；默认归类不代表逐场完成资料审核。自定义配置不含默认规则且未命中时，导入器仍产生待确认警告。
- 原「地点」保留在 address；默认 locationMap 已按维护者指定带入 PWA 的 150 项地区／城市映射。「中南财大」城市为武汉，「线上」城市为空且 mode=online，其余城市保留原地点。region 沿用 PWA 筛选标签，包括海外国家标签和「线上」；不把这些标签推断为行政区编码。countryCode、venue 和坐标没有新依据时仍为空。未命中映射的新地点保留原文，等待后续补充。
- 歌单保留顺序、重复曲目和原题名；songId/recordingId=null，不凭同名猜测作品身份。联唱题名也保留原文，之后人工拆分 parts。歌单不宣称完整，默认 partial。
- 只保留 HTTPS 来源链接；不下载链接指向的媒体或歌词。当前链接汇总到演出 links，原逐曲关联需要人工核对。linkRepairs 按「来源复合键＋完整原文」精确修正已核对的畸形链接，目前覆盖黄山 2019-07-13 场次在 Excel 和在线文档中的两种原文形式，不猜测其他链接。
- 小红书标准 explore 笔记地址移除 xsec_token／xsec_source 分享参数，保留笔记身份；其余无法安全处理的含 token 链接继续省略并报告。记录及映射不得保留 xsec_token。在线来源已有的 URL 片段保留，不照搬旧工作簿导入遗漏片段后的地址。
- 初次用来源 URL、sheet ID、日期/地点/原类型复合键生成命名空间 UUID，行号不参与身份。后续使用已审核 imports/tencent-map.json 的固定 UUID。
- 原复合键改变时，对至少两个字段相同的旧身份提示疑似修正；必须通过 aliases 明确指向旧 key。完全不同的重命名无法自动判断，需审核 missing 和 create 列表。

aliases 文件示意：`{"新的日期|地点|类型":"原来的日期|地点|类型"}`。如匹配只是巧合且确为新场，可使用 `{"新的复合键":null}` 明确确认新身份。重复复合键会停止导入，需要先修正来源或扩展明确的来源身份策略。

三方合并按「上次采纳的来源字段 / 当前公共基线 / 新来源字段」比较：来源未改保留公共人工修正；只有一方改自动合并；两方同字段改列为 conflict，保持当前基线。数组整体比较。来源消失只列 missing 并保留记录，不自动创建墓碑。

## 审核与采纳

1. 检查 report 中的所有候选、类型警告、地点、来源链接和权利依据。补充配置/aliases 后重新导入到新 review 目录。冲突必须先处理；修改公共数据时递增 revision，再重新生成候选，必要时经审核同步更新 mapping 的 lastSource。不要通过删除 conflicts 数组掩盖冲突。
2. 权利依据明确后，复制模板为本地 `review-decision.json`，填写 reviewer（公开署名即可）、rightsBasis、notes，并将 approved 改为 true。不要把不宜公开的证明粘贴进去。模板绑定 report 摘要，report 或 mapping 被修改后原批准不再有效。
3. 应用到本地：

```sh
node scripts/apply-review.mjs --review review/tencent-001 --decision review/tencent-001/review-decision.json
npm run validate
npm run check:repository
git diff -- data imports
```

应用器检查摘要、当前基线、引用、revision 和冲突，保存审核后的 data、imports/tencent-map.json 与 imports/reviews/ 中的公开审核声明；正常执行的 I/O 错误会回滚。使用相邻暂存目录，进程/机器在目录切换瞬间崩溃仍可能留下 backup；保留该目录并人工恢复，不自动继续发布。一次只能运行一个审核应用或仓库编辑操作。

4. 按贡献流程创建 PR，经维护者审核后合并。只有合并后的公共基线才能构建发布增量。工具不会自动提交 PR 或推送 GitHub。

需要只采纳部分资料时，应先整理明确的候选子集及其引用和 mapping，再重新生成并审核报告；当前应用命令以整份报告为单位，不提供逐行批准 UI。
