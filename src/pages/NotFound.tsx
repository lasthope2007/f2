import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';
import { Button, Card } from '../components/ui';

export default function NotFound() {
  return (
    <Card className="mx-auto max-w-md p-8 text-center">
      <p className="text-5xl font-bold text-brand-700">۴۰۴</p>
      <h1 className="mt-3 text-lg font-semibold text-slate-800 dark:text-slate-100">صفحه مورد نظر پیدا نشد</h1>
      <p className="mt-2 text-sm text-slate-500">نشانی وارد شده وجود ندارد یا جابه‌جا شده است.</p>
      <Link to="/" className="mt-5 inline-block">
        <Button>
          <Home size={16} aria-hidden />
          بازگشت به داشبورد
        </Button>
      </Link>
    </Card>
  );
}
