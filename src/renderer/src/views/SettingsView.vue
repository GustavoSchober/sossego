<script setup lang="ts">
import { computed, ref } from 'vue'
import { AppBlockAction, LockType, WebsiteBlockAction } from '@shared/enums'
import { BRIDGE_HOST, BRIDGE_PORT } from '@shared/ipc'
import { useAppStore } from '../stores/app'
import SettingRow from '../components/SettingRow.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import ModalDialog from '../components/ModalDialog.vue'

const store = useAppStore()
const settings = computed(() => store.settings)
const message = ref<string | null>(null)
const showEmergencyLock = ref(false)
const emergencyForm = ref({ type: LockType.COOLDOWN as LockType, lockLength: 1440, password: '' })

const settingsLocked = computed(() => !!settings.value?.emergencyLock.isLocked)

function patch(section: 'appUsageConfig' | 'appBehaviorConfig' | 'notifications' | 'preferences', changes: Record<string, unknown>): void {
  if (!settings.value) return
  void store.updateSettings({ [section]: { ...settings.value[section], ...changes } } as never)
}

async function runAndReport(fn: () => Promise<unknown>, successText: string): Promise<void> {
  message.value = null
  try {
    const result = await fn()
    if (result === null) return // o usuário cancelou a caixa de arquivo
    message.value =
      typeof result === 'object' && result !== null && 'message' in result
        ? String((result as { message: string }).message)
        : successText
  } catch (e) {
    message.value = e instanceof Error ? e.message : String(e)
  }
}

const exportData = (): Promise<unknown> => window.sossego.system.exportData()
const importData = (): Promise<unknown> => window.sossego.system.importData()
const importFromDigitalZen = (): Promise<unknown> => window.sossego.system.importFromDigitalZen()

async function applyEmergencyLock(): Promise<void> {
  await window.sossego.locks.set({
    id: 'SETTINGS',
    type: emergencyForm.value.type,
    lockLength: emergencyForm.value.lockLength,
    password: emergencyForm.value.password || undefined
  })
  await store.load()
  showEmergencyLock.value = false
}
</script>

