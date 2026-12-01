import { readdir, readFile, readlink } from 'node:fs/promises'
import { basename } from 'node:path'
import type { WindowObj } from '@shared/types'

/**
 * Último recurso: ler `/proc`.
 *
 * Não enxerga janelas nem títulos, então regras "por título" não valem aqui —
 * mas enxerga qualquer processo rodando e consegue encerrá-lo. Num Wayland sem
 * extensão de shell, é o que sobra, e ainda é um bloqueio de verdade.
 */

export interface ProcInfo {
  pid: number
  comm: string
  exePath?: string
  cmdline: string
}

export async function listProcesses(): Promise<ProcInfo[]> {
  let entries: string[]
  try {
    entries = await readdir('/proc')
  } catch {
    return []
  }

  const result: ProcInfo[] = []
  for (const entry of entries) {
    const pid = Number(entry)
    if (!Number.isInteger(pid) || pid <= 0) continue
    try {
      const comm = (await readFile(`/proc/${pid}/comm`, 'utf8')).trim()
      if (!comm) continue
      let exePath: string | undefined
      try {
        exePath = await readlink(`/proc/${pid}/exe`)
      } catch {
        // Processo de kernel ou sem permissão: seguimos só com o comm.
      }
      let cmdline = ''
      try {
        cmdline = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).replace(/\0/g, ' ').trim()
      } catch {
        cmdline = ''
      }
      result.push({ pid, comm, exePath, cmdline })
    } catch {
      // O processo morreu no meio da varredura — normal.
    }
  }
  return result
}

/** Converte processos em "janelas" sintéticas, uma por app, para o engine. */
export async function listProcessWindows(
  execIndex: Map<string, string>
): Promise<WindowObj[]> {
  const procs = await listProcesses()
  const seen = new Map<string, WindowObj>()

  for (const proc of procs) {
    const binName = (proc.exePath ? basename(proc.exePath) : proc.comm).toLowerCase()
    const uniqId = execIndex.get(binName) || binName
    // Um app com vários processos (navegadores) vira uma entrada só.
    if (seen.has(uniqId)) continue
    seen.set(uniqId, {
      sessionWindowId: `proc:${proc.pid}`,
      applicationUniqId: uniqId,
      winTitle: '',
      executablePath: proc.exePath,
      pid: proc.pid
    })
  }
  return [...seen.values()]
}

/** Encerra o processo. SIGTERM primeiro; o caller decide se insiste. */
export function terminateProcess(pid: number, force = false): boolean {
  try {
    process.kill(pid, force ? 'SIGKILL' : 'SIGTERM')
    return true
  } catch {
    return false
  }
}
