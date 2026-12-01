import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { AppItem } from '@shared/types'
import { logger } from '../../logger'

/**
 * Apps instalados, lidos dos arquivos `.desktop`.
 *
 * O id do app é o nome do arquivo sem extensão (`org.mozilla.firefox`), que é
 * o mesmo valor que o Wayland reporta como `app_id` e que o X11 costuma expor
 * como WM_CLASS. É o que torna o casamento confiável entre as duas sessões.
 */

function desktopDirs(): string[] {
  const home = homedir()
  const xdgData = process.env.XDG_DATA_DIRS?.split(':').filter(Boolean) ?? ['/usr/share', '/usr/local/share']
  return [
    join(home, '.local/share/applications'),
    join(home, '.var/app'), // Flatpak por usuário (varrido em profundidade abaixo)
    '/var/lib/flatpak/exports/share/applications',
    '/var/lib/snapd/desktop/applications',
    ...xdgData.map((d) => join(d, 'applications'))
  ]
}

function parseDesktopEntry(content: string): Record<string, string> {
  const result: Record<string, string> = {}
  let inDesktopEntry = false
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (line.startsWith('[')) {
      inDesktopEntry = line === '[Desktop Entry]'
      continue
    }
    if (!inDesktopEntry || !line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    // Ignora traduções (`Name[pt_BR]`) — ficamos com a chave base.
    if (key.includes('[')) continue
    result[key] = line.slice(eq + 1).trim()
  }
  return result
}

/** Tira os campos `%U`, `%f` etc. do Exec para chegar ao executável. */
function execToPath(exec: string): string {
  const cleaned = exec.replace(/%[a-zA-Z]/g, '').trim()
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  // `env VAR=1 /usr/bin/app` e `flatpak run com.x.Y` → pega o primeiro caminho útil.
  for (const part of parts) {
    if (part.includes('=') || part === 'env') continue
    return part
  }
  return parts[0]
}

/** StartupWMClass (minúsculo) → id do .desktop. Preenchido na varredura. */
const startupWmClassIndex = new Map<string, string>()
/** id do .desktop → nome do ícone declarado no arquivo. */
const iconNameIndex = new Map<string, string>()

export const getStartupWmClassIndex = (): Map<string, string> => startupWmClassIndex
export const getIconNameIndex = (): Map<string, string> => iconNameIndex

export async function listInstalledApps(): Promise<AppItem[]> {
  const byId = new Map<string, AppItem>()
  startupWmClassIndex.clear()
  iconNameIndex.clear()

  for (const dir of desktopDirs()) {
    let entries: string[]
    try {
      entries = await readdir(dir)
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.endsWith('.desktop')) continue
      const fullPath = join(dir, entry)
      try {
        const parsed = parseDesktopEntry(await readFile(fullPath, 'utf8'))
        if (parsed.NoDisplay === 'true' || parsed.Hidden === 'true') continue
        if (parsed.Type && parsed.Type !== 'Application') continue
        if (!parsed.Name) continue

        const applicationUniqId = basename(entry, '.desktop')
        // O primeiro diretório da lista vence (o do usuário sobrepõe o do sistema).
        if (byId.has(applicationUniqId)) continue

        byId.set(applicationUniqId, {
          applicationUniqId,
          name: parsed.Name,
          executablePath: parsed.Exec ? execToPath(parsed.Exec) : undefined,
          os: 'linux'
        })
        // StartupWMClass é a ponte oficial entre o .desktop e a janela aberta.
        if (parsed.StartupWMClass) {
          startupWmClassIndex.set(parsed.StartupWMClass.toLowerCase(), applicationUniqId)
        }
        if (parsed.Icon) iconNameIndex.set(applicationUniqId, parsed.Icon)
      } catch {
        // Um .desktop quebrado não pode derrubar a varredura inteira.
      }
    }
  }

  const apps = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  logger.info(`apps instalados encontrados: ${apps.length}`)
  return apps
}

/** Nomes de executável → id do .desktop, para casar processos com apps. */
export async function buildExecIndex(apps: AppItem[]): Promise<Map<string, string>> {
  const index = new Map<string, string>()
  for (const app of apps) {
    if (app.executablePath) {
      const bin = basename(app.executablePath).toLowerCase()
      if (bin && !index.has(bin)) index.set(bin, app.applicationUniqId)
    }
    // `org.mozilla.firefox` → o processo normalmente se chama `firefox`.
    const tail = app.applicationUniqId.split('.').pop()?.toLowerCase()
    if (tail && !index.has(tail)) index.set(tail, app.applicationUniqId)
  }
  return index
}
