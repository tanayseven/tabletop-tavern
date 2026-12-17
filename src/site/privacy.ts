import { mount } from 'svelte'
import '../app.css'
import { initTheme } from '../lib/theme.svelte'
import PrivacyPage from './PrivacyPage.svelte'

initTheme()
mount(PrivacyPage, { target: document.getElementById('app')! })
