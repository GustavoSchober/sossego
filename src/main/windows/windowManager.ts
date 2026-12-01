import { BrowserWindow, Tray, Menu, app, nativeImage, shell } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { data } from '../storage/db'
import { logger } from '../logger'
import { engineEvents } from '../engine/engine'

/**
 * Janelas e bandeja.
 *
 * A janela principal fecha para a bandeja em vez de encerrar o app: com os
 * bloqueios rodando no processo principal, fechar a janela não pode significar
 * desligar a proteção.
 */

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
/** Sinalizador para distinguir "fechar janela" de "sair de verdade". */
let isQuitting = false

function rendererEntry(hash = ''): { url?: string; file?: string; hash: string } {
  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    return { url: `${process.env.ELECTRON_RENDERER_URL}${hash ? `#${hash}` : ''}`, hash }
  }
  return { file: join(__dirname, '../renderer/index.html'), hash }
}

export function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show()
    mainWindow.focus()
    return mainWindow
  }

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 880,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: 'Sossego',
    backgroundColor: '#11131a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.on('close', (event) => {
    if (isQuitting) return
    // Minimizar para a bandeja mantém os bloqueios vivos.
    event.preventDefault()
    mainWindow?.hide()
    if (data().settings.notifications.isShowMinimizeToTrayMsg) {
      logger.info('janela escondida na bandeja; o app continua rodando')
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const entry = rendererEntry()
  if (entry.url) void mainWindow.loadURL(entry.url)
  else void mainWindow.loadFile(entry.file as string)

  return mainWindow
}

export const getMainWindow = (): BrowserWindow | null =>
  mainWindow && !mainWindow.isDestroyed() ? mainWindow : null

export function showMainWindow(): void {
  const win = getMainWindow() ?? createMainWindow()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/* ------------------------------------------------------------- bandeja */

function trayIcon(): Electron.NativeImage {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
  const image = nativeImage.createFromPath(iconPath)
  return image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 22, height: 22 })
}

export function createTray(): Tray {
  if (tray) return tray
  tray = new Tray(trayIcon())
  tray.setToolTip('Sossego')
  refreshTrayMenu()
  tray.on('click', () => showMainWindow())
  return tray
}

export function refreshTrayMenu(): void {
  if (!tray) return
  const settings = data().settings
  const canQuit = !settings.appUsageConfig.isNoQuitOption

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir Sossego', click: () => showMainWindow() },
      { type: 'separator' },
      {
        label: canQuit ? 'Sair' : 'Sair (desativado pela proteção)',
        enabled: canQuit,
        click: () => quitApp()
      }
    ])
  )
}

/* ---------------------------------------------------------------- sair */

export function quitApp(force = false): void {
  if (!force && data().settings.appUsageConfig.isNoQuitOption) {
    logger.warn('tentativa de sair bloqueada pela proteção contra desligamento')
    showMainWindow()
    return
  }
  isQuitting = true
  app.quit()
}

export const markQuitting = (): void => {
  isQuitting = true
}

/* ----------------------------------------------- eventos para a janela */

/** Repassa os eventos do motor para o renderer, se a janela existir. */
export function pipeEngineEventsToRenderer(channelMap: Record<string, string>): void {
  for (const [engineEvent, ipcChannel] of Object.entries(channelMap)) {
    engineEvents.on(engineEvent, (payload) => {
      getMainWindow()?.webContents.send(ipcChannel, payload)
    })
  }
}
