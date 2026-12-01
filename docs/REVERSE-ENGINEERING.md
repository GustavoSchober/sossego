# Engenharia reversa do DigitalZen

Notas do levantamento que deu origem ao Sossego. Registra **o que o original
faz e como**, para que decisões de implementação aqui possam ser conferidas
contra a referência em vez de reinventadas.

## Alvo

| | |
|---|---|
| Produto | DigitalZen 1.0.781 — *"Screen Time, On Your Terms"* |
| appId | `com.wazime.digitalzen` |
| Distribuição | AppImage (`~/.local/bin/DigitalZen.AppImage`) |
| Stack | Electron 37.4.0 / Chromium 138, Vue 3 + Ionic 6, Vuex |
| Dados | LevelDB em `~/.DigitalZen/lowdb`, config do Chromium em `~/.config/DigitalZen` |
| Servidor | API própria (`/api/sync`, `/api/me`, …), Stripe/Paddle, telemetria Smartlook |

## Como foi extraído

O AppImage monta em `/tmp/.mount_Digita*`. O código fica em
`resources/app.asar`, cujo formato é trivial: 16 bytes de cabeçalho, um header
JSON com a árvore de arquivos e offsets, e os dados concatenados logo depois.

```python
import json, struct
f = open('resources/app.asar', 'rb')
(_, _, _, header_size) = struct.unpack('<4I', f.read(16))
tree = json.loads(f.read(header_size).rstrip(b'\0'))
# base = 16 + header_size, alinhado em 4 bytes; cada arquivo tem offset e size.
```

**O achado que destravou tudo:** o bundle do processo principal
(`out/main/chunks/electronAppEngine-*.cjs`, 638 KB) **não está minificado** —
nomes de função, nomes de enum e comentários do código original estão
preservados. O renderer está minificado, mas o modelo de domínio inteiro vive
no processo principal, então foi possível ler a lógica em vez de deduzi-la.

## Modelo de domínio

### Item (`FrictionItem`)

A unidade central. Dois tipos, com a **lógica invertida** entre eles:

- `ITEM_TYPE.BLOCKER` — a lista é do que é **proibido**.
- `ITEM_TYPE.FOCUS` — a lista é do que é **permitido**; o casamento é negado.

Essa inversão é literal no original e está reproduzida em
`src/main/engine/matcher.ts`.

```
FrictionItem {
  subject, description, id, itemType, isActive, isActiveLockData,
  virtual, createdAt, updatedAt,
  apps[],              // @deprecated no original: sempre vazio
  appsObj, websitesObj,
  frictionType,        // BLOCK | ALLOWANCE
  allowanceData, schedule, blockScreenData,
  disabledOnClientIds[]  // multi-dispositivo; não replicado (somos locais)
}
```

### `websitesObj`

```
{ isWildcard, LIST, KEYWORDS, WHITELIST, CURATED_LISTS, YOUTUBE_CHANNELS }
```

Ordem de avaliação para um item BLOCKER (de `getFrictionMatchWebsite`):

1. `WHITELIST` casou → **não bloqueia**, encerra.
2. `isWildcard` → bloqueia.
3. `LIST` casou → bloqueia.
4. Alguma `CURATED_LISTS` habilitada contém o domínio → bloqueia.
5. `KEYWORDS` casa na URL **ou** no título → bloqueia.

Para um item FOCUS: bloqueia tudo que **não** casar com `LIST`.

### Enums (valores literais do original)

```
ITEM_TYPE               BLOCKER | FOCUS
FRICTION_ITEM_LOCK_TYPES PASSWORD | COOLDOWN | FRIEND | MONEY | SCHEDULE | ROAST
USAGE_ALLOWANCE_TYPES   BLOCK_AFTER_ALLOWANCE | ROTATE_ALLOWANCE_WITH_BLOCK
DOMAIN_LISTS            ADULT_LIST | GAMBLING_LIST | SOCIAL_MEDIA_LIST
FocusMode               simple | pomodoro | stopwatch
PomodoroPhase           focus | shortBreak | longBreak
BreakBlockingMode       free | blocked
WebsiteBlockAction      COVER | REDIRECT | BLUR
AppBlockAction          MINIMIZE | CLOSE
```

Mantivemos todos idênticos — é o que permite o importador de
`src/main/importers/digitalZen.ts` adotar os itens sem conversão.

