import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Iniciando seed de la base de datos...');

  // Crear usuario administrador
  const adminEmail = 'admin@erp.com';
  const adminPassword = 'admin123'; // Cambiar en producción

  // Verificar si el usuario admin ya existe
  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (existingAdmin) {
    console.log('✅ Usuario administrador ya existe');
    console.log(`   Email: ${existingAdmin.email}`);
    console.log(`   Nombre: ${existingAdmin.firstName} ${existingAdmin.lastName}`);
    return;
  }

  // Crear hash de la contraseña
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(adminPassword, salt);

  // Crear usuario administrador
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      password: hashedPassword,
      firstName: 'Administrador',
      lastName: 'Sistema',
      role: 'ADMIN',
      isActive: true,
    },
  });

  console.log('✅ Usuario administrador creado exitosamente');
  console.log('   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`   📧 Email: ${admin.email}`);
  console.log(`   🔑 Contraseña: ${adminPassword}`);
  console.log(`   👤 Nombre: ${admin.firstName} ${admin.lastName}`);
  console.log(`   🎭 Rol: ${admin.role}`);
  console.log('   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('   ⚠️  IMPORTANTE: Cambiar la contraseña después del primer login');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error('❌ Error durante el seed:', e);
    await prisma.$disconnect();
    process.exit(1);
  });