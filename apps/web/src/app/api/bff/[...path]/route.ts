import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { API_URL, TOKEN_COOKIE } from '@/lib/config';

export const dynamic = 'force-dynamic';

async function proxy(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await params;
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return Response.json({ message: 'Sessão expirada' }, { status: 401 });

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const upstream = await fetch(`${API_URL}/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`, {
    method: req.method,
    headers: { 'content-type': req.headers.get('content-type') ?? 'application/json', authorization: `Bearer ${token}` },
    body: hasBody ? await req.text() : undefined,
    signal: req.signal,
    cache: 'no-store',
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}

export { proxy as GET, proxy as POST };
