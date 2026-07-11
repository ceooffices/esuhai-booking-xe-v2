// ============================================================
// Staff mirror — đồng bộ 1 tài xế (drivers) sang bảng `staff` để
// lookupStaffByName / staffList nhận diện được TX khi họ đứng vai
// "NV phụ trách". Nếu thiếu row staff → mail NV phụ trách fail im lặng
// (xem OPS-1 audit L2/L3).
//
// LƯU Ý QUAN TRỌNG — không dùng `.upsert({ onConflict: 'email' })`:
// bảng `staff` kế thừa từ V1, KHÔNG chắc có UNIQUE(email). Nếu không có
// unique constraint, onConflict sẽ lỗi runtime. Vì vậy dùng
// SELECT-by-email → UPDATE hoặc INSERT (idempotent, không tạo trùng).
//
// File này CỐ Ý chỉ import type từ node_module (không dùng alias '@/…')
// để `scripts/sync-drivers-to-staff.ts` import trực tiếp qua đường dẫn
// tương đối khi chạy bằng tsx — không cần cấu hình path alias.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';

export type MirrorAction = 'created' | 'updated' | 'noop';

export interface MirrorResult {
  action: MirrorAction;
  error?: string;
}

// Escape các ký tự wildcard của LIKE (% _ \) để `.ilike` so khớp email
// CHÍNH XÁC (case-insensitive) thay vì như pattern.
function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

/**
 * Đảm bảo bảng `staff` có 1 row khớp email của tài xế.
 *
 * - Chưa có → INSERT { name, email, department: 'Ban Tài xế', is_manager: false }.
 * - Đã có (có thể là nhân viên thật) → chỉ đồng bộ `name` khi lệch;
 *   KHÔNG đụng department / is_manager / gender để tránh ghi đè hồ sơ HR.
 *
 * Idempotent: gọi lại nhiều lần cho cùng driver không tạo trùng.
 */
export async function upsertStaffMirror(
  client: SupabaseClient,
  name: string,
  email: string,
): Promise<MirrorResult> {
  const normEmail = email.trim().toLowerCase();
  const normName = name.trim();
  if (!normEmail || !normName) {
    return { action: 'noop', error: 'Thiếu name hoặc email tài xế' };
  }

  const { data: existing, error: selErr } = await client
    .from('staff')
    .select('id, name')
    .ilike('email', escapeLike(normEmail))
    .limit(1)
    .maybeSingle();

  if (selErr) return { action: 'noop', error: selErr.message };

  if (existing) {
    const currentName = ((existing as { name: string | null }).name || '').trim();
    if (currentName === normName) return { action: 'noop' };
    const { error: updErr } = await client
      .from('staff')
      .update({ name: normName })
      .eq('id', (existing as { id: string }).id);
    if (updErr) return { action: 'noop', error: updErr.message };
    return { action: 'updated' };
  }

  const { error: insErr } = await client.from('staff').insert({
    name: normName,
    email: normEmail,
    department: 'Ban Tài xế',
    is_manager: false,
  });
  if (insErr) return { action: 'noop', error: insErr.message };
  return { action: 'created' };
}

/** Validate email tài xế — bắt buộc + phải là @esuhai.com. */
export function validateDriverEmail(email: string | null | undefined): string | null {
  const trimmed = (email || '').trim();
  if (!trimmed) return 'Vui lòng nhập email tài xế — bắt buộc để gửi mail phân công';
  if (!/^[^\s@]+@esuhai\.com$/i.test(trimmed)) {
    return 'Email tài xế phải là địa chỉ @esuhai.com';
  }
  return null;
}
