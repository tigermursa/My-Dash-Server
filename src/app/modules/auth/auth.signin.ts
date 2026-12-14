import { RequestHandler } from 'express';
import { CustomError } from '../../Error/CustomError';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import ms from 'ms';
import { AuthService } from './auth.services';
import { isDemoUser } from '../../middleware/demoMiddleware';
import { User } from '../user/user.model';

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

/**
 * Public demo login: issues a session for the designated shared demo
 * account only. The account is identified entirely server-side (the
 * `DEMO_EMAIL` designation plus the internal `isDemo` flag / legacy
 * `role:'demo'` — see demoMiddleware); the client cannot choose an
 * account. If `DEMO_PASSWORD` is configured it must still match the
 * stored hash; when it is not configured, this public endpoint itself
 * is the credential for that one restricted, read-mostly account.
 * The session is the normal JWT httpOnly cookie, and all demo write
 * restrictions keep applying. Rate-limited at the route.
 */
export const demoSignin: RequestHandler = async (req, res, next) => {
  try {
    if (!process.env.JWT_SECRET)
      throw new CustomError('Demo account is not available', 404);

    const demoEmail = (process.env.DEMO_EMAIL || 'demo@gmail.com')
      .trim()
      .toLowerCase();
    let user = await AuthService.findUserByEmail(demoEmail);
    if (!user) {
      user = await User.findOne({ isDemo: true, isDeleted: { $ne: true } });
    }
    if (
      !user ||
      user.isDeleted ||
      !user.password ||
      !isDemoUser(user) ||
      user.role === 'admin' ||
      user.status !== 'approved'
    )
      throw new CustomError('Demo account is not available', 404);

    // When an env demo password is configured, it must match the stored
    // hash (rotated env passwords take effect immediately).
    if (process.env.DEMO_PASSWORD) {
      const isPasswordValid = bcryptjs.compareSync(
        process.env.DEMO_PASSWORD,
        user.password,
      );
      if (!isPasswordValid)
        throw new CustomError('Demo account is not available', 404);
    }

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
      message: 'Demo user logged in successfully!',
      _id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status,
      isDemo: true,
    });
  } catch (error) {
    next(error);
  }
};
