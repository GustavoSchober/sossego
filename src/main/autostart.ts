import { app } from 'electron'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdir, writeFile, rm, access } from 'node:fs/promises'
import { logger } from './logger'

/**
 * Inicialização automática no Linux.
 *
 * `app.setLoginItemSettings` não é confiável aqui — o padrão do freedesktop é
 * um arquivo `.desktop` em `~/.config/autostart`, e é isso que os ambientes de
 * verdade leem. Escrevemos o arquivo nós mesmos.
 */

const AUTOSTART_DIR = join(homedir(), '.config', 'autostart')
const AUTOSTART_FILE = join(AUTOSTART_DIR, 'sossego.desktop')

/**
 * Caminho do executável a chamar no boot.
 *
 * Empacotado: o AppImage (`APPIMAGE`) ou o próprio binário. Em
 * desenvolvimento não faz sentido registrar nada — seria o binário do Electron
 * sem o projeto, que não abre coisa nenhuma.
 */
function launchCommand(): string | null {
  if (!app.isPackaged) return null
  const appImage = process.env.APPIMAGE
  return appImage || process.execPath
}

export async function isAutostartEnabled(): Promise<boolean> {
  try {
    await access(AUTOSTART_FILE)
    return true
  } catch {
    return false
  }
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  const command = launchCommand()

  if (!enabled) {
    await rm(AUTOSTART_FILE, { force: true })
    return false
  }

  if (!command) {
    logger.debug('inicialização automática ignorada: rodando em desenvolvimento')
    return false
  }

  const entry = [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Sossego',
    'Comment=Seu tempo de tela, nos seus termos',
    `Exec="${command}" --hidden`,
    'Icon=sossego',
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    'X-KDE-autostart-enabled=true',
    'StartupWMClass=sossego',
    ''
  ].join('\n')

  await mkdir(AUTOSTART_DIR, { recursive: true })
  await writeFile(AUTOSTART_FILE, entry, 'utf8')
  return true
}

/** Alinha o estado do sistema com a preferência salva. */
export async function syncAutostart(wanted: boolean): Promise<void> {
  try {
    const current = await isAutostartEnabled()
    if (current === wanted) return
    const applied = await setAutostart(wanted)
    if (applied === wanted) {
      logger.info(`abrir ao iniciar: ${wanted ? 'ligado' : 'desligado'}`)
    }
  } catch (e) {
    logger.warn(`não consegui ajustar a inicialização automática: ${e}`)
  }
}
