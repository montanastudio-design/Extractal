import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { UsersRepository } from './users.repository';
import { PrismaService } from '../database/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  NotFoundException,
  ConflictException,
} from '../common/exceptions/business.exception';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly prisma: PrismaService,
  ) {}

  async findAll(params?: { page?: number; limit?: number; search?: string }) {
    return this.usersRepository.findAll(params);
  }

  async findById(id: string) {
    return this.usersRepository.findById(id);
  }

  async findByEmail(email: string) {
    return this.usersRepository.findByEmail(email);
  }

  async create(dto: CreateUserDto) {
    const existing = await this.usersRepository.findByEmail(dto.email);
    if (existing) throw new ConflictException('Email already in use');
    const hashedPassword = await bcrypt.hash(dto.password, 12);
    return this.usersRepository.create({ ...dto, password: hashedPassword });
  }

  async update(id: string, dto: UpdateUserDto) {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('User', id);
    if (dto.password) dto.password = await bcrypt.hash(dto.password, 12);
    return this.usersRepository.update(id, dto);
  }

  /**
   * Phase 6.7 — Soft-deactivate instead of physical delete.
   *
   * Physically deleting a user sets AuditLog.userId = NULL (via SetNull cascade),
   * permanently destroying actor traceability for every historical action that user
   * performed. Instead we set isActive = false, which:
   *   - Preserves all audit log entries with their userId intact
   *   - Revokes all active refresh tokens immediately (prevents further login)
   *   - Keeps the user record for historical attribution
   *
   * A deactivated user cannot log in because the auth service checks isActive.
   */
  async delete(id: string) {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('User', id);

    if (!user.isActive) {
      throw new ConflictException(`User '${user.email}' is already inactive`);
    }

    // Revoke all active sessions immediately
    await this.prisma.refreshToken.updateMany({
      where: { userId: id, isRevoked: false },
      data: { isRevoked: true },
    });

    return this.usersRepository.deactivate(id);
  }
}
