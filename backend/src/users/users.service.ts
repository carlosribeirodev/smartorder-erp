import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers() {
    const users = await this.prisma.user.findMany({
      orderBy: { name: 'asc' },
    });
    return users.map(({ passwordHash: _ignored, ...safe }: any) => safe);
  }

  async listCustomers() {
    return this.prisma.customer.findMany({
      orderBy: { name: 'asc' },
    });
  }
}
