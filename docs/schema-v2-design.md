# Schema v2 设计合同（行为漂移基础）

> **状态**：Draft for human review — 2026-11-29
>
> **目标**：0.4.0 实现本文件；schema v2 正式发布目标为 2027 年 1 月初。0.5.0 完成 Agent 提案与人工审核闭环。
>
> **审核门**：本文件标记 `Frozen` 之前，不写 schema、迁移、工具或面板的实现代码。审核通过后，字段名、默认值和兼容性以本文件为准；后续修改必须记录在 §13 变更日志。
>
> **关联**：
> - [行为漂移 roadmap](behavior-drift-roadmap.md)
> - [schema 演进（v1 冻结 / v2 草案）](schema-evolution.md)
> - [0.3.1 发布方案](release-plan-0.3.1.md)
> - [现场评估 2026-11](field-evaluation-2026-11.md)
>
> **范围决定（2026-11-29）**：采用 roadmap 的 **A 方案**——0.4.0 只做 v2 + 确定性行为基础 + 人工摘要；Agent proposal 与待确认队列放 0.5.0。

---

## 0. 结论摘要

0.4.0 新增一个**行为词表**子系统，而不是给现有扫描器再加一个检测器：

- v2 在同一个 `.dsh/semantics.yaml` 里增加顶层 `behaviors`，`concepts` 不变；v1 文件仍是 v1，直到第一次持久化 behavior。
- 0.4.0 做确定性部分：watch、C# 函数定位、指纹、changed/missing/ambiguous、`behavior_scan`、人工填写/编辑摘要、opt-in 配置、v1→v2 迁移。
- 0.5.0 做概率性部分：Agent 读代码/摘要/对比，只能写 `review` proposal；人在面板里接受变化、确认无变化或拒绝，理由必填。
- 状态（`confirmed / stale / review / missing / ambiguous`）**全部现算**，不落盘 `status`。
- 现有 5 个工具、9 个路由保持；0.4.0 预计新增 3 个工具（`behavior_scan`、`semantic_behavior`、`semantic_upgrade`）和 4 个路由，最终以实现与 health 测试为准。
- 验证仓库暂用临时校准仓库 + 合成 fixture；真实需求变化校准标为风险，不得伪装成已完成。

---

## 1. 目标与非目标

### 1.1 目标

1. 把一个被观察函数的**契约级语义**总结为可版本化的 `summary`，与 `fingerprint` 一起存入词表。
2. 代码变化后，确定性地发现 `changed / missing / ambiguous`。
3. 0.4.0 允许人在面板里填写/编辑已确认摘要，不依赖 LLM。
4. 0.5.0 让 Agent 生成 `review` proposal，人在面板里裁决；Agent 不能把 proposal 说成已确认。
5. 保持既有承诺：扫描只读、词表是唯一状态、写前校验、原子写、面板与工具同一套规则。

### 1.2 非目标（v1 行为层明确不做）

| 不做 | 原因 |
|---|---|
| 全仓库函数索引 / 全量摘要 | token 成本不可控；先显式 watch |
| 跨函数调用图、执行路径、工作流级语义 | 需要调用图和更大上下文；v1 按函数单元 |
| 自动修改代码 / 自动重命名 / 自动修复 | 与“只读扫描、人工裁决”的信任前提冲突 |
| 需求管理系统 / PR 自动集成 | `intent` 只是一段可选文本 |
| 插件内直连 `ctx.llm` | 走 Agent 工具驱动，复用 DSH 会话模型与日志 |
| Agent 直接改已确认的 summary | Agent 只能写 `review`；确认是人 |
| 自动确认“符合需求” | 这是人的判断 |
| TS/Python、`behavior_candidates`、批量接受 | 后续版本；0.4.0/0.5.0 不做 |

### 1.3 成功判据

0.4.0：

- 7 个合成用例 F1–F7 判断正确 ≥6/7；F4–F6 一个都不能漏。
- 临时校准仓库 + 公开 OSS 参考仓库上，locator 覆盖率 ≥90%；`ambiguous + skipped` ≤5%。
- F1（只改注释/格式）指纹不变、0 误报。
- 20 个 watch 函数扫描 <2 秒；单函数/文件超限有结构化状态，不静默跳过。
- v1/v2 迁移矩阵全绿；v1 文件不迁移也能继续用；v2 只在首条 behavior 写入时产生。
- 参考仓库零修改；只有 `.dsh/semantics.yaml` 副本变化。

0.5.0：

- 同一函数两次独立摘要，人工判断核心契约等价 ≥8/10。
- 10 条 proposal 中 ≥7 条被人工认为“有用”；单条审核中位时间 <60 秒。
- proposal 不进入 `confirmed`；审核理由必填；陈旧 fingerprint 被拒绝。

---

## 2. 术语与状态

