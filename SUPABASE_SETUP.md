# Pak Taqwa Deposits — Beginner-Friendly Supabase & Deployment Guide

This guide walks you through connecting your **Pak Taqwa Deposits** web app to a free **Supabase** database and hosting it on **Vercel** or **Netlify** so your Admin laptop and 2 Assistant laptops stay synced in real time.

---

## Step 1: Create Your Free Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and click **Start your project** (sign in with GitHub or Google).
2. Click **New Project**.
3. Choose your organization, type Project Name: `pak-taqwa-deposits`.
4. Set a strong Database Password (save it safely) and choose the closest region (e.g., **Singapore** or **Mumbai**).
5. Click **Create new project** and wait ~2 minutes for setup to finish.

---

## Step 2: Run the Database SQL Script
1. In your Supabase dashboard left sidebar, click **SQL Editor** -> **New query**.
2. Open the file `supabase/schema.sql` from this project, copy **all** of its contents, and paste it into the SQL Editor.
3. Click **Run** (bottom right). You should see `Success. No rows returned`.
4. This creates all tables (`records`, `collectors`, `banks`, `app_settings`, `profiles`, `audit_logs`), enables **Row Level Security (RLS)**, sets up the **atomic server slip counter** (`create_deposit`), and enables **Realtime sync**.

---

## Step 3: Turn Off Public Signups (Security)
1. In Supabase left sidebar, click **Authentication** -> **Sign In / Providers** (or **Providers** -> **Email**).
2. Or go to **Authentication** -> **Settings** -> **User Signups** and turn **OFF** *"Allow new users to sign up"*.
3. Click **Save**. Now nobody on the internet can create an account on their own.

---

## Step 4: Create Your 3 Accounts (1 Admin + 2 Assistants)
1. Go to **Authentication** -> **Users** -> **Add user** -> **Create new user**.
2. Create your 3 users one by one (check **Auto Confirm User** for each):
   - **Admin**: e.g. `admin@paktaqwa.com` + strong password
   - **Assistant 1**: e.g. `assistant1@paktaqwa.com` + strong password
   - **Assistant 2**: e.g. `assistant2@paktaqwa.com` + strong password
3. Copy each user's **User UID** from the table, then go to **SQL Editor** -> **New query** and run:

```sql
insert into public.profiles (id, email, username, full_name, role, is_active) values
  ('PASTE-ADMIN-UID-HERE',      'admin@paktaqwa.com',      'admin',      'Admin',       'admin',     true),
  ('PASTE-ASSISTANT1-UID-HERE', 'assistant1@paktaqwa.com', 'assistant1', 'Haroon',      'assistant', true),
  ('PASTE-ASSISTANT2-UID-HERE', 'assistant2@paktaqwa.com', 'assistant2', 'Zubair',      'assistant', true);
```

*(Optional)* If you also want the **+ Create Assistant** button inside Settings -> Users to create Auth users automatically without opening the Supabase Dashboard, deploy the Edge Function:
```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase functions deploy admin-users
```

---

## Step 5: Copy Your Supabase Public Keys
1. Go to **Project Settings** (gear icon at bottom left) -> **API** (or **Data API**).
2. Copy:
   - **Project URL** -> `VITE_SUPABASE_URL`
   - **anon / public key** -> `VITE_SUPABASE_ANON_KEY`
   *(Never copy or paste the `service_role` secret key into frontend code!)*

---

## Step 6: Deploy to Vercel or Netlify (Free)
### Option A: Vercel
1. Push this project to a private GitHub repository.
2. Go to [https://vercel.com](https://vercel.com) -> **Add New Project** -> Import your repo.
3. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
4. Click **Deploy**. Vercel gives you a live link like `https://pak-taqwa-deposits.vercel.app`.

### Option B: Netlify
1. Go to [https://app.netlify.com](https://app.netlify.com) -> **Add new site** -> **Import an existing project**.
2. Build command: `npm run build` | Publish directory: `dist`.
3. Under **Site configuration -> Environment variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Click **Deploy site**.

---

## Step 7: Import Your Old LocalStorage Data (One-Time)
1. On your old HTML file browser, open Developer Tools (`F12` -> **Console**) and run:
   ```js
   copy(JSON.stringify({
     records: JSON.parse(localStorage.getItem('ptq2_records') || '[]'),
     collectors: JSON.parse(localStorage.getItem('ptq2_collectors') || '[]'),
     banks: JSON.parse(localStorage.getItem('ptq2_banks') || '[]')
   }, null, 2))
   ```
   Paste into Notepad and save as `old_deposits.json` (or paste just the array of records).
2. Log in to the new app as **Admin** -> **Settings** -> **Import Legacy JSON**, choose `old_deposits.json`, and click **Import**.

---

## Step 8: Test Across All 3 Laptops
1. Open the deployed Vercel/Netlify URL on **Admin Laptop**, **Assistant 1 Laptop**, and **Assistant 2 Laptop**.
2. Log in with each user's email/username and password.
3. On **Assistant 1 Laptop**, enter a new deposit and click **Save Deposit**.
   - Within 1–2 seconds, it appears in **Admin Laptop -> All Records** automatically without refreshing!
   - Check that **Assistant 2 Laptop** CANNOT see Assistant 1's records and CANNOT see Summary, Settings, or Delete buttons.
4. Test **Concurrent Slip Numbers**: Submit a deposit on Assistant 1 and Assistant 2 at the same time — Postgres assigns sequential unique slip numbers (`SLIP-0001`, `SLIP-0002`) with zero duplicates.
5. Test **Offline Mode**: Turn off Wi-Fi on Assistant 1, save a deposit (it queues locally with an Offline warning), turn Wi-Fi back on, and watch it auto-sync to the server and Admin laptop!
