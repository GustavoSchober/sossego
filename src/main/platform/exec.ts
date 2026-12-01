import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Roda um comando e devolve stdout, ou null se ele falhar/não existir. */
export async function run(cmd: string, args: string[], timeout = 4000): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 })
    return stdout
  } catch {
    return null
  }
}

const availability = new Map<string, boolean>()

/** O binário existe no PATH? O resultado é lembrado. */
export async function hasBinary(cmd: string): Promise<boolean> {
  const cached = availability.get(cmd)
  if (cached !== undefined) return cached
  const found = (await run('which', [cmd], 2000)) !== null
  availability.set(cmd, found)
  return found
}
