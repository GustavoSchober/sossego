import type { SossegoApi } from './index'

declare global {
  interface Window {
    sossego: SossegoApi
  }
}

export {}
