import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const origWarn = console.warn;
const origError = console.error;
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('The width(') && args[0].includes('height(-1)')) return;
  origWarn.call(console, ...args);
};
console.error = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('/rest/v1/rpc/') && args[0].includes('404')) return;
  origError.call(console, ...args);
};

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      console.log('ServiceWorker registered:', reg.scope);
      if ('PushManager' in window) {
        reg.pushManager.getSubscription().then(sub => {
          if (!sub) {
            console.log('Not subscribed to push notifications');
          }
        });
      }
    }).catch(err => {
      console.warn('ServiceWorker registration failed:', err);
    });
  });
}

async function setupPushNotifications() {
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const { Capacitor } = await import('@capacitor/core');

    if (Capacitor.isNativePlatform()) {
      const permStatus = await PushNotifications.checkPermissions();
      if (permStatus.receive === 'prompt') {
        await PushNotifications.requestPermissions();
      }
      if (permStatus.receive === 'granted' || permStatus.receive === 'prompt') {
        await PushNotifications.register();
      }

      const { supabase } = await import('./supabaseClient');

      PushNotifications.addListener('registration', async (token) => {
        localStorage.setItem('push_token', token.value);
        const { data: { user } } = await supabase.auth.getUser();
        await supabase.from('push_tokens').upsert({
          token: token.value,
          platform: 'android',
          user_id: user?.id || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'token' });
        if (user?.id) localStorage.removeItem('push_token');
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.error('Push registration error:', err);
      });

      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        console.log('Push received:', notification);
      });

      PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
        console.log('Push action performed:', notification);
      });
    }
  } catch (err) {
    console.warn('Push notifications setup skipped:', err);
  }
}

setupPushNotifications();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