| 术语 | 含义 |
|---|---|
| concept | v1 已有业务概念，例如 `device.target_temperature` |
| behavior | 一个被 watch 的函数/方法条目，包含路径、符号、签名、摘要、指纹 |
| watch | 人/Agent 把 `path + symbol (+ signature)` 登记为行为条目；此时还没有摘要 |
| summary | 契约级行为描述，3–6 句；不是实现步骤 |
| fingerprint | 插件计算的 `sha256:<hex>`；Agent 不可伪造 |
| proposal (`review`) | Agent 提交的行为变化/无变化判断；人确认后删除 |
| confirmed | `summary` 与当前 `fingerprint` 一致的已确认条目 |
| stale | `fingerprint` 与已确认值不一致，且没有待审 proposal |
| missing | 路径/符号找不到 |
| ambiguous | 重载或声明无法唯一定位 |
| skipped / too-large | 明确跳过（局部函数、生成代码、属性访问器等）或超限；不算漂移 |

### 2.1 状态机（全部现算）

```
无条目
  └─ watch ──> unsummarized
unsummarized
  └─ 人工填写 summary + 指纹 ──> confirmed
confirmed
  ├─ 指纹不匹配 ──> stale
  └─ 符号找不到 ──> missing

stale
  ├─ Agent propose ──> review
  └─ 人重新编辑 summary + 指纹 ──> confirmed

review
  ├─ 人接受变化 ──> confirmed（新 summary/指纹）
  ├─ 人确认无变化 ──> confirmed（保留旧 summary，只更新指纹）
  └─ 人拒绝 ──> stale（保留旧 summary/指纹）
```

**不落盘**：`confirmed / stale / review / missing / ambiguous` 不是 YAML 字段；由“指纹是否变化 + 是否有 review + 定位结果”计算。不要存 `status`，否则会与事实不一致。

---

## 3. YAML v2 数据模型

### 3.1 完整示例

```yaml
version: 2

meta:
  project: example
  updated: 2026-12-01

exclude:
  - "**/node_modules/**"

concepts:
  - id: device.target_temperature
    terms: [目标温度, 设定温度]
    kind: quantity
    canonical: {symbol: TargetTemperature, type: double}
    lifecycle: active
    note: The temperature the device is asked to reach.

behaviors:
  - id: device.target_temperature.apply
    conceptId: device.target_temperature          # 可选；有则必须存在
    path: src/Device/TemperatureController.cs     # 工作区相对 posix
    symbol: ApplyTargetTemperature
    signature: "void ApplyTargetTemperature(double value)"  # 重载必须填
    summary: >-
      Clamps the requested temperature to the device's supported range;
      rejects NaN; writes the setpoint and raises TemperatureChanged only
      when the value actually changes.
    fingerprint: sha256:9f2c...                    # 已确认时的旧指纹
    confirmedAt: 2026-12-01
    confirmedReason: "spec: reject NaN, keep equal-value no-op"
    # review 是待审 proposal；确认/拒绝后删除。0.5.0 才由 Agent 写入，
    # 0.4.0 的 schema 先允许并校验这个形状。
    review:
      kind: changed
      summary: >-
        Same clamp, but the boundary is now >=, so an equal value also
        raises TemperatureChanged.
      fingerprint: sha256:7a1d...                  # 观察到的当前指纹
      changes:
        - "boundary > became >="
        - "event now raised on equal value"
      rationale: "The diff changes the comparison and moves the emit call."
      citations:
        - "src/Device/TemperatureController.cs:42"
      intent: "Spec update: equal setpoints must refresh the UI"
      proposedAt: 2026-12-02

  - id: device.target_temperature.read
    conceptId: device.target_temperature
    path: src/Device/TemperatureController.cs
    symbol: ReadTargetTemperature
    summary: >-
      Returns the last accepted setpoint; does not read the hardware.
    fingerprint: sha256:3a71...
    confirmedAt: 2026-12-01
    confirmedReason: "confirmed by maintainer"
```

> `apply` 条目同时保留旧的 `summary/fingerprint/confirmedAt` 和待审 `review`：旧字段是当前已确认基线，`review` 是新 proposal；人接受后更新 summary/指纹、写新的 confirmedAt/Reason，并删除 `review`。

### 3.2 顶层结构

| 键 | v1 | v2 | 规则 |
|---|---|---|---|
| `version` | `1` | `2` | v2 文件可以不带 `behaviors`（缺失按空处理） |
| `meta` | 保留 | 保留 | 不改变语义 |
| `exclude` | 保留 | 保留 | 不改变语义 |
| `concepts` | 现有字段 | 保留，不重命名、不改变语义 | `lifecycle` 仍是 v1 字段 |
| `behaviors` | 不出现 | 可选顶层列表 | 空列表可省略；缺失按空处理 |

**单一真相**：behavior 与 concept 放同一个文件，不引入第二个 store、第二套迁移或第二套权限。文件变大靠“确认后删 `review`”“不注入全部摘要”控制。

### 3.3 `BehaviorEntry` 字段

