import { Router, Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';
import {
  authenticateToken,
  generateAccessToken,
  generateRefreshToken,
  refreshTokenHandler,
  AuthenticationRequest,
} from '../middlewares/authMiddleware';
import { asyncHandler, AppError } from '../middlewares/errorHandler';

const router = Router();
const prisma = new PrismaClient();

// Validación
const validateRequest = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return;
  }
  next();
};

// Login
router.post('/login', [
  body('email').isEmail().withMessage('Email inválido'),
  body('password').notEmpty().withMessage('Contraseña requerida'),
  validateRequest,
], asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  const isValidPassword = await bcrypt.compare(password, user.password);
  if (!isValidPassword) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    throw new AppError('Usuario deshabilitado', 403, 'USER_DISABLED');
  }

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  await prisma.refreshToken.create({
    data: {
      token: refreshToken,
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLogin: new Date() },
  });

  res.json({
    success: true,
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
    },
  });
}));

// Registro (solo Admin)
router.post('/register', authenticateToken, asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  if (req.user!.role !== 'ADMIN') {
    throw new AppError('Solo administradores pueden crear usuarios', 403, 'FORBIDDEN');
  }

  const { email, password, firstName, lastName, role } = req.body;

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw new AppError('El email ya está registrado', 409, 'EMAIL_EXISTS');
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      firstName,
      lastName,
      role: (role as Role) || 'SALES',
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  res.status(201).json({
    success: true,
    message: 'Usuario creado exitosamente',
    user,
  });
}));

// Refresh token
router.post('/refresh', refreshTokenHandler);

// Logout
router.post('/logout', authenticateToken, asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { refreshToken } = req.body;

  if (refreshToken) {
    await prisma.refreshToken.update({
      where: { token: refreshToken },
      data: { revoked: true },
    });
  }

  res.json({
    success: true,
    message: 'Sesión cerrada correctamente',
  });
}));

// Usuario actual
router.get('/me', authenticateToken, asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  res.json({
    success: true,
    user: req.user,
  });
}));

// Cambiar contraseña
router.put('/password', [
  authenticateToken,
  body('currentPassword').notEmpty().withMessage('Contraseña actual requerida'),
  body('newPassword').isLength({ min: 6 }).withMessage('Mínimo 6 caracteres'),
  validateRequest,
], asyncHandler(async (req: AuthenticationRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body;

  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
  });

  if (!user) {
    throw new AppError('Usuario no encontrado', 404, 'NOT_FOUND');
  }

  const isValidPassword = await bcrypt.compare(currentPassword, user.password);
  if (!isValidPassword) {
    throw new AppError('Contraseña actual incorrecta', 400, 'INVALID_PASSWORD');
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(newPassword, salt);

  await prisma.user.update({
    where: { id: req.user!.id },
    data: { password: hashedPassword },
  });

  res.json({
    success: true,
    message: 'Contraseña actualizada correctamente',
  });
}));

export default router;
