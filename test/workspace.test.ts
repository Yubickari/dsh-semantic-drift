import { strict as assert } from 'node:assert'
import test from 'node:test'
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSemanticTools } from '../src/tools.ts'
import type { SemanticToolHost } from '../src/tools.ts'
import { createWorkspaceResolver, pathWithin } from '../src/workspace.ts'
import type { WorkspaceContext, WorkspaceTarget } from '../src/workspace.ts'
import type { SemanticService } from '../src/service.ts'

async function directory(label: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), `semantic-drift-workspace-${label}-`))
  await mkdir(join(root, '.dsh'), { recursive: true })
  return root
}

test('a subagent session resolves the workspace that contains its cwd', async () => {
  const first = await directory('first')
  const second = await directory('second')
  const ctx: WorkspaceContext = {
    get(name: string): unknown {
      if (name === 'workspaceRegistry') {
        return {
          list: () => [
            { id: 'w1', title: 'first', path: first, sessionIds: ['root-1'] },
            { id: 'w2', title: 'second', path: second, sessionIds: [] },
          ],
        }
      }
      if (name === 'workingDirectory') return { defaultDirectory: first }
      return undefined
    },
  }
  const resolver = createWorkspaceResolver(ctx)

  const byCwd = await resolver.resolveForSession('subagent-1', second)
  assert.equal(byCwd.path, realpathSync(second))
  assert.equal(byCwd.title, 'second')
  assert.equal(byCwd.resolvedFrom, 'session')

  // The legacy fallback remains for a session with neither a registry entry nor
  // a usable cwd; the fix must not turn a missing cache into a hard failure.
  const fallback = await resolver.resolveForSession('subagent-1')
  assert.equal(fallback.path, realpathSync(first))

  // A cwd outside every registered workspace lands in the Host default, never in
  // an arbitrary other workspace.
  const outsider = await directory('outsider')
  const outside = await resolver.resolveForSession('subagent-1', outsider)
  assert.equal(outside.path, realpathSync(first))
})

test('pathWithin accepts a nested cwd and rejects an unrelated directory', async () => {
  const root = await directory('root')
  const nested = join(root, 'src', 'Feature')
  await mkdir(nested, { recursive: true })
  const other = await directory('other')
  assert.equal(pathWithin(root, nested), true)
  assert.equal(pathWithin(root, root), true)
  assert.equal(pathWithin(root, other), false)
  assert.equal(pathWithin(root, join(root, '..', 'elsewhere')), false)
})

test('the tool passes the session cwd to workspace resolution', async () => {
  const seen: Array<[string | undefined, string | undefined]> = []
  const service = {
    async state() {
      return {
        workspace: { path: '/workspace', resolvedFrom: 'session' },
        vocabulary: {
          file: '/workspace/.dsh/semantics.yaml',
          relativeFile: '.dsh/semantics.yaml',
          exists: true,
          document: { version: 1, concepts: [] },
          issues: [],
          valid: true,
        },
      }
    },
  } as unknown as SemanticService
  const host: SemanticToolHost = {
    service,
    async resolveForSession(sessionId?: string, sessionCwd?: string): Promise<WorkspaceTarget> {
      seen.push([sessionId, sessionCwd])
      return { path: '/workspace', resolvedFrom: 'session' }
    },
  }
  const list = buildSemanticTools(host).find(tool => tool.name === 'semantic_list')
  assert.ok(list !== undefined)
  const result = await list.execute({}, { agent: { session: { id: 'subagent-1', header: { cwd: '/repo' } } } })
  assert.equal((result as { ok: boolean }).ok, true)
  assert.deepEqual(seen, [['subagent-1', '/repo']])
})
