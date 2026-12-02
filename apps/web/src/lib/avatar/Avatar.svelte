<script lang="ts">
  import type { Avatar, Emote } from '@hexhold/shared';
  import { avatarSvg } from '@hexhold/shared';

  let { avatar, size = 48, emote = null }: { avatar: Avatar; size?: number; emote?: Emote | null } = $props();
</script>

<!-- The markup is assembled only from fixed shapes chosen by number, so it is safe to insert. -->
<span class={emote ? `motion-${emote.motion}` : ''} style:width="{size}px" style:height="{size}px">
  {@html avatarSvg(avatar, { emote, size })}
</span>

<style>
  span {
    display: inline-block;
    flex: none;
    line-height: 0;
  }
</style>