<template>
  <div v-if="!settings" class="empty">Carregando…</div>

  <div v-else class="stack">
    <div v-if="settingsLocked" class="card warn-card">
      <strong>As configurações estão travadas.</strong>
      <p class="faint">Nada aqui pode ser alterado até a trava de emergência cair.</p>
    </div>

    <div class="card" :class="{ disabled: settingsLocked }">
      <h2>Comportamento dos bloqueios</h2>

      <SettingRow title="O que fazer com um aplicativo bloqueado">
        <select
          :value="settings.appBehaviorConfig.appBlockAction"
          style="width: 160px"
          @change="patch('appBehaviorConfig', { appBlockAction: ($event.target as HTMLSelectElement).value })"
        >
          <option :value="AppBlockAction.MINIMIZE">Minimizar</option>
          <option :value="AppBlockAction.CLOSE">Fechar</option>
        </select>
      </SettingRow>

      <SettingRow
        title="Aplicar também ao navegador"
        description="Normalmente a aba é coberta pela extensão; isto fecha ou minimiza o navegador inteiro."
      >
        <ToggleSwitch
          :model-value="settings.appBehaviorConfig.applyBlockActionToBrowser"
          @update:model-value="patch('appBehaviorConfig', { applyBlockActionToBrowser: $event })"
        />
      </SettingRow>

      <SettingRow title="O que fazer com um site bloqueado">
        <select
          :value="settings.appUsageConfig.websiteBlockAction"
          style="width: 160px"
          @change="patch('appUsageConfig', { websiteBlockAction: ($event.target as HTMLSelectElement).value })"
        >
          <option :value="WebsiteBlockAction.COVER">Cobrir a página</option>
          <option :value="WebsiteBlockAction.REDIRECT">Redirecionar</option>
          <option :value="WebsiteBlockAction.BLUR">Desfocar</option>
        </select>
      </SettingRow>
    </div>

    <div class="card" :class="{ disabled: settingsLocked }">
      <h2>Proteção contra você mesmo</h2>
      <p class="faint" style="margin-bottom: 8px">
        Estas opções existem para que desligar o Sossego não seja mais fácil que cumprir o combinado.
      </p>

      <SettingRow title="Abrir junto com o sistema">
        <ToggleSwitch
          :model-value="settings.appUsageConfig.isLaunchOnStartup"
          @update:model-value="patch('appUsageConfig', { isLaunchOnStartup: $event })"
        />
      </SettingRow>

      <SettingRow
        title="Remover a opção de sair"
        description="O item 'Sair' da bandeja fica desativado enquanto houver bloqueio."
      >
        <ToggleSwitch
          :model-value="settings.appUsageConfig.isNoQuitOption"
          @update:model-value="patch('appUsageConfig', { isNoQuitOption: $event })"
        />
      </SettingRow>

      <SettingRow
        title="Bloquear navegadores sem a extensão"
        description="Um navegador sem a extensão é tratado como aplicativo bloqueado."
      >
        <ToggleSwitch
          :model-value="settings.appUsageConfig.isBlockBrowsersWithoutExtension"
          @update:model-value="patch('appUsageConfig', { isBlockBrowsersWithoutExtension: $event })"
        />
      </SettingRow>

      <SettingRow
        title="Detectar relógio adiantado"
        description="Impede burlar o agendamento mudando a hora do sistema."
      >
        <ToggleSwitch
          :model-value="settings.appUsageConfig.isClockTamperProtection"
          @update:model-value="patch('appUsageConfig', { isClockTamperProtection: $event })"
        />
      </SettingRow>

      <SettingRow title="Bloquear arquivos locais (file://)">
        <ToggleSwitch
          :model-value="settings.appUsageConfig.isBlockFileUrls"
          @update:model-value="patch('appUsageConfig', { isBlockFileUrls: $event })"
        />
      </SettingRow>

      <SettingRow
        title="Trava de emergência"
        :description="settingsLocked
          ? 'Ativa — as configurações estão congeladas.'
          : 'Congela todas as configurações de uma vez.'"
      >
        <button class="ghost" :disabled="settingsLocked" @click="showEmergencyLock = true">
          Configurar
        </button>
      </SettingRow>
    </div>

    <div class="card">
      <h2>Avisos</h2>
      <SettingRow title="Avisar antes de um bloqueio começar">
        <div class="row">
          <input
            v-if="settings.notifications.isShowNotificationBeforeBlock"
            type="number" min="1" max="60" style="width: 72px"
            :value="settings.notifications.minutesBeforeBlockToNotify"
            @change="patch('notifications', { minutesBeforeBlockToNotify: Number(($event.target as HTMLInputElement).value) })"
          />
          <ToggleSwitch
            :model-value="settings.notifications.isShowNotificationBeforeBlock"
            @update:model-value="patch('notifications', { isShowNotificationBeforeBlock: $event })"
          />
        </div>
      </SettingRow>
    </div>

    <div class="card">
      <h2>Extensão do navegador</h2>
      <p class="faint" style="margin-bottom: 12px">
        O bloqueio de sites acontece dentro do navegador. O app conversa com a extensão por
        <code class="mono">ws://{{ BRIDGE_HOST }}:{{ BRIDGE_PORT }}</code>, só nesta máquina.
      </p>
      <p class="row" style="gap: 8px">
        <span class="badge" :class="store.extensionConnected ? 'ok' : 'warn'">
          {{ store.extensionConnected ? 'Conectada' : 'Não conectada' }}
        </span>
      </p>
      <ol class="steps faint">
        <li>Abra <code class="mono">chrome://extensions</code> (ou <code class="mono">about:debugging</code> no Firefox).</li>
        <li>Ligue o modo de desenvolvedor.</li>
        <li>Carregue a pasta <code class="mono">extension/</code> deste repositório.</li>
      </ol>
    </div>

    <div class="card">
      <h2>Aparência</h2>
      <SettingRow title="Tema">
        <select
          :value="settings.preferences.theme"
          style="width: 140px"
          @change="patch('preferences', { theme: ($event.target as HTMLSelectElement).value })"
        >
          <option value="system">Do sistema</option>
          <option value="dark">Escuro</option>
          <option value="light">Claro</option>
        </select>
      </SettingRow>

      <SettingRow title="Pontos de foco" description="A cada X minutos focados, ganhe Y pontos.">
        <div class="row">
          <input
            type="number" min="1" style="width: 68px"
            :value="settings.preferences.focusRatio.forEveryFocusMinutes"
            @change="patch('preferences', { focusRatio: { ...settings.preferences.focusRatio, forEveryFocusMinutes: Number(($event.target as HTMLInputElement).value) } })"
          />
          <span class="faint">min →</span>
          <input
            type="number" min="1" style="width: 68px"
            :value="settings.preferences.focusRatio.earnFocusPoint"
            @change="patch('preferences', { focusRatio: { ...settings.preferences.focusRatio, earnFocusPoint: Number(($event.target as HTMLInputElement).value) } })"
          />
          <span class="faint">pts</span>
        </div>
      </SettingRow>
    </div>

    <div class="card">
      <h2>Dados</h2>
      <p class="faint" style="margin-bottom: 12px">
        Tudo fica em <code class="mono">~/.sossego</code>. Nada sai desta máquina.
      </p>
      <div class="row" style="flex-wrap: wrap">
        <button @click="runAndReport(exportData, 'Dados exportados.')">
          Exportar
        </button>
        <button :disabled="settingsLocked" @click="runAndReport(importData, 'Dados importados.')">
          Importar
        </button>
        <button :disabled="settingsLocked" @click="runAndReport(importFromDigitalZen, 'Importação concluída.')">
          Importar do DigitalZen
        </button>
      </div>
      <p v-if="message" class="message">{{ message }}</p>
    </div>

    <div class="card">
      <h2>Sistema</h2>
      <SettingRow title="Estratégia de janelas" :description="store.platform?.capabilities.advice">
        <span class="badge">{{ store.platform?.capabilities.strategy }}</span>
      </SettingRow>
      <SettingRow title="Versão">
        <span class="faint mono">{{ store.appVersion }}</span>
      </SettingRow>
    </div>

    <ModalDialog v-if="showEmergencyLock" title="Trava de emergência" @close="showEmergencyLock = false">
      <p class="muted">
        Enquanto ela estiver ativa, nenhuma configuração pode ser alterada — inclusive esta.
      </p>
      <div class="field">
        <label>Tipo</label>
        <select v-model="emergencyForm.type">
          <option :value="LockType.COOLDOWN">Espera obrigatória</option>
          <option :value="LockType.PASSWORD">Senha</option>
        </select>
      </div>
      <div v-if="emergencyForm.type === LockType.COOLDOWN" class="field">
        <label>Minutos de espera</label>
        <input v-model.number="emergencyForm.lockLength" type="number" min="1" />
      </div>
      <div v-else class="field">
        <label>Senha</label>
        <input v-model="emergencyForm.password" type="password" />
      </div>
      <template #footer>
        <button class="ghost" @click="showEmergencyLock = false">Cancelar</button>
        <button class="primary" @click="applyEmergencyLock">Ativar trava</button>
      </template>
    </ModalDialog>
  </div>
</template>

<style scoped>
.warn-card { border-color: var(--warn); background: rgba(232, 181, 92, 0.07); }
.disabled { opacity: 0.55; pointer-events: none; }
.steps { margin: 10px 0 0; padding-left: 20px; }
.steps li { margin-bottom: 4px; }
.message { margin-top: 12px; font-size: 13px; color: var(--accent); }
code { font-family: var(--mono); font-size: 12px; background: var(--bg-input); padding: 1px 5px; border-radius: 3px; }
</style>
