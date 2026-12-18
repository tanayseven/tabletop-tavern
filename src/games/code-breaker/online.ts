import type { Component } from 'svelte'
import type { NetGame, OnlineModule, OnlineProps } from '../../lib/net/protocol'
import { codeBreaker } from './net'
import Online from './Online.svelte'

/** Loaded on demand by the registry, like the game itself. */
const online: OnlineModule = {
  game: codeBreaker as unknown as NetGame,
  component: Online as unknown as Component<OnlineProps>,
}

export default online
