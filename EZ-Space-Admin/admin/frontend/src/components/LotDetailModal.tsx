'use client';

import { type FormEvent, useState } from 'react';
import { useAdmin } from '@/context/AdminContext';
import { api } from '@/lib/api';
import { LOT, RES, SLOT_STATUS, SLOT_TYPE } from '@/lib/constants';
import { dt, money, n, nf, timeOnly } from '@/lib/format';
import { LotDetailResponse } from '@/lib/types';
import { DataTable } from './DataTable';
import { Pill } from './Pill';

const SLOT_STYLE: Record<string, string> = {
  available: 'bg-green-100 border-green-300 text-green-800',
  holding: 'bg-yellow-100 border-yellow-400 text-yellow-800',
  occupied: 'bg-red-100 border-red-300 text-red-800',
  unavailable: 'bg-slate-200 border-slate-300 text-slate-500',
  pending: 'bg-amber-50 border-dashed border-amber-400 text-amber-900',
  rejected: 'bg-rose-50 border-dashed border-rose-300 text-rose-700'
};

interface LotDetailModalProps {
  data: LotDetailResponse;
  onChanged?: () => void;
}

function suggestNextSlot(slots: LotDetailResponse['slots']) {
  const occupied = new Set(slots.map(s => `${n(s.row_index)}:${n(s.col_index)}`));
  const maxCol = Math.max(5, slots.reduce((m, s) => Math.max(m, n(s.col_index) + 1), 0));
  for (let r = 0; r < 50; r++) {
    for (let c = 0; c < maxCol; c++) {
      if (!occupied.has(`${r}:${c}`)) {
        return { row: r + 1, col: c + 1, code: `O-${String(slots.length + 1).padStart(2, '0')}` };
      }
    }
  }
  return { row: 1, col: 1, code: `O-${String(slots.length + 1).padStart(2, '0')}` };
}

