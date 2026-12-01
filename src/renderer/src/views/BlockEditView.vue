<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { cloneDeep } from 'lodash-es'
import { CuratedList, FrictionType, LockType, UsageAllowanceType } from '@shared/enums'
import type { AppItem, FrictionItem } from '@shared/types'
import { useAppStore } from '../stores/app'
import AppPicker from '../components/AppPicker.vue'
import ScheduleEditor from '../components/ScheduleEditor.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import ModalDialog from '../components/ModalDialog.vue'

/**
 * Edição de um bloqueio.
 *
 * Trabalha sobre uma cópia local e só grava no "Salvar" — assim dá para
 * mexer à vontade sem que cada tecla mude o que está sendo bloqueado agora.
 */

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const draft = ref<FrictionItem | null>(null)
const showAppPicker = ref(false)
const showLockConfig = ref(false)
const saving = ref(false)
const saveError = ref<string | null>(null)

const lockForm = ref({
  type: LockType.PASSWORD as LockType,
  lockLength: 60,
  password: '',
  roastText: ''
})

const CURATED_LABELS: Record<CuratedList, string> = {
  [CuratedList.ADULT_LIST]: 'Conteúdo adulto',
  [CuratedList.GAMBLING_LIST]: 'Apostas e jogos de azar',
  [CuratedList.SOCIAL_MEDIA_LIST]: 'Redes sociais'
}

const LOCK_LABELS: Record<LockType, string> = {
  [LockType.PASSWORD]: 'Senha ou texto para copiar',
  [LockType.COOLDOWN]: 'Espera obrigatória',
  [LockType.SCHEDULE]: 'Só fora do horário agendado',
  [LockType.ROAST]: 'Recado do seu eu do passado',
  [LockType.MONEY]: 'Compromisso declarado',
  [LockType.FRIEND]: 'Chave com outra pessoa'
}

function load(): void {
  const item = store.frictions.find((f) => f.id === route.params.id)
  draft.value = item ? cloneDeep(item) : null
}

onMounted(load)
watch(() => route.params.id, load)
watch(() => store.frictions, () => { if (!draft.value) load() })

const isAllowance = computed({
  get: () => draft.value?.frictionType === FrictionType.ALLOWANCE,
  set: (value: boolean) => {
    if (draft.value) draft.value.frictionType = value ? FrictionType.ALLOWANCE : FrictionType.BLOCK
  }
})

const remindersText = computed({
  get: () => draft.value?.blockScreenData.reminders.join('\n') ?? '',
  set: (value: string) => {
    if (draft.value) {
      draft.value.blockScreenData.reminders = value.split('\n').map((l) => l.trim()).filter(Boolean)
    }
  }
})

function applyApps(apps: AppItem[]): void {
  if (draft.value) draft.value.appsObj.appsList = apps
  showAppPicker.value = false
}

async function save(): Promise<void> {
  if (!draft.value) return
  saving.value = true
  saveError.value = null
  try {
    await store.saveFriction(draft.value)
    void router.push('/blocks')
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : String(e)
  } finally {
    saving.value = false
  }
}

async function remove(): Promise<void> {
  if (!draft.value) return
  if (!window.confirm('Apagar este bloqueio? Isso não tem volta.')) return
  try {
    await store.deleteFriction(draft.value.id)
    void router.push('/blocks')
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : String(e)
  }
}

async function applyLock(): Promise<void> {
  if (!draft.value) return
  await window.sossego.locks.set({
    id: draft.value.id,
    type: lockForm.value.type,
    lockLength: lockForm.value.lockLength,
    password: lockForm.value.password || undefined,
    roastText: lockForm.value.roastText || undefined
  })
  await store.load()
  load()
  showLockConfig.value = false
}
</script>

