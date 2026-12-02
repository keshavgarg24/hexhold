<script lang="ts">
  // Cloudflare Turnstile, shown only when the server is set up for it. Its script is loaded from
  // Cloudflare, as the service requires.
  interface TurnstileApi {
    render(element: HTMLElement, options: Record<string, unknown>): string;
    reset(id: string): void;
    remove(id: string): void;
  }
  const SOURCE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

  let {
    sitekey,
    action,
    token = $bindable(''),
  }: { sitekey: string; action: 'register' | 'signin' | 'support'; token?: string } = $props();

  let box = $state<HTMLElement>();
  let failed = $state(false);
  let widget: string | null = null;

  const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

  function load(): Promise<TurnstileApi> {
    const ready = api();
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SOURCE}"]`);
      if (!script) {
        script = Object.assign(document.createElement('script'), { src: SOURCE, async: true });
        document.head.append(script);
      }
      script.addEventListener('load', () => (api() ? resolve(api()!) : reject(new Error('missing'))));
      script.addEventListener('error', () => reject(new Error('blocked')));
    });
  }

  /** A token works once, so the widget is reset after each attempt. */
  export function reset() {
    token = '';
    if (widget) api()?.reset(widget);
  }

  $effect(() => {
    const element = box;
    const kind = action;
    if (!element) return;
    let gone = false;
    load()
      .then((turnstile) => {
        if (gone) return;
        widget = turnstile.render(element, {
          sitekey,
          action: kind,
          theme: 'dark',
          size: 'flexible',
          callback: (value: string) => (token = value),
          'expired-callback': () => (token = ''),
          'error-callback': () => (token = ''),
        });
      })
      .catch(() => (failed = true));
    return () => {
      gone = true;
      if (widget) api()?.remove(widget);
      widget = null;
      token = '';
    };
  });
</script>

<div bind:this={box}></div>
{#if failed}<p class="problem" role="alert">The bot check could not load. Allow challenges.cloudflare.com, then reload.</p>{/if}
