import type { AppItem, WindowObj } from '@shared/types'

/** O que o engine precisa saber do sistema operacional. */
export interface PlatformAdapter {
  readonly name: string
  /** Como as janelas estão sendo enumeradas agora (muda o que dá para bloquear). */
  readonly capabilities: PlatformCapabilities
  listInstalledApps(): Promise<AppItem[]>
  listOpenWindows(): Promise<WindowObj[]>
  minimizeWindow(win: WindowObj): Promise<boolean>
  closeWindow(win: WindowObj): Promise<boolean>
  focusWindow?(win: WindowObj): Promise<boolean>
  getIconDataUrl?(app: AppItem): Promise<string | undefined>
}

export interface PlatformCapabilities {
  /** Consegue ver janelas individuais (id, título, foco). */
  windowEnumeration: boolean
  /** Consegue ver o título das janelas (necessário para regras "por título"). */
  windowTitles: boolean
  /** Consegue minimizar. Sem isso, só resta fechar. */
  canMinimize: boolean
  canClose: boolean
  /** Como está conseguindo isso — mostrado na UI de diagnóstico. */
  strategy: string
  /** O que o usuário precisa fazer para melhorar a situação, se for o caso. */
  advice?: string
}