<template>
  <div v-if="!draft" class="empty">Bloqueio não encontrado.</div>

  <div v-else class="stack">
    <div class="card">
      <div class="field">
        <label>Nome</label>
        <input v-model="draft.subject" type="text" placeholder="Ex.: Redes sociais no horário de trabalho" />
      </div>
      <div class="field">
        <label>Descrição (opcional)</label>
        <input v-model="draft.description" type="text" placeholder="Por que você criou este bloqueio?" />
      </div>
    </div>

    <!-- aplicativos -->
    <div class="card">
      <h2>Aplicativos</h2>
      <p class="faint" style="margin-bottom: 14px">
        {{ store.platform?.capabilities.windowEnumeration
          ? 'Janelas destes aplicativos serão minimizadas ou fechadas.'
          : 'Sem acesso às janelas, estes aplicativos serão encerrados.' }}
      </p>

      <div class="field">
        <ToggleSwitch v-model="draft.appsObj.isWildcard" label="Bloquear todos os aplicativos" />
      </div>

      <template v-if="!draft.appsObj.isWildcard">
        <div class="field">
          <div class="row between">
            <label style="margin: 0">
              {{ draft.appsObj.appsList.length }} aplicativo(s) selecionado(s)
            </label>
            <button class="ghost" @click="showAppPicker = true">Escolher…</button>
          </div>
          <div v-if="draft.appsObj.appsList.length > 0" class="chips">
            <span v-for="app in draft.appsObj.appsList" :key="app.applicationUniqId" class="badge">
              {{ app.name }}
            </span>
          </div>
        </div>

        <details class="advanced">
          <summary>Regras avançadas</summary>
          <div class="field">
            <label>Por título da janela (um padrão por linha, <code>*</code> curinga)</label>
            <textarea v-model="draft.appsObj.advanced.byTitle" placeholder="*YouTube*&#10;*Steam*" />
          </div>
          <div class="field">
            <label>Por caminho do executável</label>
            <textarea v-model="draft.appsObj.advanced.byPath" placeholder="/usr/bin/*&#10;*/steamapps/*" />
          </div>
          <div class="field">
            <ToggleSwitch
              v-model="draft.appsObj.advanced.isBlockAllSteamGames"
              label="Bloquear qualquer jogo rodando pela Steam"
            />
          </div>
        </details>
      </template>
    </div>

    <!-- sites -->
    <div class="card">
      <h2>Sites</h2>
      <p class="faint" style="margin-bottom: 14px">
        Precisa da extensão de navegador instalada.
        <span v-if="!store.extensionConnected" class="badge warn">não conectada</span>
      </p>

      <div class="field">
        <ToggleSwitch v-model="draft.websitesObj.isWildcard" label="Bloquear toda a internet" />
      </div>

      <template v-if="!draft.websitesObj.isWildcard">
        <div class="field">
          <label>Sites bloqueados (um por linha)</label>
          <textarea
            v-model="draft.websitesObj.LIST.urlRegexPattern"
            placeholder="youtube.com&#10;reddit.com&#10;*.twitch.tv"
          />
          <p class="faint">Um domínio sozinho pega também os subdomínios.</p>
        </div>

        <div class="field">
          <label>Listas prontas</label>
          <div class="col" style="gap: 8px">
            <ToggleSwitch
              v-for="(label, key) in CURATED_LABELS"
              :key="key"
              v-model="draft.websitesObj.CURATED_LISTS[key as CuratedList].enabled"
              :label="label"
            />
          </div>
        </div>

        <div class="field">
          <label>Palavras-chave (uma por linha)</label>
          <textarea
            v-model="draft.websitesObj.KEYWORDS.urlRegexPattern"
            placeholder="fofoca&#10;promoção"
          />
          <p class="faint">Bloqueia qualquer página cuja URL ou título contenha a palavra.</p>
        </div>

        <div class="field">
          <label>Canais do YouTube (um @handle por linha)</label>
          <textarea v-model="draft.websitesObj.YOUTUBE_CHANNELS.urlRegexPattern" placeholder="@canal" />
        </div>
      </template>

      <div class="field">
        <label>Exceções — nunca bloquear (um por linha)</label>
        <textarea
          v-model="draft.websitesObj.WHITELIST.urlRegexPattern"
          placeholder="docs.google.com&#10;github.com"
        />
      </div>
    </div>

    <!-- quando -->
    <div class="card">
      <h2>Quando vale</h2>
      <div style="margin-top: 14px">
        <ScheduleEditor
          v-model:schedule="draft.schedule"
          v-model:time-windows="draft.timeWindows"
        />
      </div>
    </div>

    <!-- cota -->
    <div class="card">
      <h2>Cota diária</h2>
      <p class="faint" style="margin-bottom: 14px">
        Em vez de bloquear direto, liberar um tempo por dia e bloquear depois.
      </p>
      <ToggleSwitch v-model="isAllowance" label="Usar cota em vez de bloqueio direto" />

      <template v-if="isAllowance">
        <div class="field">
          <label>Minutos liberados por dia</label>
          <input v-model.number="draft.allowanceData.allowanceInMin" type="number" min="0" max="1440" />
        </div>
        <div class="field">
          <label>Quando a cota acabar</label>
          <select v-model="draft.allowanceData.allowanceBlockType">
            <option :value="UsageAllowanceType.BLOCK_AFTER_ALLOWANCE">Bloquear até o fim do dia</option>
            <option :value="UsageAllowanceType.ROTATE_ALLOWANCE_WITH_BLOCK">
              Bloquear por um tempo e liberar de novo
            </option>
          </select>
        </div>
        <div v-if="draft.allowanceData.allowanceBlockType === UsageAllowanceType.ROTATE_ALLOWANCE_WITH_BLOCK" class="field">
          <label>Minutos de bloqueio antes de liberar de novo</label>
          <input v-model.number="draft.allowanceData.allowanceBlockInMin" type="number" min="1" max="1440" />
        </div>
      </template>
    </div>

    <!-- tela de bloqueio -->
    <div class="card">
      <h2>Tela de bloqueio</h2>
      <div class="field">
        <label>Lembretes (um por linha)</label>
        <textarea v-model="remindersText" placeholder="Você disse que queria terminar aquele capítulo." />
      </div>
      <ToggleSwitch
        v-model="draft.blockScreenData.isShowFunnySuggestion"
        label="Sugerir algo melhor para fazer"
      />
    </div>

    <!-- trava -->
    <div class="card">
      <div class="row between">
        <div>
          <h2>Trava</h2>
          <p class="faint">
            {{ draft.isActiveLockData.isLocked
              ? `Travado com: ${LOCK_LABELS[draft.isActiveLockData.type]}`
              : 'Sem trava — dá para desligar a qualquer momento.' }}
          </p>
        </div>
        <button class="ghost" @click="showLockConfig = true">
          {{ draft.isActiveLockData.isLocked ? 'Trocar trava' : 'Adicionar trava' }}
        </button>
      </div>
    </div>

    <p v-if="saveError" class="error">{{ saveError }}</p>

    <div class="row between actions">
      <button class="danger" @click="remove">Apagar bloqueio</button>
      <div class="row">
        <button class="ghost" @click="router.push('/blocks')">Cancelar</button>
        <button class="primary" :disabled="saving" @click="save">
          {{ saving ? 'Salvando…' : 'Salvar' }}
        </button>
      </div>
    </div>

    <AppPicker
      v-if="showAppPicker"
      :selected="draft.appsObj.appsList"
      @save="applyApps"
      @close="showAppPicker = false"
    />

    <ModalDialog v-if="showLockConfig" title="Configurar trava" @close="showLockConfig = false">
      <div class="field">
        <label>Tipo</label>
        <select v-model="lockForm.type">
          <option v-for="(label, value) in LOCK_LABELS" :key="value" :value="value">{{ label }}</option>
        </select>
      </div>

      <div v-if="lockForm.type === LockType.PASSWORD" class="field">
        <label>Senha (deixe vazio para usar texto aleatório para copiar)</label>
        <input v-model="lockForm.password" type="password" />
      </div>

      <div v-if="lockForm.type === LockType.COOLDOWN" class="field">
        <label>Minutos de espera</label>
        <input v-model.number="lockForm.lockLength" type="number" min="1" />
      </div>

      <div v-if="lockForm.type === LockType.ROAST" class="field">
        <label>O que você quer ler quando tentar desligar isto</label>
        <textarea v-model="lockForm.roastText" placeholder="Você vai se arrepender em dez minutos." />
      </div>

      <div v-if="lockForm.type === LockType.FRIEND" class="field">
        <label>Código que a outra pessoa vai guardar</label>
        <input v-model="lockForm.password" type="text" />
        <p class="faint">Peça para ela definir, e não olhe.</p>
      </div>

      <template #footer>
        <button class="ghost" @click="showLockConfig = false">Cancelar</button>
        <button class="primary" @click="applyLock">Travar</button>
      </template>
    </ModalDialog>
  </div>
</template>

<style scoped>
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }

.advanced { margin-top: 14px; border-top: 1px solid var(--border); padding-top: 12px; }
.advanced summary { cursor: pointer; color: var(--text-muted); font-size: 13px; }
.advanced[open] summary { margin-bottom: 12px; }

.actions { padding-bottom: 20px; }
.error { color: var(--danger); font-size: 13px; }
code { font-family: var(--mono); font-size: 12px; background: var(--bg-input); padding: 1px 4px; border-radius: 3px; }
</style>
