/**
 * A finger that pushed or carried something ends with a click on whatever is
 * under it. That click is not meant. `pressed`: the finger is still down.
 */
export function swallowClick(pressed = false): void {
  const off = () => window.removeEventListener('click', swallow, { capture: true })
  const soon = () => setTimeout(off, 50)
  const swallow = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    off()
  }
  window.addEventListener('click', swallow, { capture: true })
  if (!pressed) return void soon()
  const up = () => {
    window.removeEventListener('pointerup', up, { capture: true })
    window.removeEventListener('pointercancel', up, { capture: true })
    soon()
  }
  window.addEventListener('pointerup', up, { capture: true })
  window.addEventListener('pointercancel', up, { capture: true })
}
