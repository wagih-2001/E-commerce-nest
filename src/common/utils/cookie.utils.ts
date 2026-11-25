import { CookieOptions } from 'express';

export const REFRESH_COOKIE_NAME = 'refreshToken';
export const REFRESH_COOKIE_PATH = '/auth';

export const getRefreshCookieOptions = (): CookieOptions => {
  const sameSite = process.env.COOKIE_SAME_SITE === 'none' ? 'none' : 'lax';

  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
    sameSite,
    path: REFRESH_COOKIE_PATH,
  };
};
