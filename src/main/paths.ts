import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

/** Tudo do app mora aqui. Um diretório só, fácil de versionar ou apagar. */
export const DATA_DIR = join(homedir(), '.sossego')
export const LOGS_DIR = join(DATA_DIR, 'logs')
export const ICONS_DIR = join(DATA_DIR, 'icons')
export const DB_FILE = join(DATA_DIR, 'db.json')

/** Onde o DigitalZen original guarda os dados — usado só pelo importador. */
export const DIGITALZEN_DIR = join(homedir(), '.DigitalZen')

export function ensureDirs(): void {
  for (const dir of [DATA_DIR, LOGS_DIR, ICONS_DIR]) {
    mkdirSync(dir, { recursive: true })
  }
}
