// Optional Supabase Edge Function for creating/updating users directly from the Admin UI
// Deploy with: supabase functions deploy admin-users
// Uses SUPABASE_SERVICE_ROLE_KEY automatically injected by Supabase Edge Runtime.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    // Verify caller JWT and ensure caller is an active admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: callerErr,
    } = await callerClient.auth.getUser();

    if (callerErr || !caller) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, is_active, full_name')
      .eq('id', caller.id)
      .single();

    if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
      return new Response(JSON.stringify({ error: 'Admin privileges required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'create_user') {
      const email = String(body.email || '').trim().toLowerCase();
      const username = String(body.username || '').trim().toLowerCase();
      const fullName = String(body.full_name || '').trim();
      const password = String(body.password || '');
      const role = body.role === 'admin' ? 'admin' : 'assistant';

      if (!email || !fullName || password.length < 6) {
        return new Response(
          JSON.stringify({ error: 'Valid email, full name, and password (6+ chars) are required.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role },
      });

      if (createErr || !created.user) {
        return new Response(JSON.stringify({ error: createErr?.message || 'Failed to create user' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: profileErr } = await adminClient.from('profiles').insert({
        id: created.user.id,
        email,
        username: username || email.split('@')[0],
        full_name: fullName,
        role,
        is_active: true,
      });

      if (profileErr) {
        await adminClient.auth.admin.deleteUser(created.user.id);
        return new Response(JSON.stringify({ error: profileErr.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient.from('audit_logs').insert({
        action: 'USER_MANAGE',
        actor_id: caller.id,
        actor_name: callerProfile.full_name,
        details: { event: 'CREATE_USER', email, role, full_name: fullName },
      });

      return new Response(JSON.stringify({ ok: true, id: created.user.id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'toggle_active') {
      const targetId = String(body.user_id || '');
      const isActive = Boolean(body.is_active);
      if (targetId === caller.id && !isActive) {
        return new Response(JSON.stringify({ error: 'Cannot disable your own admin account' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient.from('profiles').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', targetId);
      await adminClient.auth.admin.updateUserById(targetId, { ban_duration: isActive ? 'none' : '876000h' });

      await adminClient.from('audit_logs').insert({
        action: 'USER_MANAGE',
        actor_id: caller.id,
        actor_name: callerProfile.full_name,
        details: { event: isActive ? 'ENABLE_USER' : 'DISABLE_USER', target_id: targetId },
      });

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
