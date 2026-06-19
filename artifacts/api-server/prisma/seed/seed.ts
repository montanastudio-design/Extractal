import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding Gravity Zero database...');

  // Create default permissions
  const permissions = [
    { name: 'users:read', resource: 'users', action: 'read', description: 'Read user records' },
    { name: 'users:write', resource: 'users', action: 'write', description: 'Create/update users' },
    { name: 'users:delete', resource: 'users', action: 'delete', description: 'Delete users' },
    { name: 'roles:read', resource: 'roles', action: 'read', description: 'Read roles' },
    { name: 'roles:write', resource: 'roles', action: 'write', description: 'Create/update roles' },
    { name: 'roles:delete', resource: 'roles', action: 'delete', description: 'Delete roles' },
    { name: 'permissions:read', resource: 'permissions', action: 'read', description: 'Read permissions' },
    { name: 'permissions:write', resource: 'permissions', action: 'write', description: 'Manage permissions' },
    { name: 'system:read', resource: 'system', action: 'read', description: 'Read system info' },
  ];

  for (const perm of permissions) {
    await prisma.permission.upsert({
      where: { name: perm.name },
      update: {},
      create: perm,
    });
  }
  console.log(`✅ ${permissions.length} permissions created`);

  // Create default roles
  const superAdminRole = await prisma.role.upsert({
    where: { name: 'SUPER_ADMIN' },
    update: {},
    create: { name: 'SUPER_ADMIN', description: 'Full platform access' },
  });

  const adminRole = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    update: {},
    create: { name: 'ADMIN', description: 'Administrative access' },
  });

  await prisma.role.upsert({
    where: { name: 'MANAGER' },
    update: {},
    create: { name: 'MANAGER', description: 'Management access' },
  });

  await prisma.role.upsert({
    where: { name: 'STAFF' },
    update: {},
    create: { name: 'STAFF', description: 'Standard staff access' },
  });

  console.log('✅ 4 roles created');

  // Assign all permissions to SUPER_ADMIN
  const allPermissions = await prisma.permission.findMany();
  for (const perm of allPermissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: superAdminRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: superAdminRole.id, permissionId: perm.id },
    });
  }

  // Assign read permissions to ADMIN
  const readPermissions = allPermissions.filter((p) => p.action === 'read');
  for (const perm of readPermissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: adminRole.id, permissionId: perm.id },
    });
  }

  console.log('✅ Role permissions assigned');

  // Create super admin user
  const hashedPassword = await bcrypt.hash('GravityZero@2024!', 12);
  const superAdmin = await prisma.user.upsert({
    where: { email: 'admin@gravityzero.io' },
    update: {},
    create: {
      email: 'admin@gravityzero.io',
      password: hashedPassword,
      firstName: 'Super',
      lastName: 'Admin',
      isActive: true,
    },
  });

  // Assign SUPER_ADMIN role to super admin in unit "global"
  await prisma.userUnit.upsert({
    where: { userId_unitId_roleId: { userId: superAdmin.id, unitId: 'global', roleId: superAdminRole.id } },
    update: {},
    create: {
      userId: superAdmin.id,
      unitId: 'global',
      roleId: superAdminRole.id,
      isDefault: true,
    },
  });

  console.log('✅ Super admin user created');
  console.log('');
  console.log('🚀 Seed complete!');
  console.log('');
  console.log('Login credentials:');
  console.log('  Email: admin@gravityzero.io');
  console.log('  Password: GravityZero@2024!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