| 字段 | 必填 | 规则 |
|---|---|---|
| `id` | ✅ | 词表内唯一；不能与 concept id 冲突；推荐 `<conceptId>.<lower_snake(action)>`（有 conceptId 时），无 conceptId 时 `behavior.<lower_snake(symbol)>`；格式与 concept id 一致：小写、点分、至少两段。示例：`device.target_temperature.apply`、`behavior.read_target_temperature` |
| `conceptId` | ❌ | 若存在，必须指向一个 concept |
| `path` | ✅ | 工作区相对 posix；拒绝绝对路径、`..`、workspace 外、符号链接逃逸 |
| `symbol` | ✅ | 普通标识符（函数/方法名） |
| `signature` | 条件 | 重载必须填；唯一符号可省略；用于 `path + symbol + signature` 消歧 |
| `summary` | 条件 | `confirmed` 时必填；3–6 句；≤4 KB；写契约，不写实现步骤 |
| `fingerprint` | 条件 | `confirmed` 时必填；`sha256:<64 hex>`；由插件计算，Agent 不能伪造 |
| `confirmedAt` | 条件 | `confirmed` 时必填；`YYYY-MM-DD` |
| `confirmedReason` | 条件 | `confirmed` 时必填；非空；记录为什么接受 |
| `review` | ❌ | 仅待确认时存在；人确认/拒绝后删除 |

**`unsummarized`**：只有 `id/conceptId/path/symbol/signature`，没有 `summary/fingerprint/confirmedAt/confirmedReason`。这是 watch 后、人工填写摘要前的状态。

### 3.4 `BehaviorReview` 字段

| 字段 | 必填 | 规则 |
|---|---|---|
| `kind` | ✅ | `changed` 或 `unchanged` |
| `summary` | 条件 | `changed` 必填（新契约）；`unchanged` 不允许写入（用 `changes/rationale` 说明） |
| `fingerprint` | ✅ | proposal 观察到的**新**指纹；不是旧确认指纹 |
| `changes` | ❌ | 人类可读变更点列表；每条 ≤500 字符 |
| `rationale` | ✅ | 为什么这样判断；非空 |
| `citations` | ✅ | 至少一条 `path:line`；path 必须在 workspace 内 |
| `intent` | ❌ | 需求/PR/commit 上下文；未知写 `unknown` |
| `proposedAt` | ✅ | `YYYY-MM-DD` |

`review` 只能由 0.5.0 的 `semantic_behavior propose` 写入；**0.4.0 不提供 propose 工具**，但 schema 与校验先支持该形状，避免 0.5.0 再改 schema。

### 3.5 id 与命名

- concept id 继续用现有规则：小写字母、数字、下划线、点分、至少两段。
- behavior id 推荐 `<conceptId>.<lower_snake(action)>`；有 `conceptId` 时建议同前缀，但**不强制**；强制的是：
  - 不能与任何 concept id 重复；
  - 不能与另一个 behavior id 重复；
  - 不包含路径、空格、大写。
- `path + symbol + signature` 组合不得重复。
- 正式实现前，所有新增字段名/类型名必须按项目词表规则用 `semantic_get` / `semantic_upsert` 登记；本文件的名称在 Frozen 前是草案名。

### 3.6 序列化规则

- `active` lifecycle 仍省略；`planned` / `deprecated` 写出。
- `behaviors` 为空时省略；显式 `semantic_upgrade` 可以写 `version: 2` 且不带 `behaviors`。
- `review` 在确认/拒绝后删除。
- v2 文件保留 concept 字段顺序与注释；迁移用 YAML AST，不用字符串拼接。
- `parse(serialize(doc))` 幂等。

---

## 4. 版本、迁移与回滚

### 4.1 版本策略

- v1 已冻结（0.3.1 是首个公开 v1 收口版本）。v2 是 additive，不重命名、不改变 concept 字段语义。
- v2 的唯一结构变化：顶层 `behaviors` + `version: 2`。
- 0.4.0 是 minor；0.5.0 不改 schema，只加 propose/review 工具与面板。

### 4.2 bump 时机

| 方案 | 行为 | 判断 |
|---|---|---|
| 开关打开就 bump | 文件立刻 v2 | 会让还没写 behavior 的用户被旧插件锁住；不采用 |
| **第一次持久化 behavior 时 bump（采用）** | watch/propose/confirm 任一条首次落盘时，原子地加 `behaviors` + `version: 2` | 命名-only 用户永不升级；回滚成本最低 |
| 永不 bump | v1 + 可选 behaviors | 旧插件保存会丢 behaviors；不采用 |

- `behaviors.enabled` 与文件版本解耦：开关打开但没有 behavior 时，文件仍是 v1。
- `semantic_upgrade` 允许用户提前手动升级，但不是使用 v2 的前置条件。

### 4.3 reader 矩阵

| 文件 | 0.3.1（v1 reader） | 0.4.0+（v2 reader） |
|---|---|---|
| v1 无 lifecycle | 读 | 读；内存补空 behaviors |
| v1 有 lifecycle | 读 | 读 |
| v2 无 behaviors | 拒绝：`version-unsupported` | 读；空列表 |
| v2 有 behaviors | 拒绝：`version-unsupported` | 读 |
| v1 + behaviors | 结构非法 | 结构非法（version 1 不允许 behaviors） |
| v2 + 非法 review | 拒绝 | 拒绝，给字段路径 |

