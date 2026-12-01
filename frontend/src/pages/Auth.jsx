import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { login, register, clearError } from '../features/auth/authSlice.js';
import { Logo } from '../layouts/AppLayout.jsx';
import { Alert, Spinner } from '../components/ui.jsx';

function Shell({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-8"><Logo /></div>
      <div className="card card-pad w-full max-w-sm sm:p-7">
        <h1 className="h-display text-2xl font-bold text-white">{title}</h1>
        <p className="mb-6 mt-1 text-sm text-slate-400">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

export function Login() {
  const dispatch = useDispatch(); const nav = useNavigate(); const loc = useLocation();
  const { status, error } = useSelector((s) => s.auth);
  const [f, setF] = useState({ username: '', password: '' });
  useEffect(() => () => { dispatch(clearError()); }, [dispatch]);
  const submit = async (e) => {
    e.preventDefault();
    const r = await dispatch(login(f));
    if (r.meta.requestStatus === 'fulfilled') nav(loc.state?.from || '/dashboard', { replace: true });
  };
  return (
    <Shell title="Welcome back" subtitle="Log in to continue your auctions.">
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div><label className="label" htmlFor="u">Username</label><input id="u" className="input" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required /></div>
        <div><label className="label" htmlFor="p">Password</label><input id="p" type="password" className="input" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></div>
        <button className="btn-primary w-full" disabled={status === 'loading'}>{status === 'loading' && <Spinner />} Log in</button>
        <p className="text-center text-sm text-slate-400">New here? <Link to="/register" className="font-semibold text-gold-300 hover:underline">Create an account</Link></p>
      </form>
    </Shell>
  );
}

export function Register() {
  const dispatch = useDispatch(); const nav = useNavigate();
  const { status, error } = useSelector((s) => s.auth);
  const [f, setF] = useState({ username: '', password: '', confirmPassword: '' });
  const [local, setLocal] = useState(null);
  useEffect(() => () => { dispatch(clearError()); }, [dispatch]);
  const submit = async (e) => {
    e.preventDefault(); setLocal(null);
    if (!/^[a-zA-Z0-9_.]{3,24}$/.test(f.username)) return setLocal('Username must be 3–24 characters: letters, numbers, underscore or dot.');
    if (f.password.length < 8) return setLocal('Password must be at least 8 characters.');
    if (f.password !== f.confirmPassword) return setLocal('Passwords do not match.');
    const r = await dispatch(register(f));
    if (r.meta.requestStatus === 'fulfilled') nav('/new', { replace: true });
  };
  return (
    <Shell title="Create your account" subtitle="Just a username and password – that's it.">
      <form onSubmit={submit} className="space-y-4">
        {(local || error) && <Alert>{local || error}</Alert>}
        <div><label className="label" htmlFor="ru">Username</label><input id="ru" className="input" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required /></div>
        <div><label className="label" htmlFor="rp">Password</label><input id="rp" type="password" className="input" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></div>
        <div><label className="label" htmlFor="rc">Confirm password</label><input id="rc" type="password" className="input" autoComplete="new-password" value={f.confirmPassword} onChange={(e) => setF({ ...f, confirmPassword: e.target.value })} required /></div>
        <button className="btn-primary w-full" disabled={status === 'loading'}>{status === 'loading' && <Spinner />} Create account</button>
        <p className="text-center text-sm text-slate-400">Already registered? <Link to="/login" className="font-semibold text-gold-300 hover:underline">Log in</Link></p>
      </form>
    </Shell>
  );
}
