/** Mostra se a extensão está falando com o app. É tudo que o popup faz. */
chrome.runtime.sendMessage({ type: 'status' }, (response) => {
  const led = document.getElementById('led')
  const text = document.getElementById('text')
  const hint = document.getElementById('hint')

  if (chrome.runtime.lastError || !response) {
    text.textContent = 'Extensão sem resposta'
    hint.textContent = 'Recarregue a extensão na página de extensões do navegador.'
    return
  }

  if (response.connected) {
    led.classList.add('on')
    text.textContent = 'Conectada ao app'
    const active = response.config && response.config.hasActiveItems
    hint.textContent = active
      ? 'Há bloqueios ativos agora.'
      : 'Nenhum bloqueio ativo no momento.'
  } else {
    text.textContent = 'App não encontrado'
    hint.textContent = 'Abra o aplicativo Sossego nesta máquina. Sem ele, nada é bloqueado.'
  }
})
