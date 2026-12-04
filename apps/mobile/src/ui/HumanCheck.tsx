import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { WebView } from 'react-native-webview';
import { api } from '../api/client';
import { API_URL } from '../config';
import { Notice } from './base';

type Action = 'register' | 'signin' | 'support';

/** Cloudflare's widget on a page of its own, which reports the token it is given back to the app. */
const page = (sitekey: string, action: Action) => `<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<body style="margin:0;background:transparent">
<div id="box"></div>
<script>
  const tell = (token) => window.ReactNativeWebView.postMessage(token);
  function ready() {
    turnstile.render('#box', {
      sitekey: ${JSON.stringify(sitekey).replaceAll('<', '\\u003c')},
      action: '${action}',
      theme: 'dark',
      size: 'flexible',
      callback: tell,
      'expired-callback': () => tell(''),
      'error-callback': () => tell(''),
    });
  }
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ready&render=explicit" async></script>`;

/**
 * The bot check, shown only when the server asks for one. Put `view` in the form, send `token`, allow
 * sending once `passed`, and call `reset` after every attempt: a token works once.
 */
export function useHumanCheck(action: Action) {
  const config = useQuery({ queryKey: ['config'], queryFn: api.config });
  const [token, setToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const sitekey = config.data?.turnstileSiteKey;

  const reset = () => {
    setToken('');
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  const view = !sitekey ? null : (
    <>
      <WebView
        key={attempt}
        // The check accepts only the site's own address, so the page is given it.
        source={{ html: page(sitekey, action), baseUrl: API_URL }}
        originWhitelist={['https://*', 'http://*', 'about:*']}
        onMessage={(event) => setToken(event.nativeEvent.data)}
        onError={() => setFailed(true)}
        scrollEnabled={false}
        style={{ height: 76, flexGrow: 0, backgroundColor: 'transparent' }}
      />
      {failed ? <Notice tone="bad">The bot check could not load. Check your connection.</Notice> : null}
    </>
  );

  return {
    view,
    token: token || undefined,
    // If the server's settings cannot be read, sending is allowed and the server has the last word.
    passed: config.isError || (config.isSuccess && (!sitekey || !!token)),
    reset,
  };
}
