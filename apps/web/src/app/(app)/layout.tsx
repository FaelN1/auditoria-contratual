import { AppShell } from '@/components/AppShell';
import { currentUser } from '@/lib/api';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return <AppShell user={user}>{children}</AppShell>;
}
