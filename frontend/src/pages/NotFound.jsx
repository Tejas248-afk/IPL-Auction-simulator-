import { Link } from 'react-router-dom';
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center text-center">
      <div className="h-display text-7xl font-bold text-gold-400">404</div>
      <p className="mt-2 text-slate-400">This page went unsold.</p>
      <Link to="/" className="btn-primary mt-6">Back to home</Link>
    </div>
  );
}
