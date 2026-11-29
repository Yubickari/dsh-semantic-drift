/**
 * System-prompt section: what the model needs to know about the vocabulary
 * before it names something.
 *
 * The section is a function, not a string, so it is rebuilt for every prompt
 * assembly. The file itself is read synchronously and cached by mtime: the
 * vocabulary is a few kilobytes, and a stale prompt would be worse than a
 * millisecond of I/O.
 *
 * Budget: at most 200 lines. Concepts beyond that are summarized as a count, so
 * a large vocabulary cannot crowd out the rest of the prompt.
 *
 * @module dsh-semantic-drift/prompt
 */

import { readFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { announceEnabled } from './config.ts'
import type { ConceptKind, ConceptLifecycle } from './protocol.ts'
import { CONCEPT_KINDS, CONCEPT_LIFECYCLES, DEFAULT_VOCABULARY_PATH } from './protocol.ts'
import type { SemanticConfig } from './service.ts'
import { pathWithin, workspaceKey } from './workspace.ts'
import type { WorkspaceResolver } from './workspace.ts'

/** Stable section name; a scoped section with this name shadows the global one. */
export const PROMPT_SECTION = 'plugin:semantic-drift'

/** Order inside the shared tool-guidance band. */
export const PROMPT_SECTION_ORDER = 210

/** Hard line budget for the whole section. */
const MAX_LINES = 200

/** Concepts listed at most; the rest is summarized. */
const MAX_CONCEPTS = 120

/** What one vocabulary file contributed to the section. */
type VocabularyBody =
  | { kind: 'missing' }
  | { kind: 'invalid'; message: string }
  | { kind: 'concepts'; lines: string[]; count: number }

/** Cached body, keyed by absolute vocabulary path. */
interface CachedLines {
  mtimeMs: number
  size: number
  body: VocabularyBody
}

const cache = new Map<string, CachedLines>()

function oneLine(text: string, limit = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1)}…`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Read the concept lines of one vocabulary file, tolerating any hand edit. */
function conceptLines(file: string, detail: 'full' | 'compact'): VocabularyBody {
  const cacheKey = `${file}\u0000${detail}`
  let info
  try {
    info = statSync(file)
  } catch {
    return { kind: 'missing' }
  }
  const cached = cache.get(cacheKey)
  if (cached !== undefined && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
    return cached.body
  }
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return { kind: 'missing' }
  }
  let raw: unknown
  try {
    raw = parseYaml(text)
  } catch (error) {
    const body: VocabularyBody = { kind: 'invalid', message: oneLine(error instanceof Error ? error.message : String(error)) }
    cache.set(cacheKey, { mtimeMs: info.mtimeMs, size: info.size, body })
    return body
  }
  if (!isRecord(raw) || !Array.isArray(raw.concepts)) {
    const body: VocabularyBody = { kind: 'invalid', message: 'the file is not a mapping with a `concepts` list' }
    cache.set(cacheKey, { mtimeMs: info.mtimeMs, size: info.size, body })
    return body
  }
  const concepts = raw.concepts.filter(isRecord) as Array<Record<string, unknown>>
  const lines: string[] = []
  for (const entry of concepts.slice(0, MAX_CONCEPTS)) {
    const id = typeof entry.id === 'string' ? entry.id : ''
    const canonical = isRecord(entry.canonical) ? entry.canonical : {}
    const symbol = typeof canonical.symbol === 'string' ? canonical.symbol : ''
    if (id === '' || symbol === '') continue
    const lifecycle = typeof entry.lifecycle === 'string'
      && entry.lifecycle !== 'active'
      && (CONCEPT_LIFECYCLES as readonly string[]).includes(entry.lifecycle)
      ? (entry.lifecycle as ConceptLifecycle)
      : undefined
    const marker = lifecycle === undefined ? '' : ` [${lifecycle}]`
    if (detail === 'compact') {
      lines.push(`- ${id} -> ${symbol}${marker}`)
      continue
    }
    const kind = typeof entry.kind === 'string' && (CONCEPT_KINDS as readonly string[]).includes(entry.kind)
      ? (entry.kind as ConceptKind)
      : undefined
    const note = typeof entry.note === 'string' ? oneLine(entry.note) : ''
    const head = kind === undefined ? `${id} -> ${symbol}${marker}` : `${id} (${kind}) -> ${symbol}${marker}`
    lines.push(note === '' ? `- ${head}` : `- ${head}: ${note}`)
  }
  const body: VocabularyBody = { kind: 'concepts', lines, count: concepts.length }
  cache.set(cacheKey, { mtimeMs: info.mtimeMs, size: info.size, body })
  return body
}

/** The vocabulary file that applies to the calling session, when it can be found. */
function vocabularyFileFor(ctx: unknown, config: SemanticConfig, workspace: WorkspaceResolver): {
  file: string
  workspacePath: string
} {
  const relative = config.vocabularyPath !== undefined && config.vocabularyPath.trim() !== ''
    ? config.vocabularyPath.trim()
    : DEFAULT_VOCABULARY_PATH
  const context = ctx as { get?: (name: string) => unknown }
  const list = workspace.list()
  let ownerPath: string | undefined
  let sessionCwd: string | undefined
  try {
    const agents = context.get?.('agents') as { currentInitiator?: () => { id: string } | undefined } | undefined
    const sessionId = agents?.currentInitiator?.()?.id
    if (sessionId !== undefined) {
      try {
        const registry = context.get?.('workspaceRegistry') as
          | { list(): Array<{ path: string; sessionIds?: readonly unknown[] }> }
          | undefined
        const owner = registry?.list().find(item => (item.sessionIds ?? []).some(id => String(id) === sessionId))
        if (owner !== undefined && typeof owner.path === 'string') ownerPath = owner.path
      } catch {
        ownerPath = undefined
      }
      // A subagent is not a workspace member; its session header still carries
      // the cwd, which is enough to find the workspace that contains it.
      try {
        const sessions = context.get?.('sessions') as
          | { get?: (id: string) => { header?: { cwd?: unknown } } | undefined }
          | undefined
        const cwd = sessions?.get?.(sessionId)?.header?.cwd
        if (typeof cwd === 'string' && cwd !== '') sessionCwd = cwd
      } catch {
        sessionCwd = undefined
      }
    }
  } catch {
    ownerPath = undefined
    sessionCwd = undefined
  }
  const ownerByCwd = sessionCwd === undefined
    ? undefined
    : list.find(item => pathWithin(item.path, sessionCwd))
  const workspacePath = ownerPath ?? ownerByCwd?.path ?? workspace.defaultDirectory()
  return { file: resolve(workspacePath, relative), workspacePath }
}

/**
 * Build the prompt section text for the current assembly.
 * @param ctx - host context, used only to find the calling session.
 * @param config - live plugin config.
 * @param workspace - workspace resolver.
 */
export function buildPromptText(ctx: unknown, config: SemanticConfig, workspace: WorkspaceResolver): string {
  const header = [
    '## Project vocabulary (dsh-semantic-drift)',
    'This project records its business concepts in one versioned vocabulary file.',
    'Rules:',
    '- Before adding or renaming a data field, type, enum or message, call `semantic_get` with the concept id or canonical symbol.',
    '- Name the thing exactly as `canonical.symbol` spells it.',
    '- If the concept is missing from the list below, call `semantic_upsert` to register it first.',
    '- If a known spelling must stay, call `semantic_accept` with a reason.',
    '- If a name has to differ from the canonical (an external contract, legacy serialization), record that deviation with `semantic_accept` instead of leaving it silent.',
  ]
  let body: string[]
  try {
    const { file, workspacePath } = vocabularyFileFor(ctx, config, workspace)
    // The panel writes one override per workspace; only this workspace's
    // vocabulary may be injected, so the default is a fallback, never a veto.
    if (!announceEnabled(config.announceToAgent, config.announceByWorkspace, workspaceKey(workspacePath))) return ''
    const lines = conceptLines(file, config.announceDetail)
    if (lines.kind === 'missing') {
      body = [
        '',
        `No concept is recorded yet for ${basename(workspacePath)} (expected vocabulary file: \`${file}\`).`,
        'When you introduce a domain term, register it with `semantic_upsert`; a vocabulary that starts empty stays empty.',
      ]
    } else if (lines.kind === 'invalid') {
      body = [
        '',
        `The vocabulary file \`${file}\` cannot be parsed (${lines.message}).`,
        'Treat the vocabulary as unknown, not as empty: reads report no concepts, and every write is refused until the file is fixed by hand.',
      ]
    } else {
      body = ['', `Concepts (${lines.count}):`, ...lines.lines]
      if (lines.count > lines.lines.length) {
        body.push(`- ... ${lines.count - lines.lines.length} more; call \`semantic_list\` for the rest.`)
      }
    }
  } catch {
    // The workspace could not be resolved: fall back to the global default.
    if (!announceEnabled(config.announceToAgent)) return ''
    body = ['', 'The vocabulary file could not be read; call `semantic_list` to check it.']
  }
  const all = [...header, ...body]
  if (all.length <= MAX_LINES) return all.join('\n')
  return [...all.slice(0, MAX_LINES - 1), `- (truncated at ${MAX_LINES} lines)`].join('\n')
}
