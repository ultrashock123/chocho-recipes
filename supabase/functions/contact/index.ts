// Rifay Umami — "Contact & problems": a signed-in person writes to the administrator from inside the app.
// The message is saved in public.feedback (supabase/feedback.sql) and emailed to the admin through Resend.
// Secrets (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY  — key from resend.com (without it the message is only saved and shown in the admin list)
//   ADMIN_EMAIL     — where the messages go
//   CONTACT_FROM    — optional sender, e.g. "Rifay Umami <contact@rifayumami.online>" once the domain is verified in Resend;
//                     until then Resend's test sender is used (it can only send to the address the Resend account was made with)
// The person's own address is set as "Reply-To", so answering the email goes straight to them.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const KINDS: Record<string, string> = { bug: 'Проблем с приложението', idea: 'Идея / предложение', question: 'Въпрос', other: 'Друго' };
const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: 'login_required' }, 401);

    const body = await req.json().catch(() => ({}));
    const message = String(body.message || '').trim().slice(0, 5000);
    if (!message) return json({ error: 'empty' }, 400);
    const kind = KINDS[body.kind] ? body.kind : 'other';
    const appInfo = String(body.app || '').slice(0, 500);

    // a simple guard against floods: at most 10 messages per person per day
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await admin.from('feedback').select('id', { count: 'exact', head: true }).eq('user_id', u.user.id).gte('created_at', since);
    if ((count || 0) >= 10) return json({ error: 'limit' }, 429);

    const { data: prof } = await admin.from('profiles').select('display_name').eq('id', u.user.id).maybeSingle();
    const email = u.user.email || '';
    const name = prof?.display_name || (u.user.user_metadata && (u.user.user_metadata.full_name || u.user.user_metadata.name)) || email.split('@')[0] || '—';

    const { data: row, error } = await admin.from('feedback')
      .insert({ user_id: u.user.id, user_email: email, user_name: name, kind, message, app_info: appInfo })
      .select('id').single();
    if (error) { console.error('feedback insert', error); return json({ error: 'not_configured' }, 503); }

    let emailed = false;
    const key = Deno.env.get('RESEND_API_KEY'), to = Deno.env.get('ADMIN_EMAIL');
    if (key && to) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: Deno.env.get('CONTACT_FROM') || 'Rifay Umami <onboarding@resend.dev>',
          to: [to],
          reply_to: email || undefined,
          subject: `Rifay Umami: ${KINDS[kind]} — ${name}`,
          text: `${message}\n\n—\nОт: ${name}${email ? ' <' + email + '>' : ''}\n${appInfo}`,
          html: `<p style="white-space:pre-wrap;font-size:15px">${escHtml(message)}</p><hr><p style="color:#666;font-size:13px">От: <b>${escHtml(name)}</b>${email ? ' &lt;' + escHtml(email) + '&gt;' : ''}<br>${escHtml(appInfo)}</p>`,
        }),
      });
      emailed = r.ok;
      if (!r.ok) console.error('resend error', r.status, (await r.text()).slice(0, 300));
      else await admin.from('feedback').update({ emailed: true }).eq('id', row.id);
    }
    return json({ ok: true, emailed });
  } catch (e) {
    console.error(e);
    return json({ error: 'failed' }, 500);
  }
});
