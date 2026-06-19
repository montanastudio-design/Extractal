import { Injectable } from '@nestjs/common';
import { RolesRepository } from './roles.repository';
import { CreateRoleDto } from './dto/create-role.dto';
import { NotFoundException, ConflictException } from '../common/exceptions/business.exception';

@Injectable()
export class RolesService {
  constructor(private readonly rolesRepository: RolesRepository) {}

  findAll() { return this.rolesRepository.findAll(); }

  async findById(id: string) {
    const role = await this.rolesRepository.findById(id);
    if (!role) throw new NotFoundException('Role', id);
    return role;
  }

  async create(dto: CreateRoleDto) {
    const existing = await this.rolesRepository.findByName(dto.name);
    if (existing) throw new ConflictException(`Role '${dto.name}' already exists`);
    return this.rolesRepository.create(dto);
  }

  async update(id: string, dto: Partial<CreateRoleDto>) {
    await this.findById(id);
    return this.rolesRepository.update(id, dto);
  }

  async delete(id: string) {
    await this.findById(id);
    return this.rolesRepository.delete(id);
  }

  async assignPermission(roleId: string, permissionId: string) {
    await this.findById(roleId);
    return this.rolesRepository.assignPermission(roleId, permissionId);
  }

  async revokePermission(roleId: string, permissionId: string) {
    return this.rolesRepository.revokePermission(roleId, permissionId);
  }
}
