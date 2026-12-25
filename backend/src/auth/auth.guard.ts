import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, IS_PUBLIC_KEY, ROLES_KEY } from './auth.decorators';
import { parseCookieHeader, SESSION_COOKIE_NAME, verifySessionToken } from './token.util';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const token = this.extractToken(req);
    if (!token) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Autenticação obrigatória. Faça login para acessar este recurso.',
      });
    }

    const payload = verifySessionToken(token);
    if (!payload) {
      throw new UnauthorizedException({
        code: 'INVALID_OR_EXPIRED_SESSION',
        message: 'Sessão inválida ou expirada. Faça login novamente.',
      });
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.isActive === false) {
      throw new UnauthorizedException({
        code: 'USER_INACTIVE_OR_NOT_FOUND',
        message: 'Usuário não encontrado ou inativo.',
      });
    }

    const safeUser: AuthenticatedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      isActive: user.isActive ?? true,
      mustChangePassword: user.mustChangePassword ?? false,
    };
    req.user = safeUser;

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(safeUser.role)) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_ALLOWED',
        message: `Perfil "${safeUser.role}" não possui permissão para esta operação. Perfis autorizados: ${requiredRoles.join(', ')}.`,
      });
    }

    return true;
  }

  private extractToken(req: any): string | null {
    const authHeader: string | undefined = req.headers?.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const cookies = parseCookieHeader(req.headers?.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      return cookies[SESSION_COOKIE_NAME];
    }
    return null;
  }
}
