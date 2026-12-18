import type { Component } from 'svelte'
import type { NetGame, OnlineModule, OnlineProps } from '../../lib/net/protocol'
import { killerSudoku } from './net'
import Online from './Online.svelte'

/** Loaded on demand by the registry, like the game itself. */
const online: OnlineModule = {
  game: killerSudoku as NetGame,
  component: Online as unknown as Component<OnlineProps>,
}

export default online
