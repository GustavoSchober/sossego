/** Página de destino quando a ação configurada é redirecionar. */
const params = new URLSearchParams(location.search)
const subject = params.get('subject')
const reason = params.get('reason')

if (subject) document.getElementById('subject').textContent = subject

const REASON_TEXT = {
  FOCUS: 'Você está em uma sessão de foco.',
  ALLOWANCE_OVER: 'Sua cota de hoje para isto acabou.',
  FRICTION: 'Você pediu para bloquear isto.'
}
document.getElementById('reason').textContent = REASON_TEXT[reason] || 'Você pediu para bloquear isto.'
