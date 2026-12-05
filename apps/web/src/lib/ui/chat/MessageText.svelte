<script lang="ts">
  let { text, me = '' }: { text: string; me?: string } = $props();

  type Part = { kind: 'text' | 'link' | 'mention' | 'me' | 'bold' | 'italic' | 'code' | 'spoiler'; value: string };

  const TOKEN = /(https:\/\/[^\s<>"']+|(?<=^|\s)@[\p{L}\p{N}_]{3,24}|\*\*[^*\n]+\*\*|(?<![\w*])\*[^*\s][^*\n]*\*(?![\w*])|`[^`\n]+`|\|\|[^|\n]+\|\|)/u;

  // The message is split into pieces and each is shown as text; it is never treated as markup.
  const parts = $derived.by((): Part[] =>
    text.split(TOKEN).flatMap((value): Part[] => {
      if (!value) return [];
      if (value.startsWith('https://')) return [{ kind: 'link', value }];
      if (value.startsWith('@') && value.length > 3) {
        return [{ kind: value.slice(1).toLowerCase() === me.toLowerCase() ? 'me' : 'mention', value }];
      }
      if (/^\*\*[^*]+\*\*$/.test(value)) return [{ kind: 'bold', value: value.slice(2, -2) }];
      if (/^\*[^*]+\*$/.test(value)) return [{ kind: 'italic', value: value.slice(1, -1) }];
      if (/^`[^`]+`$/.test(value)) return [{ kind: 'code', value: value.slice(1, -1) }];
      if (/^\|\|[^|]+\|\|$/.test(value)) return [{ kind: 'spoiler', value: value.slice(2, -2) }];
      return [{ kind: 'text', value }];
    }),
  );
  let shown = $state<number[]>([]);
</script>

<p>
  {#each parts as part, i (i)}
    {#if part.kind === 'link'}<a href={part.value} target="_blank" rel="noopener noreferrer nofollow ugc">{part.value}</a>
    {:else if part.kind === 'text'}{part.value}
    {:else if part.kind === 'bold'}<strong>{part.value}</strong>
    {:else if part.kind === 'italic'}<em>{part.value}</em>
    {:else if part.kind === 'code'}<code>{part.value}</code>
    {:else if part.kind === 'spoiler'}<button class="spoiler" class:shown={shown.includes(i)} onclick={() => shown.push(i)} aria-label={shown.includes(i) ? part.value : 'Show spoiler'}>{part.value}</button>
    {:else}<b class:me={part.kind === 'me'}>{part.value}</b>{/if}
  {/each}
</p>

<style>
  p { white-space: pre-wrap; overflow-wrap: anywhere; }
  a { color: var(--gold); }
  b { color: var(--gold); }
  b.me { background: var(--gold); color: var(--deep); border-radius: 4px; padding: 0 3px; }
  code { background: var(--field); border-radius: 5px; padding: 0 5px; font-size: 0.82rem; }
  .spoiler { border: 0; padding: 0 4px; border-radius: 4px; background: #06182a; color: transparent; cursor: pointer; user-select: none; }
  .spoiler.shown { color: inherit; background: var(--field); cursor: text; user-select: text; }
</style>
