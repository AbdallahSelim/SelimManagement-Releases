import { supabase } from '../supabaseClient';

export async function registerPushToken(token: string, userId?: string) {
  try {
    const { error } = await supabase.from('push_tokens').upsert({
      token,
      platform: 'android',
      user_id: userId || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'token' });
    if (error) console.warn('Failed to save push token:', error);
  } catch (err) {
    console.warn('registerPushToken error:', err);
  }
}

export async function sendPushNotification(
  title: string,
  body: string,
  data?: Record<string, string>,
  userId?: string
) {
  try {
    const { error } = await supabase.functions.invoke('send-push', {
      body: { title, body, data, userId }
    });
    if (error) console.warn('sendPush error:', error);
  } catch (err) {
    console.warn('sendPush failed:', err);
  }
}
