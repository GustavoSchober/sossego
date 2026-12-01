<script setup lang="ts">
import { computed } from 'vue'
import { ImageFilterAction, ImageFilterMode, YoutubeRestrictLevel } from '@shared/enums'
import { useAppStore } from '../stores/app'
import SettingRow from '../components/SettingRow.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'

/**
 * Proteções que rodam dentro do navegador, via extensão.
 * Diferente dos bloqueios, aqui não se bloqueia a página — se poda o que ela
 * mostra: feed, shorts, recomendados, imagens pesadas.
 */

const store = useAppStore()
const features = computed(() => store.settings?.extensionsFeaturesConf)

async function update(patch: Record<string, unknown>): Promise<void> {
  if (!store.settings) return
  await store.updateSettings({
    extensionsFeaturesConf: { ...store.settings.extensionsFeaturesConf, ...patch } as never
  })
}

function patchFeature<K extends string>(key: K, changes: Record<string, unknown>): void {
  const current = (features.value as unknown as Record<string, Record<string, unknown>>)[key]
  void update({ [key]: { ...current, ...changes } })
}
</script>

<template>
  <div v-if="!features" class="empty">Carregando…</div>

  <div v-else class="stack">
    <div v-if="!store.extensionConnected" class="card warn-card">
      <strong>A extensão não está conectada.</strong>
      <p class="faint">
        Estas proteções só funcionam com a extensão instalada no navegador.
        As instruções estão em Ajustes → Extensão.
      </p>
    </div>

    <div class="card">
      <h2>Busca e vídeo</h2>
      <SettingRow title="Busca segura" description="Força o filtro de conteúdo adulto no Google, Bing e DuckDuckGo.">
        <ToggleSwitch
          :model-value="features.safeSearch.enabled"
          @update:model-value="patchFeature('safeSearch', { enabled: $event })"
        />
      </SettingRow>

      <SettingRow title="Modo restrito do YouTube" description="Aplica o filtro de conteúdo do próprio YouTube.">
        <div class="row">
          <select
            v-if="features.youtubeRestrict.enabled"
            :value="features.youtubeRestrict.level"
            style="width: 130px"
            @change="patchFeature('youtubeRestrict', { level: ($event.target as HTMLSelectElement).value })"
          >
            <option :value="YoutubeRestrictLevel.MODERATE">Moderado</option>
            <option :value="YoutubeRestrictLevel.STRICT">Estrito</option>
          </select>
          <ToggleSwitch
            :model-value="features.youtubeRestrict.enabled"
            @update:model-value="patchFeature('youtubeRestrict', { enabled: $event })"
          />
        </div>
      </SettingRow>
    </div>

    <div class="card">
      <h2>Esconder distrações</h2>

      <SettingRow title="Esconder o feed" description="A página inicial fica vazia; a busca continua funcionando.">
        <ToggleSwitch
          :model-value="features.feedHiding.enabled"
          @update:model-value="patchFeature('feedHiding', { enabled: $event })"
        />
      </SettingRow>

      <div v-if="features.feedHiding.enabled" class="sub">
        <ToggleSwitch
          v-for="(on, platform) in features.feedHiding.platforms"
          :key="platform"
          :model-value="on"
          :label="platform"
          @update:model-value="patchFeature('feedHiding', { platforms: { ...features.feedHiding.platforms, [platform]: $event } })"
        />
      </div>

      <SettingRow title="Esconder shorts e reels" description="Remove o vídeo vertical em loop das plataformas.">
        <ToggleSwitch
          :model-value="features.shortsReels.enabled"
          @update:model-value="patchFeature('shortsReels', { enabled: $event })"
        />
      </SettingRow>

      <div v-if="features.shortsReels.enabled" class="sub">
        <ToggleSwitch
          v-for="(on, platform) in features.shortsReels.platforms"
          :key="platform"
          :model-value="on"
          :label="platform"
          @update:model-value="patchFeature('shortsReels', { platforms: { ...features.shortsReels.platforms, [platform]: $event } })"
        />
      </div>

      <SettingRow title="Esconder recomendados e comentários" description="Deixa o vídeo que você escolheu, e só ele.">
        <ToggleSwitch
          :model-value="features.distractionHiding.enabled"
          @update:model-value="patchFeature('distractionHiding', { enabled: $event })"
        />
      </SettingRow>

      <div v-if="features.distractionHiding.enabled" class="sub">
        <ToggleSwitch
          v-for="(on, surface) in features.distractionHiding.surfaces"
          :key="surface"
          :model-value="on"
          :label="({ recommended: 'Recomendados', comments: 'Comentários', endScreen: 'Tela final', liveChat: 'Chat ao vivo', sidebar: 'Barra lateral' } as Record<string, string>)[surface] ?? surface"
          @update:model-value="patchFeature('distractionHiding', { surfaces: { ...features.distractionHiding.surfaces, [surface]: $event } })"
        />
      </div>
    </div>

    <div class="card">
      <h2>Conteúdo sensível</h2>

      <SettingRow title="Marcar conteúdo adulto nas redes" description="Sinaliza posts marcados como sensíveis.">
        <ToggleSwitch
          :model-value="features.socialNsfwLabels.enabled"
          @update:model-value="patchFeature('socialNsfwLabels', { enabled: $event })"
        />
      </SettingRow>

      <SettingRow title="Bloquear subreddits adultos" description="Impede o acesso a comunidades marcadas como NSFW.">
        <ToggleSwitch
          :model-value="features.redditNsfwSub.enabled"
          @update:model-value="patchFeature('redditNsfwSub', { enabled: $event })"
        />
      </SettingRow>

      <SettingRow
        title="Filtrar imagens na própria página"
        description="Analisa as imagens no navegador, sem enviar nada para fora."
      >
        <ToggleSwitch
          :model-value="features.imageFilter.enabled"
          @update:model-value="patchFeature('imageFilter', { enabled: $event })"
        />
      </SettingRow>

      <div v-if="features.imageFilter.enabled" class="sub col">
        <div class="field">
          <label>Quando analisar</label>
          <select
            :value="features.imageFilter.mode"
            @change="patchFeature('imageFilter', { mode: ($event.target as HTMLSelectElement).value })"
          >
            <option :value="ImageFilterMode.AFTER">Depois que a imagem carrega (mais rápido)</option>
            <option :value="ImageFilterMode.GATE">Segurar até analisar (mais seguro)</option>
          </select>
        </div>
        <div class="field">
          <label>O que fazer</label>
          <select
            :value="features.imageFilter.action"
            @change="patchFeature('imageFilter', { action: ($event.target as HTMLSelectElement).value })"
          >
            <option :value="ImageFilterAction.BLUR">Desfocar</option>
            <option :value="ImageFilterAction.REPLACE">Substituir</option>
            <option :value="ImageFilterAction.REMOVE">Remover</option>
          </select>
        </div>
        <div class="field">
          <label>Sensibilidade: {{ features.imageFilter.sensitivity.toFixed(2) }}</label>
          <input
            type="range" min="0.01" max="1" step="0.01"
            :value="features.imageFilter.sensitivity"
            @change="patchFeature('imageFilter', { sensitivity: Number(($event.target as HTMLInputElement).value) })"
          />
          <p class="faint">Quanto menor, mais rigoroso — e mais falso positivo.</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.warn-card { border-color: var(--warn); background: rgba(232, 181, 92, 0.07); }
.sub {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 20px;
  padding: 4px 0 14px 14px;
  border-left: 2px solid var(--border);
  margin-left: 2px;
}
.sub.col { flex-direction: column; }
.sub .field { width: 100%; max-width: 380px; }
</style>