旧插件拒绝 v2 是**明确报错**，不是静默丢数据；发布说明必须写“先升级插件，再升级词表”。

### 4.4 `semantic_upgrade`

工具名 `semantic_upgrade`；路由 `POST /semantic-drift/upgrade`。

```json
{
  "workspace": "/repo",
  "dryRun": true,
  "backup": true
}
```

返回：

```json
{
  "ok": true,
  "from": 1,
  "to": 2,
  "changes": ["add top-level behaviors (empty; omitted in serialization)", "set version: 2"],
  "requiresHuman": [],
  "diff": "...unified diff...",
  "backupPath": "/repo/.dsh/.backup/semantics-20261201-120000.yaml"
}
```

规则：

- `dryRun` 默认 `true`；apply 必须显式 `dryRun: false`。
- v1→v2 是纯加法：版本改为 2；空 `behaviors` 可省略；`requiresHuman` 为空。
- apply 前用 YAML AST 保留注释；写前校验、写后重新解析；一次原子写。
- 备份：默认写 `.dsh/.backup/semantics-<timestamp>.yaml`；`backup: false` 可关闭；文档说明可 gitignore。
- 回滚：恢复备份；不支持“反向降级删 behaviors”作为默认路径（会丢 v2 数据）。
- 模型只处理 `requiresHuman` 的迁移，不生成迁移代码；v1→v2 不需要模型。

### 4.5 兼容性警告

- 0.3.1 旧插件读 v2：`version-unsupported`，提示先升级插件。
- 0.4.0 读 v1：直接读；不强制迁移。
- 0.4.0 写 v1 文件：保持 v1，直到首条 behavior 或显式 upgrade。
- 0.4.0 读 v2：正常；`behaviors.enabled=false` 时仍可读，但行为工具/面板不出现。
- 降级：恢复到备份，不要用旧插件保存 v2 文件。

---

## 5. 校验规则与错误码

### 5.1 文档/版本

- `version` 必须是 `1` 或 `2`；其他值 `version-unsupported`。
- v1 不允许 `behaviors` 键；出现即 `behaviors-not-allowed-in-v1`。
- v2 的 `behaviors` 若存在必须是列表；不是列表 `behaviors-shape`。
- 空 `behaviors` 省略或空列表都合法。

### 5.2 BehaviorEntry

- `id` 必填、格式合法、唯一、不与 concept id 冲突。
- `conceptId` 若存在必须存在；`concept-not-found`。
- `path` 必填、相对 posix、在 workspace 内、无 `..`、无符号链接逃逸。
- `symbol` 必填、普通标识符。
- `path + symbol + signature` 唯一。
- `summary` 非空、≤4 KB；`confirmed` 时必填。
- `fingerprint` 格式 `sha256:[0-9a-f]{64}`；`confirmed` 时必填。
- `confirmedAt` 日期格式；`confirmedReason` 非空；`confirmed` 时必填。
- `review` 形状见 5.3；`review` 与 `confirmed` 可以同时存在（待审条目的旧摘要仍保留）。

### 5.3 BehaviorReview

- `kind` 必须是 `changed` / `unchanged`。
- `changed` 必须有非空 `summary`；`unchanged` 不允许有 `summary`。
- `fingerprint` 格式合法；propose 时带 `expectedFingerprint`，与当前计算值不一致 → `stale-read`。
- `rationale` 非空；`citations` 至少 1 条、格式 `path:line`、path 在 workspace 内。
- `changes` 每条 ≤500 字符；总数 ≤50。
- `proposedAt` 日期格式。

### 5.4 错误码

| code | 场景 |
|---|---|
| `version-unsupported` | 未知文件版本 |
| `behaviors-shape` | `behaviors` 不是列表 |
| `behaviors-not-allowed-in-v1` | v1 文件出现 behaviors |
| `behavior-id-invalid` | id 格式/唯一性 |
| `behavior-concept-missing` | conceptId 不存在 |
| `behavior-path-invalid` | path 越界/绝对/.. |
| `behavior-duplicate` | `path+symbol+signature` 重复 |
| `behavior-summary-missing` | confirmed 缺 summary |
| `behavior-fingerprint-invalid` | 指纹格式错误 |
| `behavior-review-invalid` | review 字段缺失/冲突 |
| `stale-read` | expectedFingerprint 与当前不一致 |
| `behavior-not-found` | 按 id 找不到 |
| `behavior-missing` | 扫描时符号/路径找不到（结果状态，也可作为错误） |
| `behavior-ambiguous` | 重载/声明无法定位 |
| `behavior-too-large` | 函数/文件超限 |
| `behavior-skipped` | 局部函数/生成代码/属性访问器等 |

错误始终是结构化 `ok:false + code + message`；不抛栈给 Agent。

---

## 6. C# 函数定位与指纹

### 6.1 支持与跳过

