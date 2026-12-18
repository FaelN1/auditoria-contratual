import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, Role } from './auth-user';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, password: string): Promise<{ accessToken: string; user: AuthUser }> {
    const u = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!u || !(await bcrypt.compare(password, u.passwordHash))) throw new UnauthorizedException('Credenciais inválidas');
    const user: AuthUser = { id: u.id, email: u.email, name: u.name, role: u.role as Role, regions: u.regions };
    const accessToken = this.jwt.sign({ sub: u.id, email: u.email, name: u.name, role: u.role, regions: u.regions });
    return { accessToken, user };
  }
}
