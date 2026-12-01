import { app, BrowserWindow, Notification } from 'electron'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { IPC } from '@shared/ipc'
import { logger, setLogLevel } from './logger'
import { syncAutostart } from './autostart'
import { ensureDirs } from './paths'
import { initDb, data, write } from './storage/db'
import { initPlatform } from './platform'
import { startEngine, stopEngine, engineEvents } from './engine/engine'
import { startBridge, stopBridge } from './bridge/server'
import { registerIpcHandlers } from './ipc/handlers'
import {
  createMainWindow, createTray, markQuitting, pipeEngineEventsToRenderer, refreshTrayMenu, showMainWindow
} from './windows/windowManager'

/**
 * Ponto de entrada.
 *
 * A ordem importa: banco → plataforma → IPC → janela → motor → ponte.
 * O motor só pode começar depois que a plataforma souber enumerar janelas, e a
 * ponte só depois do motor, porque a extensão pode perguntar na primeira troca.
 */

// Uma instância só: duas brigariam pelo banco e pela porta da ponte.
if (!app.requestSingleInstanceLock()) {
  logger.warn('outra instância já está rodando; encerrando esta')
  app.quit()
} else {
  app.on('second-instance', () => showMainWindow())
  void bootstrap()
}

async function bootstrap(): Promise<void> {
  try {
    ensureDirs()
    await app.whenReady()
    electronApp.setAppUserModelId('com.gustavoschober.sossego')

    app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

    await initDb()
    setLogLevel(data().settings.logLevel)

    await initPlatform()
    registerIpcHandlers()

    createMainWindow()
    createTray()
    refreshTrayMenu()

    wireNotifications()
    pipeEngineEventsToRenderer({
      snapshot: IPC.ENGINE_SNAPSHOT,
      extension: IPC.EXT_STATUS_CHANGED,
      rulesChanged: IPC.STATE_CHANGED
    })

    startEngine()
    startBridge()
    await syncAutostart(data().settings.appUsageConfig.isLaunchOnStartup)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })

    logger.info(`Sossego ${app.getVersion()} pronto`)
  } catch (e) {
    logger.error(`falha na inicialização: ${e instanceof Error ? e.stack : e}`)
    app.quit()
  }
}

/** Avisos antes do bloqueio e mudança de fase do pomodoro. */
function wireNotifications(): void {
  if (!Notification.isSupported()) return

  engineEvents.on('pomodoroPhase', (phase: string) => {
    const titles: Record<string, string> = {
      focus: 'Hora de focar',
      shortBreak: 'Pausa curta',
      longBreak: 'Pausa longa'
    }
    new Notification({ title: titles[phase] ?? 'Pomodoro', body: 'Sossego' }).show()
  })

  engineEvents.on('focusCompleted', () => {
    new Notification({ title: 'Sessão de foco concluída', body: 'Bom trabalho.' }).show()
  })
}

app.on('window-all-closed', () => {
  // Nada a fazer: o app vive na bandeja para manter os bloqueios de pé.
})

app.on('before-quit', async () => {
  markQuitting()
  stopEngine()
  stopBridge()
  await write().catch(() => undefined)
  logger.info('Sossego encerrado')
})