| 类别 | 0.4.0 |
|---|---|
| 普通方法、async 方法 | ✅ |
| 构造函数 | ✅ |
| 表达式体方法 | ✅ |
| 泛型方法、扩展方法 | ✅（按声明文本） |
| 重载 | ✅ 需 `signature` 消歧；否则 `ambiguous` |
| 分部方法 | 取实现部分；只有声明 → `skipped` |
| 属性/事件访问器 | ❌ `skipped` |
| 局部函数、嵌套函数 | ❌ `skipped` |
| 抽象/接口声明 | ❌ `skipped` |
| 生成文件（`*.g.cs`、`auto-generated` 头） | ❌ `skipped` |
| 无法配对/超限 | `ambiguous` / `too-large`，不猜 |

复用现有 `maskSource` 与 `findMatchingBrace`；不引入 Roslyn 依赖。TS/Python 后续版本再做。

### 6.2 signature

- 形如 `void ApplyTargetTemperature(double value)`：返回类型 + 名称 + 参数类型/名称；构造函数 `Type(double value)`。
- 归一化：统一空白、去掉 `this`/`params` 的格式差异（保留语义文本）、统一换行。
- 重载必须填写；唯一符号可省略。
- 签名只用于定位，不进入 summary。

### 6.3 fingerprint

```
fingerprint = sha256(
  normalize(signature) + "\n" +
  normalize(maskedCode.slice(openBrace, closeBrace))
)
```

- `normalize`：统一换行、压缩空白、去空行。
- 注释在 `maskSource` 阶段去掉；字符串字面量 v1 **不计入**（日志/错误文案变化不触发行为变化）。
- 格式化、纯注释、空白变化 → 指纹不变。
- 局部变量改名 → 指纹变；由 Agent 判 `unchanged`，人确认。
- 不做语义等价归一化（成本高、易误判）。
- 指纹由插件计算；Agent 不能提交任意指纹；propose 只提交观察值 + `expectedFingerprint` 校验。

### 6.4 定位结果

| 结果 | 含义 |
|---|---|
| `changed` | 找到函数；当前指纹 ≠ 确认指纹 |
| `confirmed` | 找到函数；指纹一致 |
| `missing` | 路径/符号找不到 |
| `ambiguous` | 多个候选，签名无法消歧 |
| `skipped` | 局部/嵌套/属性访问器/生成代码/抽象声明 |
| `too-large` | 超过函数/文件上限 |

文件移动且符号仍在：Agent/人更新 `path`；指纹不变则不用改 summary。

### 6.5 限额与并发

- `maxFunctionBytes` 8 KB；`maxFileBytes` 1 MB；`maxBehaviors` 200；`maxScanItems` 10；`maxSummaryBytes` 4 KB。
- 读取前记录 `mtime + size`；propose 时重算指纹；不一致 `stale-read`。
- 扫描默认不返回完整函数体；`semantic_behavior get` 可带 `includeSource` 返回有界片段。
- 超限/超时/歧义必须返回结构化状态，不静默跳过。

---

## 7. 工具与路由

### 7.1 0.4.0 工具面

现有 5 个工具不变；新增 3 个：

| 工具 | 作用 |
|---|---|
| `behavior_scan` | 确定性扫描：changed/missing/ambiguous/skipped/too-large；`paths`、`maxItems`；不调模型 |
| `semantic_behavior` | `op: list/get/watch`；`get` 返回条目 + 当前指纹 + 状态；`watch` 创建条目（无 summary） |
| `semantic_upgrade` | v1→v2 dry-run/apply；默认 dryRun |

**0.4.0 不提供**：`propose`、`confirm`、`review` 相关 Agent 工具。人工摘要编辑走面板路由，不走 Agent 工具。

### 7.2 0.5.0 增加

- `semantic_behavior` 增加 `op: propose`：只写 `review`，要求 `expectedFingerprint`。
- `POST /semantic-drift/behaviors/confirm`：人接受/确认无变化/拒绝；理由必填。
- 面板待确认队列。
- 工具数仍为 8（propose 是同一工具的 op）；路由 +1。

### 7.3 路由

0.4.0 预计：

| 路由 | 作用 |
|---|---|
| `GET /semantic-drift/behaviors?workspace=` | 列表 + 现算状态（只读） |
| `POST /semantic-drift/behaviors/scan` | 面板触发的确定性扫描 |
| `POST /semantic-drift/behaviors/summary` | 人工填写/编辑已确认摘要；要求 `expectedFingerprint` + `confirmedReason` |
| `POST /semantic-drift/upgrade` | dry-run/apply |

0.5.0 增加：

| 路由 | 作用 |
|---|---|
| `POST /semantic-drift/behaviors/confirm` | 接受变化/确认无变化/拒绝 |

现有 9 个路由保留；0.4.0 预计 13 个，0.5.0 14 个。最终数字以 health 测试为准，不在本文件锁死。

### 7.4 写路径与原子性

