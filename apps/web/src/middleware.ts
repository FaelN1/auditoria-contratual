import { NextRequest, NextResponse } from 'next/server';
import { TOKEN_COOKIE } from './lib/config';

export function middleware(req: NextRequest) {
  if (!req.cookies.get(TOKEN_COOKIE)) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!login|api|_next|favicon.ico).*)'] };
