'use client';

import { type FormEvent, useState } from 'react';
import { api } from '@/lib/api';

interface LoginApiResponse {
  ok: boolean;
  role: 'admin' | 'manager';
  token?: string;
  user?: string;
  email?: string;
  csrf?: string;
}

interface AdminSignInProps {
  onAdminSuccess: (name: string, email: string, csrf?: string) => void;
  initialMessage?: string;
}

const PARTNER_ORIGIN =
  process.env.NEXT_PUBLIC_PARTNER_ORIGIN || 'http://localhost:3001';

export function AdminSignIn({ onAdminSuccess, initialMessage = '' }: AdminSignInProps) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(ev.currentTarget);
    const email = String(form.get('account') ?? '').trim();
    const password = String(form.get('password') ?? '');
    try {
      const res = await api<LoginApiResponse>('login', 'POST', { email, password });
      if (res.role === 'manager' && res.token) {
        const partnerUrl = new URL('/partner/dashboard', PARTNER_ORIGIN);
        partnerUrl.searchParams.set('token', res.token);
        window.location.href = partnerUrl.href;
        return;
      }
      onAdminSuccess(res.user || '', res.email || '', res.csrf);
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập.');
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_top,#dbeafe,#f6f9fe_70%)] px-4 py-7 text-[#172f50]">
      <section className="w-full max-w-[440px] rounded-[20px] border border-[#e0e9f6] bg-white p-6 shadow-[0_20px_70px_#17478b0d] sm:p-8">
        <div className="mb-8 flex items-center gap-[11px]">
          <img
            src="/logo.png"
            alt="EZ-Space"
            className="h-[43px] w-[43px] rounded-xl object-cover shadow-[0_3px_10px_rgba(37,99,235,0.18)]"
          />
          <b className="text-[21px] font-extrabold">EZ-Space</b>
        </div>
        <div className="mb-4 grid h-[50px] w-[50px] place-items-center rounded-[14px] bg-[#eff6ff] text-[#2563eb]">
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="16" r="1" />
            <rect x="3" y="10" width="18" height="12" rx="2" />
            <path d="M7 10V7a5 5 0 0 1 10 0v3" />
          </svg>
        </div>
        <h1 className="mb-6 text-[21px] font-extrabold tracking-[-0.5px] sm:text-[23px]">
          Đăng nhập Quản trị &amp; Đối tác
        </h1>
        <form onSubmit={ev => void handleSubmit(ev)} className="grid gap-[17px]">
          <label className="grid gap-2 text-xs font-semibold text-[#53627b]">
            Email hoặc số điện thoại
            <input
              name="account"
              autoComplete="username"
              required
              placeholder="Email / số điện thoại của bạn"
              className="w-full rounded-[9px] border border-[#d4dfed] bg-white p-3 text-[13px] text-[#172f50] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93c5fd]"
            />
          </label>
          <label className="grid gap-2 text-xs font-semibold text-[#53627b]">
            Mật khẩu
            <span className="relative flex items-center">
              <input
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Nhập mật khẩu"
                className="w-full rounded-[9px] border border-[#d4dfed] bg-white p-3 pr-11 text-[13px] text-[#172f50] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93c5fd]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute right-2 grid h-8 w-8 place-items-center rounded-md text-slate-500 transition hover:text-[#172f50]"
              >
                {showPassword ? (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                    <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                    <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                    <path d="m2 2 20 20" />
                  </svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </span>
          </label>
          {error || initialMessage ? (
            <p
              role="alert"
              className="rounded-lg border border-[#fecdd3] bg-[#fff1f2] p-3 text-xs leading-[1.7] text-[#b91c1c]"
            >
              {error || initialMessage}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="flex min-h-[44px] items-center justify-center rounded-[9px] bg-[#2563eb] text-[13px] font-bold text-white disabled:opacity-60"
          >
            <span>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</span>
          </button>
        </form>
      </section>
    </main>
  );
}

