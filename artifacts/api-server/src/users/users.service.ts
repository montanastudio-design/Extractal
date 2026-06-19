import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { UsersRepository } from './users.repository';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  NotFoundException,
  ConflictException,
} from '../common/exceptions/business.exception';

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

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

  async delete(id: string) {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('User', id);
    return this.usersRepository.delete(id);
  }
}
