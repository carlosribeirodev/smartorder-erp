import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from './auth.decorators';
import { hashPassword, verifyPassword } from './password.util';
import { signSessionToken } from './token.util';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async getPublicDirectory() {
    const users = await this.prisma.user.findMany({
      orderBy: { name: 'asc' },
    });
    return users
      .filter((u: any) => u.isActive !== false)
      .map((u: any) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        department: u.department,
      }));
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (!user || user.isActive === false) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
      });
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException({
        code: 'PASSWORD_NOT_CONFIGURED',
        message:
          'Conta migrada sem senha configurada. Defina a senha via script auth:set-password ou variável AUTH_BOOTSTRAP_PASSWORD.',
      });
    }

    if (!verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
      });
    }

    const accessToken = signSessionToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    const safeUser: AuthenticatedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      isActive: user.isActive ?? true,
      mustChangePassword: user.mustChangePassword ?? false,
    };

    return {
      accessToken,
      user: safeUser,
    };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Senha atual incorreta.',
      });
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException({
        code: 'PASSWORD_UNCHANGED',
        message: 'A nova senha deve ser diferente da senha atual.',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
      },
    });

    return {
      updated: true,
      message: 'Senha atualizada com sucesso.',
    };
  }
}
