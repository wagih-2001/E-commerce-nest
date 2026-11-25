import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { TokenService } from '../services/token.js';
import { HUserDocument, User } from '../../DB/models/user.model.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly _tokenService: TokenService,

    @InjectModel(User.name)
    private readonly _userModel: Model<HUserDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // Get Authorization header
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      throw new UnauthorizedException('Authorization header is missing');
    }

    // Expected format: Bearer <token>
    const [type, token, ...extraParts] = authHeader.trim().split(/\s+/);

    if (
      !type ||
      !token ||
      extraParts.length > 0 ||
      type.toLowerCase() !== 'bearer'
    ) {
      throw new UnauthorizedException(
        'Invalid authorization header format. Use Bearer <token>',
      );
    }

    // Verify Access Token
    const payload = await this._tokenService.verifyAccessToken(token);

    if (!payload.sessionId) {
      throw new UnauthorizedException('Invalid session');
    }

    // Find user and exclude sensitive fields
    const userDoc = await this._userModel
      .findById(payload.sub)
      .select(
        '-password -confirmEmailOTP -OTPExpiresAt -passwordResetOTP -passwordResetOTPExpiresAt -sessions.tokenHash',
      );

    if (!userDoc) {
      throw new UnauthorizedException('User not found');
    }

    // Validate current user role
    if (payload.role !== userDoc.role) {
      throw new UnauthorizedException('Invalid user role');
    }

    // Validate session
    const currentSession = userDoc.sessions.find(
      (session) => session.sessionId === payload.sessionId,
    );

    if (!currentSession) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    // Validate session expiration
    if (currentSession.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Session has expired');
    }

    // Attach authenticated user to request
    request.user = userDoc;
    request.authSessionId = payload.sessionId;

    return true;
  }
}
