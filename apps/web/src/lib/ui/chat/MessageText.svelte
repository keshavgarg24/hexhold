<script lang="ts">
  let { text, me = '' }: { text: string; me?: string } = $props();

  type Part = { kind: 'text' | 'link' | 'mention' | 'me'; value: string };

  // The message is split into pieces and each is shown as text; it is never treated as markup.
  const parts = $derived.by((): Part[] =>
    text.split(/(https:\/\/[^\s<>"']+|(?<=^|\s)@[\p{L}\p{N}_]{3,24})/u).flatMap((value): Part[] => {
      if (!value) return [];
      if (value.startsWith('https://')) return [{ kind: 'link', value }];
      if (value.startsWith('@') && value.length > 3) {
        return [{ kind: value.slice(1).toLowerCase() === me.toLowerCase() ? 'me' : 'mention', value }];
      }
      return [{ kind: 'text', value }];
    }),
  );
</script>

<p>
  {#each parts as part, i (i)}
    {#if part.kind === 'link'}<a href={part.value} target="_blank" rel="noopener noreferrer nofollow ugc">{part.value}</a>
    {:else if part.kind === 'text'}{part.value}
    {:else}<b class:me={part.kind === 'me'}>{part.value}</b>{/if}
  {/each}
</p>

<style>
  p { white-space: pre-wrap; overflow-wrap: anywhere; }
  a { color: var(--gold); }
  b { color: var(--gold); }
  b.me { background: var(--gold); color: var(--deep); border-radius: 4px; padding: 0 3px; }
</style>