- 所有写操作走 `store.ts` 的单一入口；新增 `mutateVocabulary(root, path, mutator)`，在写队列内 `load → mutate → validate → write`，避免 last-write-wins。
- 人工摘要写入需要 `expectedFingerprint`；不一致返回 `stale-read`，不覆盖。
- `semantic_upgrade` 与 behavior 写入都必须原子；失败不留下半写文件。
- 不新增第二套 store、第二套权限或后台 watcher。

### 7.5 工具描述与 token

- 新工具描述控制在一段话以内；`semantic_behavior` 的 `op` 枚举明确 0.4.0 只有 list/get/watch。
- 不把全部 summary 注入 prompt；工具默认不回传完整函数体。
- 发布前测量工具 schema 增量；若 prompt 成本明显上升，优先压缩描述，不牺牲安全规则。

---

## 8. 面板

### 8.1 0.4.0

- **概念详情**增加“行为”section：关联的 behavior、路径/符号、状态徽标、最近确认时间/理由、人工编辑摘要。
- **行为列表/详情**：按状态过滤（confirmed/stale/missing/ambiguous/unsummarized）；显示 fingerprint 变化、上次确认摘要。
- **人工摘要**：表单编辑 summary + 确认理由；保存时校验 `expectedFingerprint`；成功后 footer badge 确认，不加 toast。
- **未关联行为**：`conceptId` 为空的条目单独分组。
- **空态**：未开启行为功能时不显示；开启但无 watch 时给“如何 watch”的说明。
- **不做**：全局待确认队列、批量接受、代码内嵌查看器（0.5.0）。
- 中英文 key 同步；沿用现有 banner/footer badge 反馈通道。

### 8.2 0.5.0

- header “待确认 (N)”入口；队列每条显示旧 summary vs 新 summary、`changes`、`rationale`、`citations`、`intent`、状态徽标。
- 操作：接受变化、确认无变化、拒绝；理由必填；不做批量接受。
- 引用可复制；不内嵌完整代码查看器。

---

## 9. Prompt 与摘要 rubric

### 9.1 0.4.0（无 propose）

只加一段短规则，例如：

- 改一个被 watch 的函数前，先 `semantic_behavior get` 读已确认 summary。
- 改完代码后运行 `behavior_scan`；只报告变化，不自行写“已确认摘要”。
- 人工摘要只能由人在面板确认；Agent 不伪造 fingerprint。
- 命名规则继续使用 v1 注入段。

### 9.2 0.5.0（propose）

增加：

- `propose` 永远只写 `review`，不写 `summary/fingerprint/confirmedAt`。
- 判断行为变化必须引用具体代码行；`intent` 未知写 `unknown`。
- 不得把 proposal 说成“已确认”。
- 摘要 rubric：意图、输入边界、返回语义、副作用、失败行为、顺序/并发/幂等。
- 不写实现步骤（“先赋值再 if”），只写契约。

### 9.3 注入预算

- 行为规则 5–8 行；不注入全部 summary。
- 概念列表仍受 200 行/120 条预算约束；规模问题在 0.4.x 单独处理，不在本设计里扩大 prompt。

---

## 10. 安全、隐私、性能、成本

- **只读参考**：行为扫描只读；唯一写入是当前 workspace 的词表。
- **路径**：`path` 必须是 workspace 内相对 posix；拒绝绝对路径、`..`、符号链接逃逸；workspace 外不读。
- **不缓存源码**：只缓存定位结果（path+mtime+span），有界；指纹现算。
- **限额**：见 §6.5；超限/超时返回结构化状态。
- **token**：不回传完整函数体；扫描默认最多 5–10 条；`get` 可带 `includeSource` 但必须有界。
- **隐私**：验证仓库只读；真实项目名/路径/符号不得进插件仓库、测试、文档、issue、PR；结果只写 `.local/` 或 `/tmp`。
- **失败**：定位失败、超限、歧义都返回结构化状态，不静默跳过。
- **发布**：0.4.0 前完成迁移/备份演练；旧插件读 v2 的拒绝行为有测试。

---

## 11. 验证与验收

### 11.1 合成 fixture（可提交）

放 `test/fixtures/behavior/`，7 个 C# 用例：

| 编号 | 变更 | 期望 |
|---|---|---|
| F1 | 只改注释/格式 | 指纹不变；无 proposal |
| F2 | 局部变量改名 | 指纹变；proposal `unchanged` |
| F3 | 抽方法、行为等价 | 指纹变；proposal `unchanged` |
| F4 | 边界 `>` → `>=` | proposal `changed`，引用该行 |
| F5 | 新增副作用（事件/写库/日志） | proposal `changed`，列出副作用 |
| F6 | 异常类型/错误码变化 | proposal `changed` |
| F7 | 日志/错误文案变化 | 默认 `unchanged`（字符串不计入指纹） |

F2/F7 是产品口味用例：如果团队认为局部变量改名或错误文案也算行为，调整归一化或 rubric，而不是让模型猜。

### 11.2 临时校准仓库（本机 `.tmp/`，不提交）

- 2–3 个 C# 项目、50–100 个函数；覆盖重载、partial、泛型、表达式体、async、生成文件、接口/抽象、局部函数。
- 3–5 个已知变化：

