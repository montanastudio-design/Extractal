import { Injectable } from '@nestjs/common';
import { PermissionsRepository } from './permissions.repository';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { NotFoundException, ConflictException } from '../common/exceptions/business.exception';

@Injectable()
export class PermissionsService {
  constructor(private readonly permissionsRepository: PermissionsRepository) {}

  findAll() { return this.permissionsRepository.findAll(); }

  async findById(id: string) {
    const perm = await this.permissionsRepository.findById(id);
    if (!perm) throw new NotFoundException('Permission', id);
    return perm;
  }

  async create(dto: CreatePermissionDto) {
    const existing = await this.permissionsRepository.findByName(dto.name);
    if (existing) throw new ConflictException(`Permission '${dto.name}' already exists`);
    return this.permissionsRepository.create(dto);
  }

  async delete(id: string) {
    await this.findById(id);
    return this.permissionsRepository.delete(id);
  }
}
