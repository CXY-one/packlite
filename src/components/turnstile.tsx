import { useEffect, useRef, useState } from 'react';

interface TurnstileApi {
  render(element: HTMLElement, options: {
    sitekey: string;
    size: 'flexible' | 'compact';
    'response-field': false;
    retry: 'never';
    callback: (token: string) => void;
    'error-callback': () => boolean;
    'expired-callback': () => void;
    'timeout-callback': () => void;
  }): string;
  remove(widget: string): void;
}

let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile() {
  if (loading) return loading;
  const browser = window as Window & { turnstile?: TurnstileApi };
  if (browser.turnstile) return Promise.resolve(browser.turnstile);

  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error('无法加载人机验证。'));
    };
    const timeout = window.setTimeout(fail, 15_000);
    script.onerror = fail;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (browser.turnstile) resolve(browser.turnstile);
      else fail();
    };
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const element = container.current!;
    let active = true;
    let api: TurnstileApi | undefined;
    let widget: string | undefined;
    const clearToken = () => { if (active) onToken(null); };
    const fail = () => {
      if (active) {
        onToken(null);
        setStatus('error');
      }
    };
    setStatus('loading');
    clearToken();
    void loadTurnstile().then((client) => {
      if (!active) return;
      api = client;
      setStatus('ready');
      widget = client.render(element, {
        sitekey: siteKey,
        size: element.clientWidth < 300 ? 'compact' : 'flexible',
        'response-field': false,
        retry: 'never',
        callback: (token) => {
          if (active) {
            onToken(token);
            setStatus('ready');
          }
        },
        'expired-callback': clearToken,
        'timeout-callback': clearToken,
        'error-callback': () => { fail(); return true; },
      });
    }).catch(fail);
    return () => {
      active = false;
      if (widget !== undefined) api?.remove(widget);
    };
  }, [siteKey, onToken, attempt]);

  return <div className="form-stack">
    <div ref={container} />
    {status === 'loading' && <p className="muted" role="status">正在加载人机验证…</p>}
    {status === 'error' && <div>
      <p className="form-error" role="alert">人机验证暂时无法完成。</p>
      <button type="button" className="button secondary" onClick={() => setAttempt((value) => value + 1)}>重试人机验证</button>
    </div>}
  </div>;
}
