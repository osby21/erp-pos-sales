# Sistema ERP

EnterpriseResourcePro - ERP Integral
Sistema completo de gestión empresarial desarrollado con tecnologías modernas para garantizar escalabilidad, seguridad y rendimiento.

## Estructura del Proyecto

```
erp-system-ts/
├── server/                 # Backend (Node.js + Express + Prisma)
│   ├── src/
│   │   ├── routes/        # Rutas de la API
│   │   ├── middlewares/   # Middlewares
│   │   └── utils/         # Utilidades
│   ├── prisma/            # Esquema de base de datos
│   └── .env               # Variables de entorno
│
└── client/                 # Frontend (React + Vite + TailwindCSS)
    ├── src/
    │   ├── components/    # Componentes reutilizables
    │   ├── pages/         # Páginas de la aplicación
    │   ├── context/       # Contextos de React
    │   ├── hooks/         # Custom hooks
    │   └── utils/         # Utilidades
    └── tailwind.config.js # Configuración de Tailwind
```

## Requisitos Previos

- Node.js 18+
- PostgreSQL 14+
- npm o yarn

## Configuración del Backend

1. Navegar al directorio del servidor:
   ```bash
   cd server
   ```

2. Instalar dependencias:
   ```bash
   npm install
   ```

3. Configurar variables de entorno:
   ```bash
   cp .env.example .env
   # Editar .env con tus configuraciones
   ```

4. Crear la base de datos:
   ```bash
   # Opción 1: Usando psql
   psql -U postgres -c "CREATE DATABASE erp_system;"
   
   # Opción 2: Usando pgAdmin o herramienta similar
   ```

5. Ejecutar migraciones:
   ```bash
   npx prisma migrate dev --name init
   ```

6. Iniciar el servidor:
   ```bash
   npm run dev
   ```

El servidor estará disponible en: `http://localhost:5000`

## Configuración del Frontend

1. Navegar al directorio del cliente:
   ```bash
   cd client
   ```

2. Instalar dependencias:
   ```bash
   npm install
   ```

3. Iniciar el servidor de desarrollo:
   ```bash
   npm run dev
   ```

La aplicación estará disponible en: `http://localhost:3000`

## API Endpoints

### Autenticación
- `POST /api/auth/login` - Iniciar sesión
- `POST /api/auth/register` - Registrar usuario
- `GET /api/auth/profile` - Perfil del usuario

### Productos
- `GET /api/products` - Listar productos
- `POST /api/products` - Crear producto
- `PUT /api/products/:id` - Actualizar producto
- `DELETE /api/products/:id` - Eliminar producto

### Inventario
- `GET /api/inventory/inventory` - Ver inventario
- `POST /api/inventory/movement` - Registrar movimiento
- `GET /api/inventory/locations` - Listar ubicaciones

### Ventas
- `GET /api/sales` - Listar ventas
- `POST /api/sales` - Crear venta
- `GET /api/sales/:id` - Ver venta

### Compras
- `GET /api/purchases/orders` - Listar órdenes de compra
- `POST /api/purchases/orders` - Crear orden
- `PATCH /api/purchases/orders/:id/status` - Cambiar estado

### Reportes
- `GET /api/reports/dashboard` - Dashboard
- `GET /api/reports/sales` - Reporte de ventas
- `GET /api/reports/inventory` - Reporte de inventario

## Características

- ✅ TypeScript en todo el proyecto
- ✅ Tipado estricto con Prisma
- ✅ Frontend con Vite + React + TypeScript
- ✅ TailwindCSS para estilos
- ✅ JWT Authentication
- ✅ Middlewares de seguridad
- ✅ Documentación automática de API

## Licencia

MIT
