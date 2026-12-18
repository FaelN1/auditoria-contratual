import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const USERS = [
  { email: 'ana@sudeste.local', name: 'Ana (Auditora Sudeste)', role: 'AUDITOR', regions: ['SUDESTE'] },
  { email: 'bruno@sul.local', name: 'Bruno (Auditor Sul)', role: 'AUDITOR', regions: ['SUL'] },
  { email: 'gestor@corp.local', name: 'Gestora de Contratos', role: 'MANAGER', regions: ['SUDESTE', 'SUL'] },
  { email: 'admin@corp.local', name: 'Administrador', role: 'ADMIN', regions: ['SUDESTE', 'SUL'] },
];

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash('senha123', 10);
  for (const u of USERS) {
    await prisma.user.upsert({ where: { email: u.email }, update: { ...u }, create: { ...u, passwordHash } });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
