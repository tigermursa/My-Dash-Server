import { RequestHandler } from 'express';
import { CustomError } from '../../Error/CustomError';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import ms from 'ms';
import { validateUser } from './auth.zodValidation';
import { AuthService } from './auth.services';
import { provisionUserDefaults } from './auth.bootstrap';

export const signup: RequestHandler = async (req, res, next) => {
  try {
    const parsed = validateUser(req.body);
    if (!parsed.success) {
      const errorMsg = parsed.error.errors.map((e) => e.message).join(', ');
      throw new CustomError(errorMsg, 400);
    }
    const { email, password, username } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await AuthService.findUserByEmail(normalizedEmail);
    if (existingUser) throw new CustomError('User already exists', 409);

    const hashedPassword = bcryptjs.hashSync(password, 10);

    // Public registration always assigns 'user' role and 'pending' status
    const newUser = await AuthService.createUser({
      email: normalizedEmail,
      password: hashedPassword,
      username: username?.trim() || normalizedEmail.split('@')[0],
      role: 'user',
      status: 'pending',
      tokenVersion: 0,
    });

    await provisionUserDefaults(newUser._id.toString());

    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not defined');

    const expiresIn = process.env.JWT_EXPIRES_IN || '30d';
    const token = jwt.sign(
      { id: newUser._id, tokenVersion: newUser.tokenVersion ?? 0 },
      process.env.JWT_SECRET,
      { expiresIn },
    );
    const maxAge: number = (ms as unknown as (value: string) => number)(
      expiresIn,
    );

    res.cookie('access_token', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge,
    });

    res.status(201).json({
      message: 'User signed up successfully!',
      _id: newUser._id,
      username: newUser.username,
      email: newUser.email,
      role: newUser.role,
      status: newUser.status,
    });
  } catch (error) {
    next(error);
  }
};
