import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { AuthenticatedUser, CurrentUser, Public } from './auth.decorators';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto } from './dto/auth.dto';
import { SESSION_COOKIE_NAME } from './token.util';

/**
 * Resolve opções consistentes de cookie para login e logout (B-02).
 * Avalia todas as origens configuradas em CORS_ORIGIN (separadas por vírgula).
 */
export function buildSessionCookieOptions(
  env: Record<string, string | undefined> = process.env,
): CookieOptions {
  let isSecure = false;
  if (env.COOKIE_SECURE === 'true') {
    isSecure = true;
  } else if (env.COOKIE_SECURE === 'false') {
    isSecure = false;
  } else if (env.CORS_ORIGIN) {
    const origins = env.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    isSecure = origins.length > 0 && origins.some((o) => o.startsWith('https://'));
  }

  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('directory')
  getDirectory() {
    return this.authService.getPublicDirectory();
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(dto.email, dto.password);
    const cookieOpts = buildSessionCookieOptions();
    res.cookie(SESSION_COOKIE_NAME, result.accessToken, {
      ...cookieOpts,
      maxAge: 12 * 60 * 60 * 1000,
    });
    return result;
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE_NAME, buildSessionCookieOptions());
    return { loggedOut: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  @Post('change-password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }
}
