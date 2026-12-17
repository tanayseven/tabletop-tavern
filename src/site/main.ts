import { mount } from 'svelte'
import '../app.css'
import { initTheme } from '../lib/theme.svelte'
import { legacyRedirect } from './content'
import Home from './Home.svelte'

// Before anything renders: a link from when the game was served at `/` should
// open the game, not flash the landing page first.
const redirect = legacyRedirect(location.hash)

if (redirect) {
  location.replace(redirect)
} else {
  // Shares the game's stored choice, so a theme picked here carries into it.
  initTheme()
  mount(Home, { target: document.getElementById('app')! })
}
