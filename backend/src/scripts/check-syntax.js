import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

// Parses every source and test file without running it. A syntax error stops
// the gate before lint or tests can pass over it.
const roots = ['src', 'tests']

async function findJsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      files.push(...(await findJsFiles(fullPath)))
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(fullPath)
    }
  }

  return files
}

const files = (await Promise.all(roots.map((root) => findJsFiles(root)))).flat().sort()
const failures = []

for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
  } catch (error) {
    const message = error.stderr?.toString().trim() || error.message
    failures.push(`${file}\n${message}`)
  }
}

if (failures.length > 0) {
  console.error(`Syntax check failed in ${failures.length} file(s):\n\n${failures.join('\n\n')}`)
  process.exit(1)
}

console.log(`Syntax check passed for ${files.length} file(s).`)
