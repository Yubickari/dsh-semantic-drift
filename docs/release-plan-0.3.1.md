# 0.3.1 发布方案（schema v1 收口版）

> **状态**：**已发布（2026-11-29）**。npm `latest` 为 0.3.1，GitHub Release `v0.3.1` 已创建，provenance 为 SLSA v1；本地 DSH desktop profile 已重载并返回 0.3.1（5 tools / 9 routes）。0.3.0 只作为预发布分支存在，从未打 tag 或发布 npm。
>
> **关联**：[0.3.0 发布方案](release-plan-0.3.0.md)（历史计划）；[#24](https://github.com/Yubickari/dsh-semantic-drift/issues/24)、[#22](https://github.com/Yubickari/dsh-semantic-drift/issues/22)、[#31](https://github.com/Yubickari/dsh-semantic-drift/issues/31)、[#26](https://github.com/Yubickari/dsh-semantic-drift/issues/26)、[#25](https://github.com/Yubickari/dsh-semantic-drift/issues/25)。
>
> **兼容性**：词表仍是 `version: 1`，不迁移；5 个工具、9 个路由不变；CLI 是 `bin`，不是 DSH 路由。

## 1. 摘要

0.3.1 在 0.3.0 预发布范围之上修复两个现场阻断项：

1. **子会话工作区解析**：子会话不是 workspace 成员，旧实现会回落到注册表的第一个工作区，导致提示和工具读到/写到另一个项目的词表。现在先按会话 cwd 找到包含它的注册工作区，找不到才回落 default。
2. **CLI 门禁完整性**：
   - `--changed` 改用 Git `-z` + `core.quotepath=false`，修复非 ASCII/特殊字符路径被引号转义后静默漏报；
   - 词表缺失或扫描截断时退出 2，不再假通过；
   - 文档与 Actions 示例明确要求词表随仓库提交。
3. **小修**：`semantic_get` 未命中 symbol 时不再输出多余的前导 `/`。

0.3.0 原范围（#24/#22/#31/#26/#25）全部保留。

## 2. 范围

| Issue | 变更 | 0.3.1 状态 |
|---|---|---|
| #24 | `docs/schema-evolution.md` + 版本 seam；v1 冻结，v2 仍为草案 | 保留 |
| #22 | `lifecycle` 字段、工具、prompt、detector、面板 | 保留 |
| #31 | `announceDetail` 默认 `compact` | 保留 |
| #26 | 批量 `semantic_upsert`、逐条结果、原子写、建议 id | 保留 |
| #25 | 只读 CLI + `--changed` + CI 示例 | 保留，门禁完整性修复 |
| 新增 | 子会话 workspace 解析 + 回归测试 | 修复 |
| 新增 | `--changed` 非 ASCII 路径 + 缺失词表/截断 fail-closed + 测试 | 修复 |

## 3. 验收清单

### 版本与发布

- [x] `package.json`、`src/index.ts` `VERSION`、`CHANGELOG` 三处 0.3.1。
- [x] `lib/` 重建并提交；`lib/cli.js` 在 npm pack 中。
- [x] 词表仍写 `version: 1`；旧文件直接可用；无迁移。
- [x] 5 tools / 9 routes 不变；CLI 是 bin。
- [x] `pnpm test`、`pnpm release:check`、CI 双 Node 矩阵全绿。
- [x] 打 `v0.3.1` 后 Release workflow 发布 npm 并生成 GitHub Release。

### 子会话 / CLI 修复

- [x] 子会话 id 不在 registry、cwd 在某个注册工作区内 → 解析到该工作区（prompt + tool 两条路径）。
- [x] 子会话 cwd 不在任何注册工作区 → 回落 Host default，不落到任意工作区。
- [x] 中文/特殊字符路径在 `--changed` 的 `changedFiles` 中保持原样，发现能被匹配。
- [x] 词表缺失 → exit 2，code `vocabulary-missing`。
- [x] 扫描截断 → exit 2，code `scan-truncated`（实现已审查；无低成本 fixture，未单独构造）。
- [x] `semantic_get` symbol 未命中消息无前导 `/`。

### 0.3.0 范围回归

- [x] lifecycle 省略/planned/active/deprecated/非法值矩阵；序列化省略 active；幂等。
- [x] `semantic_list` 非 active + counts；`semantic_get` 总是输出有效 lifecycle。
- [x] prompt 非 active 标记；compact 同样。
- [x] `term-unmapped` 跳过 planned + deprecated。
- [x] 批量 upsert：12 条一次创建；1 条坏、其余成功；suggestion 有测试；无自动写入。
- [x] CLI 干净 0 / 发现 1 / 错误 2；`--changed` 变更路径过滤；JSON 结构；<5 s 目标。
- [x] Action 示例 YAML 可解析，不需要 secret。

## 4. 现场验证摘要

对 0.3.0 预发布版本的验证覆盖 20 个会话（14 个 root + 6 个子会话）、80 次 root 插件调用：

- 词表写入：50 created / 24 updated / 1 条批量项失败（term 冲突，其余 20 条正常）；最终 110 条概念、10 条例外、1 条 planned。
- 扫描：全量 1,799 文件 / 19.1 MB / 1.9 s；未截断；high/medium 下 123 条发现，其中 105 duplicate-type、18 contract-drift；例外静音 34 条。
- 提示：compact 5.7 KB（full 约 12.9 KB），110 条概念，未超过 120 条上限。
- 阻断项：6/6 本周子会话拿到另一个工作区的 27 条词表；CLI 中文路径 `--changed` 复现 0 发现 + exit 0，词表缺失复现 exit 0。
- 两个阻断项均已在本版修复，并加入回归测试；2026-11-29 复验通过后发布。

## 4.1 发布结果（2026-11-29）

| 检查 | 结果 |
|---|---|
| npm `latest` | `0.3.1` |
| npm 版本 | `0.1.4…0.2.1, 0.3.1` |
| provenance | `https://slsa.dev/provenance/v1`；publisher `GitHub Actions` |
| GitHub Release | `v0.3.1`，非 prerelease |
| 发布 bin | `npx dsh-semantic-drift@0.3.1 --version` → `0.3.1` |
| 发布包 mount | 5 tools / 9 routes / 1 prompt section，VERSION `0.3.1` |
| 本地 profile health | `version: 0.3.1`、`tools: 5`、`routes: 9`、`promptSection: true` |
| marketplace 索引 | 发布时仍为 0.2.1；条目无版本字段，索引重建后自动解析 npm 版本 |

## 5. 发布步骤

1. `pnpm build`、`pnpm release:check`、`pnpm test`。
2. 提交源码、测试、文档和重建的 `lib/`；推送 `release/0.3.1`。
3. 开 PR，等 CI 双 Node 矩阵通过，merge commit 合入 `main`。
4. `git tag -a v0.3.1 -m "0.3.1"`，推送 tag；Release workflow 通过 OIDC 发布 npm。
5. 验证 `npm view dsh-semantic-drift version`、provenance、GitHub Release、干净 profile 的 `/semantic-drift/health`（5 tools / 9 routes）。
6. marketplace 条目没有版本字段；版本发布不需要改入口，索引重建后自动显示 npm 版本。

## 6. 风险

- **词表未提交**：CLI 现在会 fail closed；接入 CI 时必须提交 `.dsh/semantics.yaml` 或显式 `--vocabulary`。
- **非 ASCII 路径**：新增测试覆盖；若仍有 Git 版本差异，`-z` 是 Git 的标准输出，兼容性风险低。
- **子会话回落**：仍保留 default 回落以兼容无 cwd 的场景；本次修复只堵住“cwd 明确但被忽略”的路径。
- **0.3.0 文档历史**：`release-plan-0.3.0.md` 保留为历史计划，当前计划以本文件为准。
