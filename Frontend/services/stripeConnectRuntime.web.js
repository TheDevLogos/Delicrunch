// Load Stripe's official Connect.js directly; never cache AccountSession secrets.
let loading;
const instances = new Map();
export function loadConnect() {
  if (window.StripeConnect?.init) return Promise.resolve(window.StripeConnect);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(() => fail(), 30000);
    const fail = () => { window.clearTimeout(timer); script.remove(); loading = null; reject(new Error('No se pudo cargar Stripe. Revisa tu conexión e intenta de nuevo.')); };
    window.StripeConnect = window.StripeConnect || {};
    window.StripeConnect.onLoad = () => { window.clearTimeout(timer); resolve(window.StripeConnect); };
    script.src = 'https://connect-js.stripe.com/v1.0/connect.js';
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}
export async function merchantConnect(key, options) {
  if (!instances.has(key)) {
    const sdk = await loadConnect();
    if (!instances.has(key)) instances.set(key, sdk.init(options));
  }
  return instances.get(key);
}
export async function clearConnectSessions() {
  const previous = [...instances.values()];
  instances.clear();
  await Promise.allSettled(previous.map(instance => instance.logout()));
}
