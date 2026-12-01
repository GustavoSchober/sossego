# Sossego

**Seu tempo de tela, nos seus termos.** Bloqueio de aplicativos e sites,
sessões de foco e atritos deliberados — tudo local, sem conta, sem assinatura,
sem nada saindo da sua máquina.

Réplica funcional do DigitalZen, reconstruída a partir de engenharia reversa do
binário instalado. As notas do levantamento estão em
[`docs/REVERSE-ENGINEERING.md`](docs/REVERSE-ENGINEERING.md).

## O que já funciona

**Bloqueios (frictions)**
- Aplicativos: por lista, por título de janela, por caminho do executável,
  curinga de "todos", e um atalho para jogos da Steam
- Sites: lista, palavras-chave, listas prontas (adulto / apostas / redes),
  canais do YouTube, e exceções que nunca bloqueiam
- Agendamento por dia da semana **e** por faixa de horário (atravessa a meia-noite)
- Cota diária: X minutos liberados, depois bloqueio até o fim do dia ou em ciclos
- Tela de bloqueio com os seus próprios lembretes

**Travas** — para que desligar custe mais caro que cumprir
- Senha, ou texto aleatório para copiar
- Espera obrigatória (o relógio só começa quando você pede)
- Só fora do horário agendado
- Recado do seu eu do passado, compromisso declarado, chave com outra pessoa
- Trava de emergência, que congela todas as configurações

**Foco**
- Modos simples, pomodoro e cronômetro
- Pomodoro com pausas curta/longa, intervalo configurável e bloqueio durante a pausa
- Metas da sessão, pontos de foco, histórico e estatísticas de 14 dias
- Opção "sem botão de parar"

**Proteções no navegador** (via extensão)
- Busca segura, modo restrito do YouTube
- Esconder feed, shorts/reels, recomendados, comentários, chat, barra lateral
- Marcação de conteúdo sensível, bloqueio de subreddits adultos

**Proteção contra você mesmo**
- Abrir junto com o sistema, remover a opção de sair, bloquear navegador sem
  extensão, detectar relógio adiantado

**Importar do DigitalZen** — traz seus bloqueios e configurações do app original.

## Rodando

```bash
npm install
npm run dev          # desenvolvimento, com recarga
npm run build        # compila
npm start            # roda o que foi compilado
npm run dist:linux   # gera o AppImage em release/
```

### A extensão de navegador

O bloqueio de sites acontece dentro do navegador. Sem a extensão, só o
bloqueio de aplicativos funciona.

1. Abra `chrome://extensions` (ou `about:debugging#/runtime/this-firefox`)
2. Ligue o modo de desenvolvedor
3. "Carregar sem compactação" → escolha a pasta `extension/`

A extensão conversa com o app por `ws://127.0.0.1:61627`, só nesta máquina, e
só aceita conexões vindas de origens de extensão. Com o app fechado, ela fica
inerte — nunca decide bloquear por conta própria.

### Bloqueio de aplicativos no Wayland

No GNOME + Wayland não existe forma padronizada de um aplicativo enumerar ou
manipular as janelas dos outros. O caminho (o mesmo do DigitalZen) é a extensão
do GNOME Shell **[Window Calls](https://extensions.gnome.org/extension/4724/window-calls/)**.

O Sossego detecta sozinho o que está disponível, nesta ordem:

| Estratégia | Enumera janelas | Minimiza | Fecha |
|---|---|---|---|
| GNOME Wayland (Window Calls) | sim | sim | sim |
| wlroots (Sway / Hyprland) | sim | sim | sim |
| X11 (`wmctrl` / `xdotool`) | sim | sim | sim |
| `/proc` (sempre disponível) | não | não | sim |

A estratégia em uso aparece em **Ajustes → Sistema**, com o aviso do que você
perde se estiver na última.

## Arquitetura

```
src/
  shared/      modelo de domínio, enums, matching — usado pelos três processos
  main/        processo principal: a única fonte da verdade
    engine/    matcher, agendamento, cota, foco, travas, laço de aplicação
    platform/  adaptadores de SO (Linux: GNOME Wayland, wlroots, X11, /proc)
    bridge/    servidor WebSocket que fala com a extensão
    storage/   banco local (lowdb sobre JSON)
    importers/ importação do DigitalZen
  preload/     a superfície estreita que o renderer enxerga
  renderer/    interface em Vue 3
extension/      extensão MV3 (Chromium e Firefox)
```

Duas regras que governam o resto:

1. **O processo principal decide.** O renderer e a extensão só mostram e
   obedecem. Fechar a janela ou desinstalar a extensão não desliga nada.
2. **Toda mudança de regra termina em `rulesChanged()`**, que limpa o cache do
   matcher e avisa a extensão. É por isso que mudar uma regra vale na hora.

## Dados

Tudo em `~/.sossego`:

```
db.json    bloqueios, configurações, histórico de foco
logs/      log rotativo de 14 dias
```

Exportar e importar estão em **Ajustes → Dados**. Nada é enviado para lugar
nenhum — não há servidor para onde enviar.

## Licença

MIT.
