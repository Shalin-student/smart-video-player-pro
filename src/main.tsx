import './styles/base.css'; // first: the styles of each part build on it
import React, { startTransition } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { fetchAgain } from './lib/fetchAgain';
import { initPwaInstallListener } from './lib/pwaInstall';
import { isApp } from './phone/bridge';
import { startOnPhone } from './phone/start';

if (isApp) startOnPhone();
initPwaInstallListener();

const root = ReactDOM.createRoot(document.getElementById('root')!);
// In small steps, so that a slow phone can react to a finger in between
startTransition(() =>
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  )
);

// A part of the app got lost on its way, or it is missing on the server, because a new version came while this page was open
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('svpp:reloaded') ?? 0);
  if (!navigator.onLine || Date.now() - last < 60_000) return;
  event.preventDefault();
  sessionStorage.setItem('svpp:reloaded', String(Date.now()));
  const parts = document.querySelectorAll<HTMLLinkElement>('link:is([rel=modulepreload], [rel=stylesheet])');
  void fetchAgain([...parts].map((link) => link.href)).then(() => window.location.reload());
});

// The files of the Android app lie on the phone anyway
if (!isApp && 'serviceWorker' in navigator && import.meta.env.PROD) {
  const register = () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}
