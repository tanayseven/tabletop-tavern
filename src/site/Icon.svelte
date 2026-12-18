<!-- One of the downloads' icons, in the colour of the text around it. Always
     decorative: the text beside it already names the platform or file, so it
     stays out of the accessibility tree and the focus order. Sources and
     licences are with the path data in icons.ts. -->
<script lang="ts">
  import { ICONS, type IconName } from './icons'

  let { name, size = '1em' }: { name: IconName; size?: string } = $props()
  const icon = $derived(ICONS[name])
</script>

<svg
  class="icon"
  style:width={size}
  style:height={size}
  viewBox={icon.viewBox}
  aria-hidden="true"
  focusable="false"
  fill={icon.stroked ? 'none' : 'currentColor'}
  stroke={icon.stroked ? 'currentColor' : undefined}
  stroke-width={icon.stroked ? 1.75 : undefined}
  stroke-linecap={icon.stroked ? 'round' : undefined}
  fill-rule={icon.fillRule}
>
  {#each icon.paths as d, i (i)}
    <path {d} />
  {/each}
</svg>

<style>
  .icon {
    flex: none;
  }
</style>