export function LotDetailModal({ data, onChanged }: LotDetailModalProps) {
  const { notice } = useAdmin();
  const [detail, setDetail] = useState<LotDetailResponse>(data);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState('');
  const [rejectId, setRejectId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const nextPos = suggestNextSlot(detail.slots);
  const [code, setCode] = useState(nextPos.code);
  const [rowNum, setRowNum] = useState(String(nextPos.row));
  const [colNum, setColNum] = useState(String(nextPos.col));
  const [slotType, setSlotType] = useState('standard');

  const x = detail.lot;
  const types = detail.vehicles.map(v => v.vehicle_type).join(', ') || 'Chưa cấu hình';
  const maxCol = detail.slots.reduce((m, s) => Math.max(m, n(s.col_index) + 1), 5);
  const pendingSlots = detail.slots.filter(s => s.approval_status === 'pending');
  const resSummary =
    detail.reservations.map(r => `${RES[r.status] || r.status}: ${nf(r.amount)}`).join(' · ') ||
    'Chưa có đơn đặt chỗ';

  async function reloadDetail() {
    const fresh = await api<LotDetailResponse>(`lots/${detail.lot.id}`);
    setDetail(fresh);
    const suggestion = suggestNextSlot(fresh.slots);
    setCode(suggestion.code);
    setRowNum(String(suggestion.row));
    setColNum(String(suggestion.col));
    onChanged?.();
  }

  async function handleAddSlot(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setActionErr('');
    setBusyId('add');
    try {
      await api(`lots/${detail.lot.id}/slots`, 'POST', {
        code: code.trim().toUpperCase(),
        row_index: Number(rowNum) - 1,
        col_index: Number(colNum) - 1,
        slot_type: slotType
      });
      notice(`Đã thêm ô "${code.trim().toUpperCase()}" vào bãi ${x.name}.`);
      setShowAdd(false);
      await reloadDetail();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Không thể thêm ô đỗ mới.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSlotDecision(
    slotId: number,
    slotCode: string,
    decision: 'approved' | 'rejected',
    reason = ''
  ) {
    setActionErr('');
    setBusyId(`slot-${slotId}`);
    try {
      await api(`lots/${detail.lot.id}/slots/${slotId}/approval`, 'PATCH', {
        decision,
        reason
      });
      notice(
        decision === 'approved'
          ? `Đã duyệt và mở khai thác ô ${slotCode}.`
          : `Đã từ chối ô ${slotCode}.`
      );
      setRejectId(null);
      setRejectReason('');
      await reloadDetail();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Không thể cập nhật duyệt ô đỗ.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="mb-4 grid grid-cols-1 gap-x-5 gap-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-[18px] py-3.5 text-[13px] sm:grid-cols-2 [&_p]:my-1">
        <div>
          <p>
            <b>Mã bãi:</b> #{n(x.id)} · <Pill tone={x.status} label={LOT[x.status] || x.status} />
          </p>
          <p>
            <b>Địa chỉ:</b> {x.address}
          </p>
          <p>
            <b>Mô tả:</b> {x.description || '—'}
          </p>
          <p>
            <b>Tọa độ GPS:</b> {x.latitude ?? '—'}, {x.longitude ?? '—'}
          </p>
          <p>
            <b>Giờ mở cửa:</b> {timeOnly(x.open_time)} – {timeOnly(x.close_time)}
          </p>
        </div>
        <div>
          <p>
            <b>Chủ bãi / Quản lý:</b>{' '}
            {detail.managers.map(m => `${m.full_name} (${m.phone || m.email})`).join(', ') ||
              'Chưa phân công'}
          </p>
          <p>
            <b>Sức chứa khai báo:</b> {nf(x.capacity)} chỗ · <b>Ô trên sơ đồ 2D:</b>{' '}
            {nf(detail.slots.length)} ô
          </p>
          <p>
            <b>Loại xe hỗ trợ:</b> {types}
          </p>
          <p>
            <b>Phê duyệt bởi:</b> {x.approver_name || '—'} ({dt(x.approved_at)})
          </p>
          <p>
            <b>Thống kê đơn:</b> {resSummary}
          </p>
        </div>
      </div>

      {actionErr ? (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
        >
          {actionErr}
        </div>
      ) : null}

      {pendingSlots.length > 0 ? (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50/70 p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-extrabold text-amber-900">
                Ô đỗ Partner thêm mới chờ duyệt ({pendingSlots.length})
              </h3>
              <p className="text-xs text-amber-800/80">
                Ô mới sẽ ở trạng thái tạm khóa cho đến khi Quản trị viên phê duyệt mở khai thác.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {pendingSlots.map(s => {
              const isBusy = busyId === `slot-${s.id}`;
              const isRejecting = rejectId === s.id;
              return (
                <div
                  key={s.id}
                  className="rounded-lg border border-amber-200 bg-white px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px]">
                      <b className="text-slate-900">{s.code}</b>
                      <span className="ml-2 text-xs text-slate-500">
                        Hàng {n(s.row_index) + 1}, Cột {n(s.col_index) + 1} ·{' '}
                        {SLOT_TYPE[s.slot_type] || s.slot_type}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void handleSlotDecision(s.id, s.code, 'approved')}
                        className="btn btn-sm btn-ok"
                      >
                        {isBusy ? 'Đang xử lý...' : 'Duyệt ô'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => {
                          setRejectId(isRejecting ? null : s.id);
                          setRejectReason('');
                        }}
                        className="btn btn-sm btn-danger"
                      >
                        Từ chối
                      </button>
                    </div>
                  </div>
                  {isRejecting ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={e => setRejectReason(e.target.value)}
                        placeholder="Nhập lý do từ chối ô đỗ (tối thiểu 3 ký tự)..."
                        className="h-9 min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-brand focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={Boolean(busyId) || rejectReason.trim().length < 3}
                        onClick={() =>
                          void handleSlotDecision(s.id, s.code, 'rejected', rejectReason.trim())
                        }
                        className="btn btn-sm btn-danger"
                      >
                        Xác nhận từ chối
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mb-2.5 mt-5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-slate-900">
          Sơ đồ ma trận ô đỗ 2D ({nf(detail.slots.length)} ô)
        </h3>
        <button
          type="button"
          onClick={() => {
            setActionErr('');
            setShowAdd(v => !v);
          }}
          className="btn btn-sm btn-primary"
        >
          {showAdd ? 'Đóng form thêm ô' : '+ Thêm ô đỗ'}
        </button>
      </div>

      {showAdd ? (
        <form
          onSubmit={ev => void handleAddSlot(ev)}
          className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:grid-cols-4"
        >
          <label className="grid gap-1 text-xs font-bold text-slate-700">
            Mã ô
            <input
              type="text"
              required
              maxLength={10}
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="VD: B-11"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-semibold text-slate-900 focus:border-brand focus:outline-none"
            />
          </label>
          <label className="grid gap-1 text-xs font-bold text-slate-700">
            Hàng (từ 1)
            <input
              type="number"
              required
              min={1}
              max={1001}
              value={rowNum}
              onChange={e => setRowNum(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-semibold text-slate-900 focus:border-brand focus:outline-none"
            />
          </label>
          <label className="grid gap-1 text-xs font-bold text-slate-700">
            Cột (từ 1)
            <input
              type="number"
              required
              min={1}
              max={1001}
              value={colNum}
              onChange={e => setColNum(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-semibold text-slate-900 focus:border-brand focus:outline-none"
            />
          </label>
          <label className="grid gap-1 text-xs font-bold text-slate-700">
            Loại ô
            <select
              value={slotType}
              onChange={e => setSlotType(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-semibold text-slate-900 focus:border-brand focus:outline-none"
            >
              {Object.entries(SLOT_TYPE).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
            <span className="text-[11.5px] text-slate-600">
              Ô do Admin thêm sẽ tự động duyệt và kích hoạt ngay cho khách đặt chỗ.
            </span>
            <button
              type="submit"
              disabled={busyId === 'add'}
              className="btn btn-sm btn-primary"
            >
              {busyId === 'add' ? 'Đang lưu...' : 'Lưu ô đỗ'}
            </button>
          </div>
        </form>
      ) : null}

      <div
        className="mb-3.5 mt-3 grid gap-2.5"
        style={{ gridTemplateColumns: `repeat(${maxCol}, minmax(88px, 1fr))` }}
      >
        {detail.slots.length ? (
          detail.slots.map(s => {
            const isPending = s.approval_status === 'pending';
            const isRejected = s.approval_status === 'rejected';
            const stClass = isPending
              ? 'pending'
              : isRejected
                ? 'rejected'
                : !s.is_active
                  ? 'unavailable'
                  : s.status;
            const stLabel = isPending
              ? 'Chờ Admin duyệt'
              : isRejected
                ? 'Đã từ chối'
                : !s.is_active
                  ? 'Ngưng hoạt động'
                  : SLOT_STATUS[s.status] || s.status;
            const typeLabel = SLOT_TYPE[s.slot_type] || s.slot_type;
            return (
              <div
                key={s.id}
                title={`Ô ${s.code} (Hàng ${n(s.row_index) + 1}, Cột ${n(s.col_index) + 1}) - ${typeLabel} - ${stLabel}`}
                className={`flex flex-col items-center justify-center gap-1 rounded-[9px] border px-1.5 py-3 text-center text-[13px] font-bold ${
                  SLOT_STYLE[stClass] || 'border-slate-300 bg-slate-100 text-slate-700'
                }`}
              >
                <span>{s.code}</span>
                <small className="text-[10px] font-semibold opacity-85">
                  {isPending ? 'Chờ duyệt' : isRejected ? 'Từ chối' : typeLabel}
                </small>
              </div>
            );
          })
        ) : (
          <span className="text-slate-500">Chưa thiết lập sơ đồ ô đỗ</span>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-3.5 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[3px] bg-green-500" /> Trống
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[3px] bg-yellow-400" /> Đang giữ chỗ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[3px] bg-red-500" /> Đã có xe đỗ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[3px] border border-dashed border-amber-500 bg-amber-100" />{' '}
          Ô mới chờ duyệt
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[3px] bg-slate-400" /> Ngưng sử dụng
        </span>
      </div>

      <h3 className="mb-2.5 mt-5 text-[15px] font-bold text-slate-900">
        Bảng giá theo khung giờ ({nf(detail.pricing.length)} quy tắc)
      </h3>
      <DataTable
        headers={['Tên quy tắc giá', 'Khung giờ', 'Giá / giờ', 'Phụ phí', 'Hiệu lực']}
        hasRows={detail.pricing.length > 0}
        empty="Chưa cấu hình quy tắc giá"
      >
        {detail.pricing.map(p => (
          <tr key={p.id}>
            <td>
              <b>{p.name || 'Khung giờ'}</b>
            </td>
            <td>
              {timeOnly(p.start_time)} – {timeOnly(p.end_time)}
            </td>
            <td>
              <b>{money(p.hourly_rate)}</b>
            </td>
            <td>{money(p.surcharge)}</td>
            <td>
              {p.effective_from || '—'} → {p.effective_to || '—'}
            </td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