## Algoritmos portados literalmente

### `isUrlMatch` / `_prepareRegexLine`

Uma linha da lista vira regex assim:

- `youtube.com` (domínio puro) → `https?://(.*\.)?youtube\.com.*` — pega subdomínios.
- `*reddit*` → `.*reddit.*` (o `*` escapado vira `.*`).
- Várias linhas são unidas com `|` numa regex só.

### `isStringContainKeyword`

Palavra-chave só casa em fronteira, com um conjunto de delimitadores que
inclui `.`, `_` e `-`. É o que evita `news` casar dentro de `renewable`.

### `calcUsage`

- Uso acumula pelo tempo decorrido entre chamadas.
- Zera ao virar o dia (`isToday` do date-fns).
- Intervalo menor que 500 ms é ignorado.
- Intervalo maior que `RESET_USAGE_IF_NOT_CALLED_IN_SEC` é **descartado**, não
  somado — app fechado ou máquina suspensa não contam como uso.

### `computeNextPhase` (pomodoro)

Depois de um bloco de foco, incrementa o contador; se
`pomodoroCount % longBreakInterval === 0`, a pausa é longa. Depois de qualquer
pausa, volta para foco sem mexer no contador.

## Bloqueio de aplicativos no Linux

O original tem módulos separados para X11, GNOME Wayland (via DBus), COSMIC e
wlroots — `blockAppModule-*.cjs`, `WaylandGnomeUtils`, `WaylandCosmicUtils`,
`WaylandWlrootsUtils`, `X11utils`.

**No GNOME Wayland ele depende da extensão de shell
[`window-calls@domandoman.xyz`](https://extensions.gnome.org/extension/4724/window-calls/)**,
que publica em DBus:

```
dest        org.gnome.Shell
path        /org/gnome/Shell/Extensions/Windows
interface   org.gnome.Shell.Extensions.Windows
métodos     List, Details, GetTitle, Minimize, Close, Activate, …
```

`List` devolve JSON com `wm_class`, `wm_class_instance`, `title`, `pid`, `id`,
`focus`. Não existe alternativa: o Wayland não deixa um cliente qualquer
enumerar ou manipular janelas alheias, e `org.gnome.Shell.Eval` está desativado
no GNOME moderno (confirmado nesta máquina: devolve `(false, '')`).

O Sossego usa o mesmo caminho e, quando ele não existe, cai para
enumeração por `/proc` — que ainda encerra o processo, mas não minimiza e não
enxerga título de janela. A degradação é informada na interface.

## Bloqueio de sites

Feito por extensão de navegador, com ponte local em `127.0.0.1:61626`
(o Sossego usa `61627` para poder conviver com o original instalado).

Funcionalidades da extensão, de `EXTENSION_FEATURES_MAP_DEFAULT`:

```
safeSearch, youtubeRestrict (moderate|strict), feedHiding (7 plataformas),
shortsReels (4 plataformas), distractionHiding (5 superfícies),
socialNsfwLabels, redditNsfwSub, channelBlock, imageFilter
```

O `imageFilter` roda **TensorFlow.js no navegador** com modelo embarcado em
`out/renderer/dz-model/` (mobilenet ou ViT-base), com `mode: after|gate`,
`action: blur|replace|remove`, `sensitivity` 0–1 e `failOpen`. As
sensibilidades legadas eram nomeadas: `explicit 0.7, moderate 0.45, strict
0.15, extreme 0.01`.

## O que o Sossego deliberadamente não replica

| Do original | Por quê |
|---|---|
| Conta, login, JWT, `/api/sync` | A réplica é local; não há servidor |
| Assinatura, paywall, Stripe/Paddle | Tudo liberado |
| Telemetria Smartlook, `/api/events/set` | Nada sai da máquina |
| Team focus, roast compartilhado | Dependem de servidor; as variantes locais ficam como extras |
| `disabledOnClientIds` | Só faz sentido com multi-dispositivo |
| Updater automático | Build local |

## Diferenças intencionais

- **Faixas de horário.** O original agenda só por dia da semana. Aqui há
  `timeWindows` (das HH:MM às HH:MM, com suporte a atravessar a meia-noite).
- **Travas não são importadas.** Adotar uma trava sem a senha original
  prenderia o usuário para fora do próprio item.
- **Histórico de foco local** com estatísticas, que no original mora no servidor.
