#!/usr/bin/env tsx
/**
 * Writes docs/SCHEMA.md and src/lib/database.types.ts from the local database,
 * so neither can say anything that is not true of the migrations.
 *
 *   npx supabase db start && npx supabase db reset
 *   npm run db:describe               write both
 *   npm run db:describe -- --check    fail if either is out of date
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

interface Column {
  name: string
  type: string
  required: boolean
  default: string | null
  allowed: string[] | null
  about: string | null
}
interface Link {
  columns: string[]
  to: string
  on_delete: string
}
interface Policy {
  name: string
  command: string
  using: string | null
  check: string | null
}
interface Grant {
  who: 'anon' | 'authenticated'
  action: string
  /** Null when it covers the whole table. */
  columns: string[] | null
}
interface Table {
  name: string
  about: string | null
  key: string[]
  columns: Column[]
  links: Link[]
  policies: Policy[]
  grants: Grant[]
}
interface Func {
  schema: string
  name: string
  args: string
  returns: string
  who: string[]
  about: string | null
}

const SCHEMA = `
select json_build_object(
  'tables', (
    select json_agg(json_build_object(
      'name', t.relname,
      'about', obj_description(t.oid, 'pg_class'),
      'key', (select json_agg(a.attname order by k.n)
              from pg_constraint c, unnest(c.conkey) with ordinality k(col, n)
              join pg_attribute a on a.attnum = k.col
              where c.conrelid = t.oid and c.contype = 'p' and a.attrelid = t.oid),
      'columns', (
        select json_agg(json_build_object(
          'name', a.attname,
          'type', format_type(a.atttypid, a.atttypmod),
          'required', a.attnotnull,
          'default', case when a.attidentity <> '' then 'numbered' else pg_get_expr(d.adbin, d.adrelid) end,
          'allowed', (
            select json_agg(m[1]) from pg_constraint c,
              regexp_matches(pg_get_constraintdef(c.oid), '''([^'']*)''::text', 'g') m
            where c.conrelid = t.oid and c.contype = 'c' and c.conkey = array[a.attnum]
              and pg_get_constraintdef(c.oid) like '%= ANY (ARRAY[%'
          ),
          'about', col_description(t.oid, a.attnum)
        ) order by a.attnum)
        from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      ),
      'links', (
        select coalesce(json_agg(json_build_object(
          'columns', (select json_agg(a.attname order by k.n)
                      from unnest(c.conkey) with ordinality k(col, n)
                      join pg_attribute a on a.attrelid = t.oid and a.attnum = k.col),
          'to', case when f.relnamespace = 'public'::regnamespace then f.relname
                     else f.relnamespace::regnamespace || '.' || f.relname end,
          'on_delete', c.confdeltype
        ) order by c.conkey, f.relname), '[]')
        from pg_constraint c join pg_class f on f.oid = c.confrelid
        where c.conrelid = t.oid and c.contype = 'f'
      ),
      'policies', (
        select coalesce(json_agg(json_build_object(
          'name', p.policyname, 'command', p.cmd, 'using', p.qual, 'check', p.with_check
        ) order by array_position(array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], p.cmd), p.policyname), '[]')
        from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname
      ),
      'grants', (
        select coalesce(json_agg(json_build_object(
          'who', who, 'action', action,
          'columns', case when has_table_privilege(who, t.oid, action) then null else (
            select json_agg(a.attname order by a.attnum) from pg_attribute a
            where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
              and has_column_privilege(who, t.oid, a.attnum, action)
          ) end
        ) order by who, n), '[]')
        from unnest(array['anon', 'authenticated']) who,
             unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) with ordinality x(action, n)
        where case when action = 'DELETE' then has_table_privilege(who, t.oid, action)
                   else has_any_column_privilege(who, t.oid, action) end
      )
    ) order by t.relname)
    from pg_class t where t.relnamespace = 'public'::regnamespace and t.relkind = 'r'
  ),
  'functions', (
    select json_agg(json_build_object(
      'schema', p.pronamespace::regnamespace::text,
      'name', p.proname,
      'args', pg_get_function_identity_arguments(p.oid),
      'returns', format_type(p.prorettype, null),
      'who', (select coalesce(json_agg(who), '[]') from unnest(array['anon', 'authenticated']) who
              where has_function_privilege(who, p.oid, 'EXECUTE')),
      'about', obj_description(p.oid, 'pg_proc')
    ) order by p.proname)
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  ),
  'exposed_views', (
    select count(*) from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('v', 'm', 'p', 'f')
  )
) as doc`

function cli(...args: string[]): string {
  return execFileSync('scripts/supabase.sh', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 32 * 1024 * 1024,
  })
}

const answer = JSON.parse(cli('db', 'query', '--agent', 'no', '-o', 'json', '--read-only', SCHEMA)) as {
  doc: { tables: Table[]; functions: Func[]; exposed_views: number }
}[]
const { tables, functions, exposed_views } = answer[0]!.doc

const undescribed = [
  ...tables.filter((t) => !t.about).map((t) => `table ${t.name}`),
  ...tables.flatMap((t) => t.columns.filter((c) => !c.about).map((c) => `column ${t.name}.${c.name}`)),
  ...functions.filter((f) => !f.about).map((f) => `function ${f.schema}.${f.name}`),
  // This page does not know how to show these yet, and must not leave them out quietly.
  ...(exposed_views ? ['a view, which scripts/describe-schema.ts cannot describe yet'] : []),
]
if (undescribed.length) {
  console.error(`Say what these are for, with "comment on" in the migration:\n  ${undescribed.join('\n  ')}`)
  process.exit(1)
}

// ------------------------------------------------------------- the page --

