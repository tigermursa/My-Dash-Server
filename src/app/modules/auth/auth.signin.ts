import { RequestHandler } from 'express';
import { CustomError } from '../../Error/CustomError';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import ms from 'ms';
import { AuthService } from './auth.services';

export const signin: RequestHandler = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      throw new CustomError('Email and password are required', 400);

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await AuthService.findUserByEmail(normalizedEmail);
    if (!user) throw new CustomError('Invalid email or password', 401);
    if (user.isDeleted)
      throw new CustomError('This account has been deactivated', 403);
    if (!user.password) throw new CustomError('User password not found', 500);

    const isPasswordValid = bcryptjs.compareSync(
      String(password),
      user.password,
    );
    if (!isPasswordValid)
      throw new CustomError('Invalid email or password', 401);

    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not defined');

    const expiresIn = process.env.JWT_EXPIRES_IN || '30d';
    const token = jwt.sign(
      { id: user._id, tokenVersion: user.tokenVersion ?? 0 },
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

    res.status(200).json({
      message: 'User logged in successfully!',
      _id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status,
    });
  } catch (error) {
    next(error);
  }
};
