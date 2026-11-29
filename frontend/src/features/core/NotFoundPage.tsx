import { Button } from '@/widgets/Button';

export function NotFoundPage() {
  return (
    <div className="grid place-items-center py-24 text-center">
      <div>
        <p className="text-6xl font-bold text-navy-800">404</p>
        <p className="text-ink-500 mt-2">The page you're looking for doesn't exist.</p>
        <Button className="mt-5" onClick={() => (window.location.href = '/')}>Back to Dashboard</Button>
      </div>
    </div>
  );
}