const WHO = { anon: 'Signed out', authenticated: 'Signed in' }
const DOES: Record<string, string> = { SELECT: 'read', INSERT: 'add', UPDATE: 'change', DELETE: 'delete' }
const ON_DELETE: Record<string, string> = { c: 'deleted with it', n: 'emptied when it is deleted' }

const cell = (text: string) => text.replace(/\s+/g, ' ').replaceAll('|', '\\|')
const code = (text: string) => `\`${cell(text)}\``
const codes = (names: string[]) => names.map(code).join(', ')
const row = (...cells: string[]) => `| ${cells.join(' | ')} |`
const link = (name: string) => (name.includes('.') ? code(name) : `[${name}](#${name})`)

/** Nearly everything carries band_id. Drawn only where it is the one way to the band. */
function drawn(table: Table): Link[] {
  const others = table.links.filter((l) => l.to !== 'bands')
  const inBand = others.filter((l) => !l.to.includes('.'))
  return inBand.length ? others : table.links
}

function diagram(): string[] {
  const lines = tables.flatMap((t) =>
    drawn(t).map((l) => {
      const own = l.columns.filter((c) => c !== 'band_id' || l.columns.length === 1)
      const unique = t.key.length === own.length && t.key.every((k) => own.includes(k))
      const optional = own.some((name) => !t.columns.find((c) => c.name === name)!.required)
      return `  ${l.to.replace('.', '_')} ${optional ? '|o' : '||'}--${unique ? 'o|' : 'o{'} ${t.name} : "${own.join(', ')}"`
    }),
  )
  return ['```mermaid', 'erDiagram', ...lines.sort(), '```']
}

function describe(t: Table): string[] {
  const out = [`### ${t.name}`, '', t.about!, '', '| Column | Type | | What it is |', '| --- | --- | --- | --- |']
  for (const c of t.columns) {
    const notes = [
      t.key.includes(c.name) ? 'key' : c.required ? '' : 'optional',
      c.default && !/gen_random_uuid|now\(\)/.test(c.default) ? `starts as ${code(c.default.replace(/::[a-z ]+(\[\])?$/, ''))}` : '',
    ]
    const about = c.allowed ? `${c.about} One of ${codes(c.allowed)}.` : c.about!
    out.push(row(code(c.name), c.type, notes.filter(Boolean).join(', '), cell(about)))
  }
  if (t.links.length) {
    out.push('')
    for (const l of t.links) {
      const then = ON_DELETE[l.on_delete]
      out.push(`- ${codes(l.columns)} → ${link(l.to)}${then ? `, ${then}` : ''}`)
    }
  }
  out.push('', '| Who | Can | Columns |', '| --- | --- | --- |')
  for (const g of t.grants) {
    out.push(row(WHO[g.who], DOES[g.action]!, g.columns ? codes(g.columns) : 'all'))
  }
  out.push('', 'and only rows where:', '')
  for (const p of t.policies) {
    const rules = [...new Set([p.using, p.check].filter((rule) => rule !== null))]
    out.push(`- **${p.command === 'ALL' ? 'anything' : DOES[p.command]}** (${p.name}): ${rules.map(code).join(', then ')}`)
  }
  return [...out, '']
}

function calls(schema: string): string[] {
  return functions
    .filter((f) => f.schema === schema)
    .map((f) =>
      schema === 'public'
        ? row(code(f.name), f.args ? code(f.args) : '', f.returns, f.who.includes('anon') ? 'everybody' : f.who.length ? 'signed in' : 'nobody', cell(f.about!))
        : row(code(f.name), cell(f.about!)),
    )
}

const page = [
  '<!-- Generated by `npm run db:describe`. Do not edit: change the database and run it again. -->',
  '',
  '# Database schema',
  '',
  'Every table, column and function, generated from the migrations. For how the',
  'pieces work together, and how to change them, see [DATABASE.md](DATABASE.md).',
  '',
  ...diagram(),
  '',
  'Nearly every table also carries `band_id`, which is left out above. Links include',
  'it, so a row of one band cannot refer to a row of another.',
  '',
  '## Tables',
  '',
  'A person can do something only if the table allows the action **and** a rule',
  'allows the row. No rule means no.',
  '',
  ...tables.flatMap(describe),
  '## Functions the app calls',
  '',
  '| Function | Takes | Returns | Who can call it | What it does |',
  '| --- | --- | --- | --- | --- |',
  ...calls('public'),
  '',
  '## Functions behind the rules',
  '',
  'In the schema `private`, which cannot be reached from outside.',
  '',
  '| Function | What it does |',
  '| --- | --- |',
  ...calls('private'),
  '',
].join('\n')

// ------------------------------------------------------------ the types --

const types = execFileSync('npx', ['oxfmt', '--stdin-filepath', 'database.types.ts'], {
  encoding: 'utf8',
  input: `// Generated by \`npm run db:describe\`. Do not edit.\n${cli('gen', 'types', '--schema', 'public')}`,
})

const files = { 'docs/SCHEMA.md': page, 'src/lib/database.types.ts': types }
if (process.argv.includes('--check')) {
  const stale = Object.entries(files).filter(([path, text]) => {
    try {
      return readFileSync(path, 'utf8') !== text
    } catch {
      return true
    }
  })
  if (stale.length) {
    console.error(`Out of date: ${stale.map(([path]) => path).join(', ')}. Run \`npm run db:describe\` and commit the result.`)
    process.exit(1)
  }
  console.log('The schema page and types match the database.')
} else {
  for (const [path, text] of Object.entries(files)) writeFileSync(path, text)
  console.log(`Wrote ${Object.keys(files).join(' and ')}`)
}
