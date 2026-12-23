import { useEffect, useRef } from 'react';

const SCRIPT_ID = 'cf-turnstile-script';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

const loadScript = (onLoad) => {
  if (window.turnstile) {
    onLoad();
    return () => {};
  }
  let script = document.getElementById(SCRIPT_ID);
  if (!script) {
    script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }
  script.addEventListener('load', onLoad);
  return () => script.removeEventListener('load', onLoad);
};

// Zero-dependency Cloudflare Turnstile widget. Renders nothing if no siteKey is configured.
const Turnstile = ({ siteKey, onToken, resetKey = 0 }) => {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!siteKey || !containerRef.current) return undefined;
    let active = true;

    const renderWidget = () => {
      if (!active || !window.turnstile || !containerRef.current || widgetIdRef.current !== null) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(''),
        'error-callback': () => onTokenRef.current('')
      });
    };

    const cleanupLoad = loadScript(renderWidget);
    return () => {
      active = false;
      cleanupLoad();
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null && window.turnstile) {
      onTokenRef.current('');
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetKey]);

  if (!siteKey) return null;
  return <div ref={containerRef} style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }} />;
};

export default Turnstile;
