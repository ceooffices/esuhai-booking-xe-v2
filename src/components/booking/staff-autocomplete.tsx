'use client';

import { useState, useRef, useEffect } from 'react';
import { Search, AlertTriangle } from 'lucide-react';

interface StaffMember {
  name: string;
  department: string;
  email: string;
  title?: string;
  is_manager?: boolean;
}

interface Props {
  label: string;
  value: string;
  staffList: StaffMember[];
  onChange: (name: string) => void;
  placeholder?: string;
  /** Hiện cảnh báo vàng khi tên gõ tay không khớp bất kỳ ai trong staffList. */
  warnOnUnmatched?: boolean;
}

// Autocomplete chọn nhân sự từ bảng `staff` — dùng cho ô "NV phụ trách"
// (OPS-1 L3). Nếu tên không khớp `staff.name` chính xác thì lookupStaffByName
// dễ trả null → mail NV phụ trách fail im lặng. Chọn từ dropdown đảm bảo
// tên khớp; gõ tay vẫn cho phép nhưng cảnh báo.
export function StaffAutocomplete({ label, value, staffList, onChange, placeholder, warnOnUnmatched }: Props) {
  const [show, setShow] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);

  const query = value.trim();
  const filtered = query.length >= 1
    ? staffList.filter(s =>
        s.name.toLowerCase().includes(value.toLowerCase()) ||
        s.email?.toLowerCase().includes(value.toLowerCase()) ||
        s.department?.toLowerCase().includes(value.toLowerCase())
      ).slice(0, 8)
    : [];

  const matched = query.length >= 1 && staffList.some(s => s.name.trim().toLowerCase() === query.toLowerCase());
  const showWarn = !!warnOnUnmatched && query.length >= 1 && !matched && !show;

  function select(s: StaffMember) {
    onChange(s.name);
    setShow(false);
    setHighlight(-1);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!show || filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight(i => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && highlight >= 0) {
      e.preventDefault();
      select(filtered[highlight]);
    } else if (e.key === 'Escape') {
      setShow(false);
    }
  }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setShow(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <label className="block text-sm font-semibold text-slate-600 mb-1.5">{label}</label>
      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={value}
          onChange={e => {
            const v = e.target.value;
            onChange(v);
            setShow(v.trim().length >= 1);
            setHighlight(-1);
          }}
          onFocus={() => { if (query.length >= 1) setShow(true); }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || 'Chọn từ danh sách nhân sự'}
          autoComplete="off"
          className="w-full pl-10 pr-4 py-3.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>

      {show && filtered.length > 0 && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto">
          {filtered.map((s, i) => (
            <button
              key={`${s.email}-${i}`}
              type="button"
              onClick={() => select(s)}
              className={`w-full px-4 py-3 text-left flex flex-col gap-0.5 transition min-h-0 ${
                i === highlight ? 'bg-blue-50' : 'hover:bg-slate-50'
              } ${i > 0 ? 'border-t border-slate-100' : ''}`}
            >
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-800 text-sm">{s.name}</span>
                {s.is_manager && (
                  <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-bold">QL</span>
                )}
              </div>
              <div className="text-xs text-slate-400">
                {s.department}{s.title ? ` · ${s.title}` : ''} · {s.email}
              </div>
            </button>
          ))}
        </div>
      )}

      {show && query.length >= 1 && filtered.length === 0 && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg p-4 text-center text-sm text-slate-400">
          Không tìm thấy nhân viên &quot;{query}&quot;
        </div>
      )}

      {showWarn && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-600">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          Tên này không khớp danh bạ nhân sự — nên chọn từ danh sách để NV phụ trách nhận được email xác nhận.
        </p>
      )}
    </div>
  );
}
