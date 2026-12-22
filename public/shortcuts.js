(() => {
  const shareURL = new URL('/library', location.origin).href
  const controls = document.createElement('div')
  controls.className = 'shortcuts wrap'
  controls.innerHTML = `
    <button id="shareBooks"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 15V3m-4 4 4-4 4 4M7 10H4v11h16V10h-3"/></svg>Share library</button>
    <button id="saveApp"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M6.5 12h11M12 6.5v11"/></svg>Add to Home Screen</button>
    <span role="status" hidden></span>`
  const modal = document.createElement('dialog')
  modal.id = 'installGuide'
  modal.setAttribute('aria-labelledby','installTitle')
  modal.innerHTML = `
    <img src="/apple-touch-icon.png" alt="" width="62" height="62">
    <h2 id="installTitle">Ex Libris</h2>
    <p>Add a shortcut to open your library with one tap.</p>
    <details id="iosSteps">
      <summary>iPhone and iPad</summary>
      <ol><li>Open the library in <b>Safari</b>.</li><li>Tap <b>Share</b>. If you don’t see it, open the <b>•••</b> menu first.</li><li>Choose <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if available.</li><li>Tap <b>Add</b>.</li></ol>
    </details>
    <details id="androidSteps">
      <summary>Android</summary>
      <ol><li>Open the library in <b>Chrome</b>.</li><li>Tap <b>⋮</b> and select <b>Add to Home Screen</b>.</li><li>Tap <b>Install</b> or <b>Add</b>.</li></ol>
    </details>
    <button type="button" class="primary">Close</button>`
  document.body.append(controls, modal)
  const share = controls.querySelector('#shareBooks')
  const save = controls.querySelector('#saveApp')
  const info = controls.querySelector('span')
  let promptEvent
  const installed = matchMedia('(display-mode: standalone)')
  function updateInstall() {
    save.hidden = installed.matches || navigator.standalone === true
  }
  updateInstall()
  installed.addEventListener?.('change', updateInstall)
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    promptEvent = event
  })
  window.addEventListener('appinstalled', () => {
    promptEvent = undefined
    save.hidden = true
    modal.close()
  })
  save.onclick = async () => {
    if (promptEvent) {
      const offer = promptEvent
      promptEvent = undefined
      try { await offer.prompt(); return } catch {}
    }
    const android = /Android/i.test(navigator.userAgent)
    modal.querySelector('#iosSteps').open = !android
    modal.querySelector('#androidSteps').open = android
    modal.showModal()
  }
  modal.querySelector('button').onclick = () => modal.close()
  share.onclick = async () => {
    info.hidden = true
    if (navigator.share) {
      try { await navigator.share({url:shareURL}); return }
      catch (e) { if (e.name === 'AbortError') return }
    }
    try {
      await navigator.clipboard.writeText(shareURL)
      info.textContent = 'Link copied.'
    } catch {
      info.textContent = shareURL
    }
    info.hidden = false
  }
})()
