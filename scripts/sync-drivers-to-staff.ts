// ============================================================
// scripts/sync-drivers-to-staff.ts — backfill bảng `staff` cho mọi
// tài xế (drivers) đã có email nhưng chưa có row staff tương ứng.
// Chạy 1 lần sau khi deploy OPS-1 để vá TX cũ (mail NV phụ trách fail
// im lặng vì thiếu staff mirror — xem audit L2).
//
// Cách chạy (từ thư mục gốc repo, cần .env.local có
// NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY):
//
//   npx tsx scripts/sync-drivers-to-staff.ts           # DRY-RUN (chỉ xem)
//   npx tsx scripts/sync-drivers-to-staff.ts --apply   # GHI vào staff
//
// Idempotent: chạy lại nhiều lần an toàn, không tạo trùng.
// Dùng chung logic với saveDriver qua ../src/lib/staff-mirror.
// ============================================================

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { upsertStaffMirror, validateDriverEmail } from '../src/lib/staff-mirror';

// Nạp biến môi trường từ .env.local rồi .env (không ghi đè biến đã set).
function loadEnvFile(file: string): void {
  let content: string;
  try {
    content = readFileSync(resolve(process.cwd(), file), 'utf8');
  } catch {
    return; // file optional
  }
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

interface DriverRow {
  id: string;
  full_name: string;
  email: string | null;
}

interface StaffRow {
  id: string;
  name: string | null;
}

async function main(): Promise<void> {
  loadEnvFile('.env.local');
  loadEnvFile('.env');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('❌ Thiếu NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (đặt trong .env.local).');
    process.exit(1);
  }

  const apply = process.argv.includes('--apply');
  const client = createClient(url, serviceKey);

  console.log(`\n🔄 sync-drivers-to-staff — chế độ: ${apply ? 'APPLY (ghi staff)' : 'DRY-RUN (chỉ xem)'}\n`);

  const { data: drivers, error } = await client
    .from('drivers')
    .select('id, full_name, email')
    .not('email', 'is', null);
  if (error) {
    console.error('❌ Không đọc được bảng drivers:', error.message);
    process.exit(1);
  }

  const rows = (drivers || []) as DriverRow[];
  let created = 0, updated = 0, noop = 0, skipped = 0, failed = 0;

  for (const d of rows) {
    const name = (d.full_name || '').trim();
    const email = (d.email || '').trim();

    const emailErr = validateDriverEmail(email);
    if (emailErr) {
      console.log(`  ⏭️  SKIP    ${name || '(?)'} <${email || '—'}> — ${emailErr}`);
      skipped++;
      continue;
    }

    if (apply) {
      const res = await upsertStaffMirror(client, name, email);
      if (res.error) {
        console.log(`  ❌ FAIL    ${name} <${email}> — ${res.error}`);
        failed++;
      } else if (res.action === 'created') {
        console.log(`  ➕ CREATED ${name} <${email}>`);
        created++;
      } else if (res.action === 'updated') {
        console.log(`  ✏️  UPDATED ${name} <${email}>`);
        updated++;
      } else {
        console.log(`  ✅ OK      ${name} <${email}>`);
        noop++;
      }
      continue;
    }

    // DRY-RUN: xem staff hiện có gì cho email này, KHÔNG ghi.
    const normEmail = email.toLowerCase();
    const escaped = normEmail.replace(/[%_\\]/g, '\\$&');
    const { data: existing } = await client
      .from('staff')
      .select('id, name')
      .ilike('email', escaped)
      .limit(1)
      .maybeSingle();
    const staffRow = existing as StaffRow | null;

    if (!staffRow) {
      console.log(`  ➕ WOULD CREATE  ${name} <${normEmail}>`);
      created++;
    } else if ((staffRow.name || '').trim() !== name) {
      console.log(`  ✏️  WOULD UPDATE  ${name} <${normEmail}>  (staff.name "${staffRow.name}" → "${name}")`);
      updated++;
    } else {
      console.log(`  ✅ OK            ${name} <${normEmail}>`);
      noop++;
    }
  }

  console.log('\n── Tổng kết ──');
  console.log(`  Drivers có email        : ${rows.length}`);
  console.log(`  ${apply ? 'Created' : 'Would create'}      : ${created}`);
  console.log(`  ${apply ? 'Updated' : 'Would update'}      : ${updated}`);
  console.log(`  Đã đồng bộ (noop)       : ${noop}`);
  console.log(`  Bỏ qua (email lỗi)      : ${skipped}`);
  if (apply) console.log(`  Lỗi                     : ${failed}`);
  if (!apply) console.log('\n💡 Chạy lại với --apply để ghi vào bảng staff.');
  console.log('');
}

main().catch(err => {
  console.error('❌ Lỗi không mong đợi:', err);
  process.exit(1);
});