| 编号 | 变更 | 预期 |
|---|---|---|
| K1 | 边界条件变化 | `changed` |
| K2 | 新增副作用 | `changed` |
| K3 | 异常/错误码变化 | `changed` |
| K4 | 抽方法/局部改名 | `unchanged` |
| K5 | null/边界校验新增 | `changed`（按 rubric 明确） |

- `manifest.json` 记录 before/after commit、`path+symbol+signature`、预期 verdict、意图说明。
- 结果只写 `.local/` 或 `/tmp`；不提交。

### 11.3 公开 OSS 参考仓库（可选）

- 一个小型 MIT/Apache C# 仓库，固定 commit；只读。
- 用于 locator 覆盖率、歧义/跳过率、性能；不提交、不修改。
- Agent 可给 1–2 个候选，维护者确认后再用。

### 11.4 真实仓库风险

当前没有可用的真实迭代仓库；临时仓库只能校准机制，不能证明“真实需求变化判断”。0.4.0 发布说明必须写清楚；0.5.0 前仍建议补真实仓库校准，或明确接受较低置信度。不要把临时仓库写成“真实项目验证”。

### 11.5 验收指标

| 指标 | 目标 |
|---|---|
| F1–F7 | ≥6/7；F4–F6 不漏 |
| locator 覆盖率 | ≥90%；ambiguous+skipped ≤5% |
| 指纹稳定性 | F1 0 误报 |
| 摘要稳定性 | 两次独立摘要核心契约等价 ≥8/10（0.5.0） |
| 审核有用率 | ≥7/10 proposal 有用（0.5.0） |
| 审核时间 | 中位 <60 秒/条（0.5.0） |
| 性能 | 20 个 watch 函数 <2 秒 |
| 写入 | 参考仓库 0 修改；只有词表副本变化 |
| 迁移 | v1/v2 矩阵全绿；backup/rollback 可用 |

### 11.6 测试矩阵

- v1 无 lifecycle / 有 planned / 非法 lifecycle。
- v2 无 behaviors / 空 behaviors / 有 behaviors / 非法 review。
- v1 + behaviors 拒绝；v2 旧插件拒绝。
- watch/list/get；changed/missing/ambiguous/skipped/too-large。
- 人工摘要写入 + stale-read。
- migration dry-run/apply/backup/rollback。
- 面板空态、opt-in 关闭、状态徽标、i18n。
- 子会话 workspace、非 ASCII 路径、多 workspace（沿用 0.3.1 回归）。
- 参考仓库零修改。

---

## 12. 里程碑与排期

### 12.1 0.4.0：v2 + 确定性基础

范围：v2 schema/校验/迁移/upgrade；C# locator/fingerprint；`behavior_scan`、`semantic_behavior` list/get/watch、`semantic_upgrade`；面板行为 section/列表/详情/人工摘要；opt-in；`mutateVocabulary`；测试/fixture/文档。

退出条件：§11.5 的 0.4.0 项达标；迁移矩阵全绿；20 个 watch 函数 <2 秒；旧插件读 v2 有明确错误。

### 12.2 0.5.0：proposal + 审核

范围：`semantic_behavior propose`；review 生命周期；面板待确认队列；prompt/rubric；临时/公开仓库校准；误报修正。

退出条件：§11.5 的 0.5.0 项达标；proposal 不进入 confirmed；理由必填；stale fingerprint 拒绝。

### 12.3 排期（建议，按 2026-11-29 起算）

| 日期 | 阶段 | 退出条件 |
|---|---|---|
| 11-30–12-03 | 本文审核、Frozen | 字段/默认值/兼容性/范围确认 |
| 12-04–12-07 | fixture + 临时校准仓库 | F1–F7、K1–K5、manifest |
| 12-08–12-10 | spike（2–3 天） | go/no-go；不通过就退回概念级备注或只做确定性变更提醒 |
| 12-11–12-24 | 0.4.0 实现 | 测试/迁移/面板/文档 |
| 12-25–01-04 | 0.5.0 实现 | proposal/审核队列/校准 |
| 01-05–01-09 | 发布缓冲 | schema v2 正式发布（0.4.0）；0.5.0 随后 |

**现实检查**：roadmap 的完整估算是 23–34 人日（约 5–7 周）；一个月（约 20 个工作日）要完成 0.4.0 + 0.5.0 是偏紧的。建议按 MVP 推进：

- 0.4.0：v2/迁移/locator/watch/list/scan/人工摘要面板；公开 OSS 校准可后补。
- 0.5.0：propose + 最小审核队列；不做 `behavior_candidates`、批量接受、TS/Python、复杂面板。
- 若时间不够，优先保 schema/迁移/校验/隐私，再砍校准和高级面板。
- 若真实仓库始终没有，0.5.0 的“需求变化”置信度低；发布说明必须写明。

### 12.4 可砍顺序

