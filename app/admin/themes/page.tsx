import type { Metadata } from 'next';
import AdminThemes from '@ui/admin/themes/AdminThemes';

export const metadata: Metadata = { title: 'Themes' };

export default function AdminThemesPage() {
  return <AdminThemes />;
}
