"use client";

import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-api';
import styles from './sql-auth.module.css';

export default function PartnerSignIn({ onLogin, message }: { onLogin: (token: string) => void; message: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  return <main className={styles.page}><section className={styles.card}>
    <div className={styles.brand}><img src="/logo.png" alt="EZ-Space" className={styles.brandLogo} /><b>EZ-Space</b></div>
    <div className={styles.icon}><LockKeyhole size={26} /></div>
    <h1>Đăng nhập Quản trị &amp; Đối tác</h1>
    <form onSubmit={async event => {
      event.preventDefault(); setError(''); setBusy(true);
      const form = new FormData(event.currentTarget);
      try {
        const data = await partnerRequest<{ token: string; user: { role: string } }>('/auth/login', null, 'POST', { email: String(form.get('account') ?? '').trim(), password: String(form.get('password') ?? '') });
        if (data.user.role === 'admin') {
          const adminUrl = new URL('/admin/dashboard', process.env.NEXT_PUBLIC_ADMIN_ORIGIN || 'http://localhost:3002');
          adminUrl.searchParams.set('token', data.token);
          window.location.href = adminUrl.href;
          return;
        }
        if (data.user.role !== 'manager') {
          throw new Error('Tài khoản khách hàng không có quyền truy cập trang quản lý.');
        }
        onLogin(data.token);
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể đăng nhập.'); }
      finally { setBusy(false); }
    }}>
      <label>Email hoặc số điện thoại<input name="account" autoComplete="username" required placeholder="Email / số điện thoại của bạn" /></label>
      <label>Mật khẩu<span className={styles.passwordWrap}><input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required placeholder="Nhập mật khẩu" /><button type="button" className={styles.passwordToggle} onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
      {(error || message) && <p className={styles.error} role="alert">{error || message}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
    </form>
  </section></main>;
}