1. 公开 OSS 参考仓库校准（保留临时仓库 + fixture）。
2. `behavior_candidates`、批量接受、高级面板。
3. 真实仓库校准（标风险）。
4. TS/Python、跨函数/流程级分析。

**不可砍**：v1/v2 兼容、迁移/备份、路径安全、proposal 不能自动确认、参考仓库零修改、隐私。

---

## 13. 决策记录与待审项

### 13.1 已确认（2026-11-29）

| 项 | 结论 |
|---|---|
| 0.4.0 范围 | A：v2 + 确定性基础 + 人工摘要；proposal/review 留 0.5.0 |
| 函数范围 | 仅 C#；显式 watch；跳过局部/嵌套/属性访问器/生成代码 |
| LLM 路径 | Agent 工具驱动；插件不接 `ctx.llm` |
| 面板范围 | 0.4.0 行为 section/列表/详情/人工摘要；待确认队列留 0.5.0 |
| 验证仓库 | 暂用临时校准仓库；真实仓库风险明确记录 |
| v2 变更 | 先出本文，人工审核通过后再确认/实现 |

### 13.2 本文件采用的默认值（待审核）

| 项 | 默认 |
|---|---|
| bump 时机 | 第一次持久化 behavior |
| 空 behaviors | 省略；缺失按空 |
| 备份 | `.dsh/.backup/`，默认开启，可 `backup:false` |
| `requiresHuman`（v1→v2） | 空 |
| behavior id | 唯一；推荐 `<conceptId>.<lower_snake(action)>`，不强制前缀 |
| 显式 upgrade | 提供；可只升版本不写 behavior |
| watch | 显式 `path + symbol`；重载加 `signature` |
| 函数种类 | 方法/构造函数/表达式体/async；跳过局部/嵌套/属性访问器/抽象/接口/生成 |
| 指纹 | 去注释/格式/空白；字符串 v1 不计入；局部改名会变 |
| `behaviors.enabled` | 默认 `false` |
| 摘要上限 | 4 KB；maxBehaviors 200；maxScanItems 10；maxFunctionBytes 8 KB |
| proposal 权限 | Agent 只写 review；人确认；理由必填；0.5.0 |

### 13.3 需要审核人重点确认

- [ ] 字段名与 id 规则（`behaviors` / `BehaviorEntry` / `BehaviorReview` / `behavior id`）。
- [ ] 空 behaviors、备份默认、显式 upgrade、id 前缀是否按默认值。
- [ ] v1/v2 reader 矩阵与旧插件拒绝行为。
- [ ] C# 支持/跳过清单、signature、指纹归一化、字符串是否计入。
- [ ] 0.4.0/0.5.0 工具与面板边界；人工摘要路由是否只在面板。
- [ ] 验收指标与临时仓库风险是否接受。
- [ ] 排期是否按 MVP；schema v2 正式发布目标 2027 年 1 月初。
- [ ] 隐私与验证仓库规则。
- [ ] Frozen 前是否需要在项目词表登记全部新名称。

### 13.4 变更日志

| 日期 | 变更 |
|---|---|
| 2026-11-29 | 初稿；按 A 方案、C#/显式 watch、Agent 工具驱动、0.4/0.5 面板边界起草 |

---

## 附录 A：错误/状态速查

| 场景 | 结果 |
|---|---|
| 文件 `version: 3` | `version-unsupported` |
| v1 文件含 `behaviors` | `behaviors-not-allowed-in-v1` |
| 行为 id 与 concept id 冲突 | `behavior-id-invalid` |
| `conceptId` 不存在 | `behavior-concept-missing` |
| path 越界 | `behavior-path-invalid` |
| 重复 `path+symbol+signature` | `behavior-duplicate` |
| confirmed 缺 summary | `behavior-summary-missing` |
| 指纹格式错误 | `behavior-fingerprint-invalid` |
| propose 的 expectedFingerprint 过期 | `stale-read` |
| 符号找不到 | 扫描结果 `missing` |
| 重载无法消歧 | 扫描结果 `ambiguous` |
| 局部/生成/访问器 | 扫描结果 `skipped` |
| 函数/文件超限 | 扫描结果 `too-large` |

## 附录 B：正式实现前的词表登记清单

以下名称在 Frozen 后、写代码前，必须按项目规则用 `semantic_get` / `semantic_upsert` 登记（本文名称仍可能调整）：

- `behaviors` / `BehaviorEntry`
- `behavior.review` / `BehaviorReview`
- `behavior.review.kind` / `BehaviorReviewKind`（changed / unchanged）
- `behavior.summary` / `BehaviorSummary`
- `behavior.fingerprint` / `BehaviorFingerprint`
- `behavior.intent` / `BehaviorIntent`
- `behavior.citations` / `BehaviorCitation`
- `behavior.state` / `BehaviorState`（计算状态）
- `behavior.watch` / `BehaviorWatch`
- `semantic_upgrade` / `SemanticUpgrade`
- `behavior_scan` / `BehaviorScan`

登记时优先用 `semantic_get` 查重；已有近似概念则复用或显式 `semantic_accept` 记录偏差，不要另起同义名。
