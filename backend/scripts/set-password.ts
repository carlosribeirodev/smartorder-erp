import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/auth/password.util';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const password = process.argv[3];

  if (!email || !password) {
    console.error('Uso: npm run auth:set-password -- <email> <nova_senha>');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Erro: a senha deve ter no mínimo 8 caracteres.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      console.error(`Usuário "${email}" não encontrado.`);
      process.exit(1);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(password),
        mustChangePassword: false,
      },
    });
    console.log(`Senha atualizada com sucesso para ${user.name} <${user.email}>.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
