"use client";

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Building2, CalendarDays, Car, ChevronRight, Download, Grid2X2, History, Info, LayoutDashboard, LogOut, MapPin, Menu, Pencil, Plus, QrCode, RefreshCw, Search, Settings, ShieldCheck, Wallet, X } from 'lucide-react';
import { actionLabel, consistencyWarnings, csv, dateTime, entityLabel, labels, lotStatuses, managedLots, money, newestFirst, reservationStatuses, slotStatuses, summarize, type ParkingLot, type PartnerData, type Reservation, type Slot } from '@/lib/database-model';
import { revenueTotals } from '@/lib/revenue-report';
import { useSqlWorkspace } from './SqlWorkspace';
import SqlKiosk from './SqlKiosk';
import PartnerDialog from './PartnerDialog';
import SqlForm, { Field, type Editor } from './SqlForms';
import SqlRevenue from './SqlRevenue';
import SqlLotAvailability from './SqlLotAvailability';
import { getLotAvailability } from '@/lib/lot-availability';
import Table from './SqlTable';
import styles from './sql-portal.module.css';

type View = 'dashboard' | 'lots' | 'layout' | 'pricing' | 'sessions' | 'kiosk' | 'revenue' | 'audit' | 'settings';
const navigation = [
  { view: 'dashboard', href: '/partner/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { view: 'lots', href: '/partner/lots', label: 'Bãi đỗ xe', icon: Building2 },
  { view: 'layout', href: '/partner/layout', label: 'Sơ đồ ô đỗ', icon: Grid2X2 },
  { view: 'pricing', href: '/partner/pricing', label: 'Bảng giá', icon: Wallet },
  { view: 'sessions', href: '/partner/sessions', label: 'Đặt chỗ & Phiên đỗ', icon: CalendarDays },
  { view: 'kiosk', href: '/partner/gate_kiosk', label: 'Gate Kiosk', icon: QrCode },
  { view: 'revenue', href: '/partner/revenue', label: 'Báo cáo doanh thu', icon: Wallet },
  { view: 'audit', href: '/partner/audit', label: 'Lịch sử thao tác', icon: History },
] as const;
const descriptions: Record<View, string> = {
  dashboard: 'Theo dõi ô đỗ, đặt chỗ, phiên đỗ và giao dịch của bãi được phân công.',
  lots: 'Các bãi bạn được phân công quản lý: thông tin, sức chứa và loại xe được tiếp nhận.',
  layout: 'Các ô đã khai báo và tọa độ hàng / cột trong bãi.',
  pricing: 'Quy tắc giá theo bãi, khung giờ và khoảng ngày hiệu lực.',
  sessions: 'Đặt chỗ và phiên đỗ thực tế được theo dõi riêng.',
  kiosk: 'Quét QR hoặc nhập mã vé để kiểm tra và xác nhận xe vào / ra bãi.',
  revenue: 'Theo dõi doanh thu theo ngày, tháng, năm và các giao dịch trong kỳ.',
  audit: 'Nhật ký hệ thống và lịch sử thay đổi của quản lý bãi.',
  settings: 'Thông tin tài khoản quản lý và các bãi được phân công.',
};
function Badge({ value, text }: { value: string; text?: string }) { return <span className={styles.badge} data-state={value}>{text ?? labels[value] ?? value}</span>; }
function Card({ label, value, detail }: { label: string; value: ReactNode; detail: string }) { return <article className={styles.card}><small>{label}</small><strong>{value}</strong><p>{detail}</p></article>; }
function Empty({ children = 'Chưa có dữ liệu phù hợp.' }: { children?: ReactNode }) { return <p className={styles.empty}>{children}</p>; }
function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const matches = (query: string, values: unknown[]) => values.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
type Detail = { table: keyof PartnerData; id: string };

export default function SqlPortal({ view }: { view: View }) {
  const { db, managerId, selectedId, select, commissionRate, refresh, mutate, busy, syncError, syncedAt, signOut } = useSqlWorkspace();
  const [menu, setMenu] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [tab, setTab] = useState('reservations');
  const [error, setError] = useState('');
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [slotToDelete, setSlotToDelete] = useState<Slot | null>(null);
  const [slotDeleteError, setSlotDeleteError] = useState('');
  const user = db.users.find(u => u.id === managerId)!;
  const lots = managedLots(db, managerId);
  const lot = lots.find(l => l.id === selectedId);
  const stats = summarize(db, selectedId);
  const warnings = consistencyWarnings(db, selectedId);
  const money_ = revenueTotals(stats.payments, commissionRate);
  const activeSessions = stats.sessions.filter(s => s.status === 'active').length;
  const tableNames: Partial<Record<keyof PartnerData, string>> = { reservations: 'đặt chỗ', payments: 'giao dịch', parking_sessions: 'phiên đỗ', slots: 'ô đỗ', audit_logs: 'nhật ký', manager_history: 'lịch sử quản lý' };
  const title = view === 'settings' ? 'Cài đặt tài khoản' : navigation.find(n => n.view === view)!.label;
  const update = async (change: () => Promise<void>) => { try { await change(); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Không thể cập nhật.'); } };
  const inspect = (table: keyof PartnerData, id: string) => setDetail({ table, id });
  const showReservation = (r: Reservation) => {
    const vehicle = db.vehicles.find(v => v.id === r.vehicle_id);
    const customer = db.users.find(u => u.id === r.user_id);
    return { id: r.id, cells: [<button onClick={() => inspect('reservations', r.id)}>#{r.id}</button>, <><b>{customer?.full_name ?? '—'}</b><small>{customer?.phone ?? '—'}</small></>, <><b>{vehicle?.license_plate ?? '—'}</b><small>{vehicle?.vehicle_type ?? '—'}</small></>, db.slots.find(s => s.id === r.slot_id)?.code ?? '—', <><span>{dateTime(r.start_time)}</span><small>Đến: {dateTime(r.expected_end_time)}</small></>, <Badge value={r.status} />, <>{money(r.deposit_amount)}<small>Giá chốt: {money(r.hourly_rate)}/h</small></>, <div className={styles.actions}><button onClick={() => inspect('reservations', r.id)}>Chi tiết</button>{r.status === 'holding' && <button onClick={() => { setCancelId(r.id); setReason(''); setError(''); }}>Hủy giữ chỗ</button>}</div>] };
  };
  function ReservationsTable({ rows }: { rows: Reservation[] }) { return <Table name="Đặt chỗ" headers={['Mã', 'Khách hàng', 'Xe', 'Ô đỗ', 'Thời gian dự kiến', 'Trạng thái', 'Cọc yêu cầu', 'Thao tác']} rows={rows.map(showReservation)} />; }
  const detailRow = detail ? db[detail.table].find(row => row.id === detail.id) : null;
  const inspectedSlot = detail?.table === 'slots' ? detailRow as Slot | undefined : undefined;
  const bookedSlotIds = new Set(stats.reservations.map(r => r.slot_id));
  const activeSlotIds = new Set(stats.reservations.filter(r => ['holding', 'paid', 'entered'].includes(r.status)).map(r => r.slot_id));
  const slotInUse = (slot: Slot) => ['holding', 'occupied'].includes(slot.status) || activeSlotIds.has(slot.id);
  const deleteBlock = (slot: Slot) => {
    if (slotInUse(slot)) return 'Ô đang giữ chỗ hoặc có xe đỗ.';
    if (bookedSlotIds.has(slot.id)) return 'Ô đã có lịch sử đặt chỗ. Bạn có thể ngừng khai thác ô này trong phần Chỉnh sửa.';
    return '';
  };
  const inspectedDeleteBlock = inspectedSlot ? deleteBlock(inspectedSlot) : '';
  const prepareSlotDelete = (slot: Slot) => {
    setDetail(null);
    setSlotDeleteError('');
    setSlotToDelete(slot);
  };
  const filteredReservations = newestFirst(stats.reservations).filter(r => {
    const vehicle = db.vehicles.find(v => v.id === r.vehicle_id), customer = db.users.find(u => u.id === r.user_id);
    return (filter === 'all' || filter === r.status) && matches(query, [r.id, customer?.full_name, vehicle?.license_plate, db.slots.find(s => s.id === r.slot_id)?.code]);
  });
  const actions = view === 'lots' ? <button className={styles.primary} onClick={() => setEditor({ kind: 'lot' })}><Plus size={15} />Đăng ký bãi</button> : view === 'layout' ? <button className={styles.primary} disabled={!lot} onClick={() => setEditor({ kind: 'slot' })}><Plus size={15} />Thêm ô đỗ</button> : view === 'pricing' ? <button className={styles.primary} disabled={!lot} onClick={() => setEditor({ kind: 'pricing' })}><Plus size={15} />Thêm quy tắc giá</button> : null;
  const search = (placeholder: string) => <div className={styles.toolbar}><Search size={17} /><input type="search" aria-label={placeholder} placeholder={placeholder} value={query} onChange={e => setQuery(e.target.value)} />{view === 'lots' && <select aria-label="Trạng thái bãi" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Tất cả trạng thái</option>{lotStatuses.map(s => <option key={s} value={s}>{s === 'pending' ? 'Chờ duyệt' : labels[s]}</option>)}</select>}{view === 'sessions' && <select aria-label="Trạng thái đặt chỗ" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Tất cả trạng thái</option>{reservationStatuses.map(s => <option value={s} key={s}>{labels[s]}</option>)}</select>}</div>;
  return <div className={styles.shell}>
    {menu && <button className={styles.overlay} aria-label="Đóng menu" onClick={() => setMenu(false)} />}
    <aside className={`${styles.sidebar} ${menu ? styles.sidebarOpen : ''}`}><button className={styles.closeMenu} aria-label="Đóng điều hướng" onClick={() => setMenu(false)}><X size={18} /></button><Link className={styles.brand} href="/partner/dashboard"><span className={styles.brandIdentity}><img src="/logo.png" alt="EZ-Space" className={styles.brandMark} /><span className={styles.brandText}><b>EZ-Space</b><small>PARTNER PORTAL</small></span></span><span className={styles.brandBadge}>Partner</span></Link><nav aria-label="Điều hướng Partner">{navigation.map(({ href, view: key, label, icon: Icon }) => <Link key={key} href={href} aria-current={key === view ? 'page' : undefined} onClick={() => setMenu(false)}><Icon size={17} />{label}</Link>)}</nav><div className={styles.bottom}><Link className={styles.settingsLink} href="/partner/settings" aria-current={view === 'settings' ? 'page' : undefined}><Settings size={17} />Cài đặt</Link><div className={styles.account}><span className={styles.avatar}>{user.full_name.split(' ').map(n => n[0]).slice(-2).join('')}</span><span><b>{user.full_name}</b><small>Quản lý bãi</small></span></div><button type="button" className={styles.signOutButton} onClick={signOut}><LogOut size={15} /><span>Đăng xuất</span></button></div></aside>
    <div className={styles.workspace}><header className={styles.header}><button className={styles.mobileMenu} aria-label="Mở điều hướng" onClick={() => setMenu(true)}><Menu size={22} /></button><label><MapPin size={20} /><span><small>BÃI XE ĐANG XEM</small><select aria-label="Chọn bãi quản lý" value={selectedId} onChange={e => { select(e.target.value); setError(''); }}>{lots.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></span></label></header>
      <main className={styles.main}>
        {syncError && <div className={styles.notice} role="alert">
          <Info size={16} />
          <span><b>Chưa thể cập nhật:</b> {syncError} Dữ liệu đang hiển thị được tải lúc {dateTime(syncedAt)}.</span>
          <button disabled={busy} onClick={() => void refresh().catch(() => {})}><RefreshCw size={12} style={{ display: 'inline' }} /> Thử lại</button>
        </div>}
        <div className={styles.heading}><div><h1>{title}</h1><p>{descriptions[view]}</p></div>{actions}</div>
        {error && !cancelId && <p className={styles.error} role="alert">{error}</p>}
        {view === 'dashboard' && <>
          <div className={styles.cards}><Card label="Sức chứa khai báo" value={lot?.capacity ?? 0} detail={`${stats.registered} ô đã tạo trong dữ liệu`} /><Card label="Ô trống đang khai thác" value={stats.available} detail={`${stats.active} ô đang khai thác`} /><Card label="Phiên đang đỗ" value={activeSessions} detail={stats.occupied === activeSessions ? 'Xe đã xác nhận vào bãi, chưa ra' : `Sơ đồ đang báo ${stats.occupied} ô có xe — xem cảnh báo bên dưới`} /><Card label="Tiền thu thành công (tất cả thời gian)" value={money(money_.receipts)} detail={`${money_.counted.length} giao dịch thu · Admin ${commissionRate}%: ${money(money_.adminFee)} · Partner nhận: ${money(money_.partnerRevenue)}`} /></div>
          {!!warnings.length && <div className={styles.warning}><b>Cần kiểm tra trạng thái dữ liệu</b><ul>{warnings.map(w => <li key={w}>{w}</li>)}</ul><span>Cần đối chiếu đặt chỗ và ô đỗ trước khi xử lý; hệ thống không tự sửa các trạng thái mâu thuẫn.</span></div>}
          <div className={styles.twoColumns}><section className={styles.panel}><div className={styles.panelHead}><div><h2>Tình trạng các ô đã khai báo</h2><small>Sức chứa và số ô thực tế được hiển thị riêng</small></div><Link href="/partner/layout" className={styles.secondary}>Xem sơ đồ <ChevronRight size={12} /></Link></div><div className={styles.bar}>{[[stats.available, '#34d399'], [stats.holding, '#fbbf24'], [stats.occupied, '#fb7185'], [stats.unavailable, '#cbd5e1']].map(([count, color]) => <span key={String(color)} style={{ width: `${Number(count) / Math.max(1, stats.registered) * 100}%`, background: String(color) }} />)}</div><div className={styles.legend}>{slotStatuses.map(s => <Badge key={s} value={s} text={`${labels[s]} · ${s === 'available' ? stats.available : s === 'holding' ? stats.holding : s === 'occupied' ? stats.occupied : stats.unavailable}`} />)}</div><p className={styles.note} style={{ marginTop: 18 }}>Chưa khai báo tọa độ: {Math.max(0, (lot?.capacity ?? 0) - stats.registered)} chỗ trong sức chứa. Số này không được cộng vào số ô trống có thể chọn.</p></section><section className={styles.panel}><h2>Đặt chỗ theo trạng thái</h2><dl className={styles.definition}>{reservationStatuses.map(s => <div key={s}><dt>{labels[s]}</dt><dd>{stats.reservations.filter(r => r.status === s).length}</dd></div>)}</dl></section></div>
          <section className={styles.panel}><div className={styles.panelHead}><div><h2>Các giao dịch tạo nên tiền thu</h2><small>Tất cả thời gian · tiền cọc và thanh toán cuối thành công · phí Admin {commissionRate}% làm tròn theo từng giao dịch{money_.refunds ? ` · hoàn tiền ${money(money_.refunds)} tính riêng` : ''}</small></div><Link className={styles.secondary} href="/partner/revenue">Báo cáo doanh thu</Link></div><Table name="Giao dịch được tính" headers={['Giao dịch', 'Đặt chỗ', 'Loại', 'Cổng thanh toán', 'Thời gian', 'Số tiền', `Phí Admin ${commissionRate}%`, 'Partner nhận']} rows={money_.counted.map(p => { const fee = Math.round(p.amount * commissionRate) / 100; return { id: p.id, cells: [<button onClick={() => inspect('payments', p.id)}>#{p.id}</button>, `EZ-${p.reservation_id}`, labels[p.payment_type], p.provider.toUpperCase(), dateTime(p.paid_at ?? p.created_at), money(p.amount), money(fee), money(p.amount - fee)] }; })} /></section>
          <section className={styles.panel}><div className={styles.panelHead}><h2>Đặt chỗ gần đây</h2><Link className={styles.secondary} href="/partner/sessions">Xem tất cả</Link></div><ReservationsTable rows={newestFirst(stats.reservations).slice(0, 10)} /></section>
        </>}
        {view === 'lots' && <>
          <div className={styles.cards}>{lotStatuses.map(s => <Card key={s} label={s === 'pending' ? 'Chờ duyệt' : labels[s]} value={lots.filter(l => l.status === s).length} detail="Trong các bãi được phân công" />)}</div>{search('Tìm tên bãi hoặc địa chỉ…')}
          <div className={styles.lotGrid}>{lots.filter(l => (filter === 'all' || l.status === filter) && matches(query, [l.name, l.address])).map(l => <LotCard key={l.id} lot={l} db={db} onEdit={() => setEditor({ kind: 'lot', id: l.id })} onToggle={() => update(() => mutate(`/lots/${l.id}/status`, { expected_updated_at: l.updated_at }, 'PATCH'))} onInspect={() => inspect('parking_lots', l.id)} />)}</div>{!lots.some(l => (filter === 'all' || l.status === filter) && matches(query, [l.name, l.address])) && <Empty />}
        </>}
        {view === 'layout' && <>
          <div className={styles.cards}><Card label="Tổng số chỗ đỗ" value={lot?.capacity ?? 0} detail="Theo thông tin bãi đã khai báo" /><Card label="Ô đã khai báo" value={stats.registered} detail="Mỗi ô có ID, mã và tọa độ riêng" /><Card label="Ô đang khai thác" value={stats.active} detail="Ô đang mở cho khách đặt" /><Card label="Ô trống" value={stats.available} detail="Chỉ tính ô đang khai thác" /></div>
          <section className={styles.panel}><div className={styles.panelHead}><div><h2>Sơ đồ hàng / cột</h2><small>Tọa độ gốc bắt đầu từ 0; không chia tầng hoặc đặt cổng trong dữ liệu này</small></div></div><div className={styles.gridCanvas}><div className={styles.grid} style={{ gridTemplateColumns: `repeat(${Math.max(1, ...db.slots.filter(s => s.parking_lot_id === selectedId).map(s => s.col_index + 1))},88px)` }}>{db.slots.filter(s => s.parking_lot_id === selectedId).map(s => <button key={s.id} className={styles.slot} data-state={s.is_active ? s.status : 'unavailable'} style={{ gridRow: s.row_index + 1, gridColumn: s.col_index + 1 }} aria-label={`Ô ${s.code}: ${labels[s.status]}, hàng ${s.row_index}, cột ${s.col_index}`} onClick={() => inspect('slots', s.id)}><b>{s.code}</b><Car size={17} /><small>{labels[s.slot_type]}</small></button>)}</div>{!stats.registered && <Empty>Chưa có ô đỗ. Thêm ô để khai báo mã và tọa độ.</Empty>}</div><div className={styles.legend}>{slotStatuses.map(s => <Badge value={s} key={s} />)}</div></section>
          <section className={styles.panel}>
            <h2>Danh sách ô đỗ</h2>
            {search('Tìm mã ô hoặc loại ô…')}
            <Table name="Ô đỗ" headers={['Mã ô', 'Hàng', 'Cột', 'Loại ô', 'Trạng thái', 'Khai thác', 'Thao tác']} rows={db.slots
              .filter(s => s.parking_lot_id === selectedId && matches(query, [s.code, labels[s.slot_type]]))
              .map(s => {
                const blocked = deleteBlock(s);
                return { id: s.id, cells: [<b>{s.code}</b>, s.row_index, s.col_index, labels[s.slot_type], <Badge value={s.status} />, s.is_active ? 'Có' : 'Không',
                  <div className={styles.slotActions}>
                    <button onClick={() => setEditor({ kind: 'slot', id: s.id })} disabled={slotInUse(s)}>Chỉnh sửa</button>
                    <button className={styles.slotDelete} onClick={() => prepareSlotDelete(s)} disabled={busy || !!blocked} aria-label={'Xóa ô ' + s.code} title={blocked || undefined}>Xóa ô</button>
                  </div>,
                ] };
              })} />
          </section>
        </>}
        {view === 'pricing' && <section className={styles.panel}><div className={styles.panelHead}><div><h2>Giá theo bãi</h2><small>Giá áp dụng chung cho bãi. Ứng dụng khách đọc trực tiếp bảng giá này nên thay đổi có hiệu lực ngay cho đặt chỗ mới.</small></div></div><Table name="Quy tắc giá" headers={['Quy tắc', 'Khung giờ', 'Giá / giờ', 'Phụ thu', 'Hiệu lực', 'Thao tác']} rows={db.pricing_rules.filter(p => p.parking_lot_id === selectedId).map(p => ({ id: p.id, cells: [<><b>{p.name ?? 'Không đặt tên'}</b><small>#{p.id}</small></>, `${p.start_time ?? '—'} → ${p.end_time ?? '—'}`, money(p.hourly_rate), money(p.surcharge), `${p.effective_from ?? 'Không giới hạn'} → ${p.effective_to ?? 'Không giới hạn'}`, <button onClick={() => setEditor({ kind: 'pricing', id: p.id })}>Chỉnh sửa</button>] }))} /></section>}
        {view === 'sessions' && <>
          <div className={styles.toolbar}><button className={tab === 'reservations' ? styles.primary : styles.secondary} onClick={() => { setTab('reservations'); setFilter('all'); }}>Đặt chỗ ({stats.reservations.length})</button><button className={tab === 'parking_sessions' ? styles.primary : styles.secondary} onClick={() => { setTab('parking_sessions'); setFilter('all'); }}>Phiên đỗ ({stats.sessions.length})</button></div>
          <section className={styles.panel}>{tab === 'reservations' ? <>{search('Tìm mã đặt chỗ, tên khách, biển số hoặc mã ô…')}<ReservationsTable rows={filteredReservations} /></> : <Table name="Phiên đỗ" headers={['Phiên / đặt chỗ', 'Check-in thực tế', 'Check-out thực tế', 'Nhân viên vào / ra', 'Tổng tiền', 'Trạng thái']} rows={newestFirst(stats.sessions).map(s => ({ id: s.id, cells: [<button onClick={() => inspect('parking_sessions', s.id)}>Phiên #{s.id} · Đơn #{s.reservation_id}</button>, dateTime(s.check_in_at), dateTime(s.check_out_at), `${db.users.find(u => u.id === s.checked_in_by)?.full_name ?? '—'} / ${db.users.find(u => u.id === s.checked_out_by)?.full_name ?? '—'}`, s.final_amount === null ? 'Chưa quyết toán' : money(s.final_amount), <Badge value={s.status} />] }))} />}</section>
        </>}
        {view === 'kiosk' && <>
          <SqlKiosk />
          <div className={styles.notice}><ShieldCheck size={17} /><span>Vé được kiểm tra trực tiếp với hệ thống: chỉ vé đã cọc mới được vào bãi (từ 20 phút trước giờ đặt), chỉ vé đang đỗ mới được ra bãi. Khi ra bãi, tiền đỗ tính theo số giờ đã đặt cộng phạt quá giờ mỗi mốc 5 phút; phần thu thêm được tự động ghi nhận vào doanh thu.</span></div>
        </>}
        {view === 'revenue' && <SqlRevenue onInspect={id => inspect('payments', id)} />}
        {view === 'audit' && <>
          <div className={styles.toolbar}>{[['reservations', 'Nhật ký hệ thống'], ['manager_history', 'Lịch sử quản lý']].map(([key, text]) => <button key={key} className={tab === key ? styles.primary : styles.secondary} onClick={() => { setTab(key); setFilter('all'); }}>{text}</button>)}</div>
          <AuditSection query={query} onQuery={setQuery} tab={tab} inspect={inspect} />
        </>}
        {view === 'settings' && <>
          <section className={styles.panel}><div className={styles.profileHero}><span className={styles.avatar}>{user.full_name.split(' ').map(n => n[0]).slice(-2).join('')}</span><div><h2>{user.full_name}</h2><p>{user.email} · {user.phone ?? 'Chưa có số điện thoại'}</p></div></div><dl className={styles.definition}><div><dt>Vai trò</dt><dd>{labels[user.role]}</dd></div><div><dt>Trạng thái</dt><dd><Badge value={user.status} /></dd></div><div><dt>Ngày tạo</dt><dd>{dateTime(user.created_at)}</dd></div></dl><div className={styles.actions}><button className={styles.primary} onClick={() => setEditor({ kind: 'profile' })}><Pencil size={14} />Chỉnh sửa hồ sơ</button></div></section>
          <div className={styles.twoColumns}><section className={styles.panel}><h2>Bãi được phân công</h2><dl className={styles.definition}>{lots.map(l => <div key={l.id}><dt>{l.name}</dt><dd><Badge value={l.status} /><small> · {l.capacity} chỗ</small></dd></div>)}</dl></section><section className={styles.panel}><h2>Bảo mật tài khoản</h2><p className={styles.note} style={{ marginTop: 16 }}>Chức năng đổi mật khẩu chưa được tích hợp trong Partner. Sử dụng quy trình khôi phục tài khoản của hệ thống khi cần.</p><p className={styles.note} style={{ marginTop: 12 }}>Xác thực hai bước và quản lý phiên thiết bị chưa được hỗ trợ.</p><button className={styles.secondary} disabled style={{ marginTop: 18 }}>Đổi mật khẩu — chưa kết nối</button></section></div>
        </>}
      </main>
    </div>
    <PartnerDialog title={editor ? editor.kind === 'lot' ? editor.id ? 'Chỉnh sửa bãi đỗ' : 'Đăng ký bãi đỗ' : editor.kind === 'slot' ? 'Cấu hình ô đỗ' : editor.kind === 'pricing' ? 'Quy tắc giá' : 'Thông tin tài khoản' : ''} open={!!editor} onClose={() => setEditor(null)}>{editor && <SqlForm key={`${editor.kind}-${editor.id ?? 'new'}`} editor={editor} onClose={() => setEditor(null)} />}</PartnerDialog>
    <PartnerDialog title={detail?.table === 'parking_lots' ? 'Vị trí còn trống trong bãi' : detail ? ('Chi tiết ' + (tableNames[detail.table] ?? 'bản ghi') + ' #' + detail.id) : ''} open={!!detail} onClose={() => setDetail(null)} side={detail?.table !== 'parking_lots'}>
      {detail && detailRow && (detail.table === 'parking_lots' ? <SqlLotAvailability key={detail.id} lot={detailRow as ParkingLot} db={db} /> : <DetailView table={detail.table} row={detailRow} />)}
      {inspectedSlot && <div className={styles.actions}>
        {inspectedDeleteBlock && <p className={styles.note}>{inspectedDeleteBlock}</p>}
        <button type="button" className={styles.danger} disabled={busy || !!inspectedDeleteBlock} onClick={() => prepareSlotDelete(inspectedSlot)}>Xóa ô</button>
      </div>}
    </PartnerDialog>
    <PartnerDialog title={slotToDelete ? 'Xóa ô ' + slotToDelete.code : 'Xóa ô đỗ'} open={!!slotToDelete} onClose={() => setSlotToDelete(null)}>
      {slotToDelete && <form className={styles.form} onSubmit={async e => {
        e.preventDefault();
        setSlotDeleteError('');
        try {
          await mutate('/slots/' + slotToDelete.id, { parking_lot_id: slotToDelete.parking_lot_id, expected_updated_at: slotToDelete.updated_at }, 'DELETE');
          setSlotToDelete(null);
        } catch (cause) {
          setSlotDeleteError(cause instanceof Error ? cause.message : 'Không thể xóa ô đỗ.');
        }
      }}>
        <p>Bạn muốn xóa ô <strong>{slotToDelete.code}</strong> tại {lots.find(l => l.id === slotToDelete.parking_lot_id)?.name}? Thao tác này không thể hoàn tác.</p>
        {slotDeleteError && <p className={styles.error} role="alert">{slotDeleteError}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => setSlotToDelete(null)} autoFocus>Hủy</button>
          <button type="submit" className={styles.danger} disabled={busy}>{busy ? 'Đang xóa…' : 'Xác nhận xóa'}</button>
        </div>
      </form>}
    </PartnerDialog>
    <PartnerDialog title={`Hủy giữ chỗ #${cancelId ?? ''}`} open={!!cancelId} onClose={() => { setCancelId(null); setError(''); }}><form className={styles.form} onSubmit={async e => { e.preventDefault(); try { await mutate(`/reservations/${cancelId}/cancel`, { reason }); setCancelId(null); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể hủy.'); } }}><p className={styles.note}>Chỉ áp dụng cho đặt chỗ đang giữ, chưa cọc. Không tự hoàn tiền hoặc sửa giao dịch thanh toán.</p><Field label="Lý do hủy"><textarea required maxLength={255} value={reason} onChange={e => setReason(e.target.value)} /></Field>{error && <p className={styles.error} role="alert">{error}</p>}<button className={styles.danger} type="submit" disabled={busy}>{busy ? 'Đang hủy…' : 'Xác nhận hủy giữ chỗ'}</button></form></PartnerDialog>
  </div>;
}

function LotCard({ lot, db, onEdit, onToggle, onInspect }: { lot: ParkingLot; db: PartnerData; onEdit: () => void; onToggle: () => void; onInspect: () => void }) {
  const availability = getLotAvailability(db.slots, lot.id);
  return <article className={styles.lotCard}><div className={styles.lotCover}><Building2 /></div><div className={styles.lotBody}><Badge value={lot.status} text={lot.status === 'pending' ? 'Chờ Admin duyệt' : undefined} /><h2><button className={styles.lotName} onClick={onInspect} aria-label={`Xem ô trống tại ${lot.name}`}>{lot.name}</button></h2><p><MapPin size={12} style={{ display: 'inline' }} /> {lot.address}</p><div className={styles.lotMeta}><b>{lot.capacity} chỗ khai báo</b><span>{availability.registered} ô đã tạo</span></div><div className={styles.legend}>{db.parking_lot_vehicle_types.filter(v => v.parking_lot_id === lot.id).map(v => <Badge value={v.vehicle_type} key={v.id} />)}</div><p className={styles.lotAvailable}>{availability.available.length} vị trí còn trống</p><div className={styles.actions}><button className={styles.secondary} onClick={onInspect}>Xem ô trống</button><button className={styles.secondary} onClick={onEdit}>Chỉnh sửa</button>{['active', 'inactive'].includes(lot.status) && <button className={styles.primary} onClick={onToggle}>{lot.status === 'active' ? 'Tạm ngưng' : 'Mở lại'}</button>}</div></div></article>;
}
function DetailView({ table, row }: { table: keyof PartnerData; row: object }) {
  return <div><p className={styles.note}>Bản ghi được tải từ hệ thống. Các trường dữ liệu bên dưới dùng để đối chiếu chi tiết.</p><dl className={styles.definition}>{Object.entries(row).filter(([key]) => key !== 'token_hash').map(([key, value]) => <div key={key}><dt><code>{key}</code></dt><dd>{value === null ? 'NULL' : typeof value === 'object' ? <pre className={styles.json}>{JSON.stringify(value, null, 2)}</pre> : String(value)}</dd></div>)}</dl>{table === 'qr_tickets' && <p className={styles.note}>Không hiển thị token_hash.</p>}</div>;
}
function AuditSection({ query, onQuery, tab, inspect }: { query: string; onQuery: (s: string) => void; tab: string; inspect: (table: keyof PartnerData, id: string) => void }) {
  const { db, selectedId } = useSqlWorkspace();
  const logs = newestFirst(db.audit_logs.filter(l => (l.parking_lot_id === selectedId || l.parking_lot_id === null) && matches(query, [l.action, actionLabel(l.action), l.note, entityLabel(l.entity_type), l.entity_id])));
  const history = newestFirst(db.manager_history.filter(l => l.parking_lot_id === selectedId && matches(query, [l.action_type, l.note, actionLabel(l.action_type)])));
  return <section className={styles.panel}><div className={styles.panelHead}><h2>{tab === 'manager_history' ? 'Lịch sử quản lý' : 'Nhật ký hệ thống'}</h2><button className={styles.secondary} onClick={() => download('partner-audit.csv', csv([['Mã', 'Người thực hiện', 'Thao tác', 'Đối tượng', 'Mã đối tượng', 'Ghi chú', 'Thời gian'], ...logs.map(l => [l.id, db.users.find(u => u.id === l.user_id)?.full_name ?? l.user_id, actionLabel(l.action), entityLabel(l.entity_type), l.entity_id, l.note, dateTime(l.created_at)])]))}><Download size={14} />Xuất nhật ký CSV</button></div><div className={styles.toolbar}><Search size={17} /><input type="search" aria-label="Tìm thao tác hoặc lý do" placeholder="Tìm thao tác hoặc lý do…" value={query} onChange={e => onQuery(e.target.value)} /></div>{tab === 'manager_history' ? <Table name="Lịch sử quản lý" headers={['Thời gian', 'Quản lý', 'Loại thao tác', 'Ghi chú', 'Thao tác']} rows={history.map(l => ({ id: l.id, cells: [dateTime(l.created_at), db.users.find(u => u.id === l.manager_id)?.full_name ?? '—', actionLabel(l.action_type), l.note ?? '—', <button onClick={() => inspect('manager_history', l.id)}>Trước / sau</button>] }))} /> : <Table name="Nhật ký hệ thống" headers={['Thời gian', 'Người thực hiện', 'Thao tác', 'Đối tượng', 'Ghi chú', 'Chi tiết']} rows={logs.map(l => ({ id: l.id, cells: [dateTime(l.created_at), db.users.find(u => u.id === l.user_id)?.full_name ?? 'Hệ thống', actionLabel(l.action), `${entityLabel(l.entity_type)} #${l.entity_id ?? '—'}`, l.note, <button onClick={() => inspect('audit_logs', l.id)}>Chi tiết</button>] }))} />}<p className={styles.note}>Nhật ký được lấy từ dữ liệu hệ thống và các thao tác đã lưu của quản lý bãi.</p></section>;
}
