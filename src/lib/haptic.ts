/**
 * A small tick under the finger. Android phones have a call for it. iPhones
 * have none, but their own switches tick when they are flipped, and until
 * iOS 26.4 also when a page flips one that nobody sees. Later ones stay quiet.
 */
let flip: HTMLLabelElement | null = null

export function tick(ms = 10): void {
  if (typeof navigator.vibrate === 'function') return void navigator.vibrate(ms)
  if (!/iPhone/.test(navigator.userAgent)) return
  if (!flip) {
    flip = document.createElement('label')
    flip.setAttribute('aria-hidden', 'true')
    flip.style.cssText = 'position:fixed;left:-100px;top:0;opacity:0;pointer-events:none'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.tabIndex = -1
    input.setAttribute('switch', '')
    flip.append(input)
    document.body.append(flip)
  }
  flip.click()
}
