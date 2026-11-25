import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { StringValue } from 'ms';
import { RoleEnum } from '../enums/user.enum.js';

interface JwtPayload {
  sub: string;
  role: RoleEnum;
  sessionId: string;
  jti?: string;
  exp?: number;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // Generate Access Token + Refresh Token

  async generateToken(
    userId: string,
    role: RoleEnum,
    sessionId: string,
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
  }> {
    const payload: JwtPayload = {
      sub: userId,
      role,
      sessionId,
    };

    const refreshPayload = {
      ...payload,
      jti: sessionId,
    };

    const isUser = role === RoleEnum.USER;

    // Access Token Configuration

    const accessSecret = this.configService.getOrThrow<string>(
      isUser ? 'USER_ACCESS_SECRET' : 'ADMIN_ACCESS_SECRET',
    );

    const accessExpiration = this.configService.getOrThrow<StringValue>(
      isUser ? 'USER_ACCESS_EXPIRATION' : 'ADMIN_ACCESS_EXPIRATION',
    );

    // Refresh Token Configuration

    const refreshSecret = this.configService.getOrThrow<string>(
      isUser ? 'USER_REFRESH_SECRET' : 'ADMIN_REFRESH_SECRET',
    );

    const refreshExpiration = this.configService.getOrThrow<StringValue>(
      isUser ? 'USER_REFRESH_EXPIRATION' : 'ADMIN_REFRESH_EXPIRATION',
    );

    // Generate Access Token

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: accessSecret,
      expiresIn: accessExpiration,
    });

    // Generate Refresh Token

    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: refreshSecret,
      expiresIn: refreshExpiration,
    });

    // Get Refresh Token Expiration Date

    const decoded = this.jwtService.decode(refreshToken) as JwtPayload | null;

    if (!decoded?.exp) {
      throw new Error('Unable to determine refresh token expiration');
    }

    return {
      accessToken,
      refreshToken,
      refreshTokenExpiresAt: new Date(decoded.exp * 1000),
    };
  }

  // Verify Access Token

  async verifyAccessToken(token: string): Promise<JwtPayload> {
    try {
      const decoded = this.jwtService.decode(token);

      if (
        !decoded ||
        typeof decoded !== 'object' ||
        !decoded.role ||
        !decoded.sub ||
        !decoded.sessionId
      ) {
        throw new UnauthorizedException('Invalid token');
      }

      const role = decoded.role as RoleEnum;

      if (role !== RoleEnum.USER && role !== RoleEnum.ADMIN) {
        throw new UnauthorizedException('Invalid token role');
      }

      const isUser = role === RoleEnum.USER;

      const accessSecret = this.configService.getOrThrow<string>(
        isUser ? 'USER_ACCESS_SECRET' : 'ADMIN_ACCESS_SECRET',
      );

      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: accessSecret,
      });

      if (
        !payload.sub ||
        !payload.sessionId ||
        !payload.role ||
        (payload.role !== RoleEnum.USER && payload.role !== RoleEnum.ADMIN)
      ) {
        throw new UnauthorizedException('Invalid token payload');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  // Verify Refresh Token

  async verifyRefreshToken(token: string): Promise<JwtPayload> {
    try {
      const decoded = this.jwtService.decode(token);

      if (
        !decoded ||
        typeof decoded !== 'object' ||
        !decoded.role ||
        !decoded.sub ||
        !decoded.sessionId ||
        !decoded.jti
      ) {
        throw new UnauthorizedException('Invalid token');
      }

      const role = decoded.role as RoleEnum;

      if (role !== RoleEnum.USER && role !== RoleEnum.ADMIN) {
        throw new UnauthorizedException('Invalid token role');
      }

      const isUser = role === RoleEnum.USER;

      const refreshSecret = this.configService.getOrThrow<string>(
        isUser ? 'USER_REFRESH_SECRET' : 'ADMIN_REFRESH_SECRET',
      );

      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: refreshSecret,
      });

      if (
        !payload.sub ||
        !payload.sessionId ||
        !payload.jti ||
        payload.sessionId !== payload.jti ||
        !payload.role ||
        (payload.role !== RoleEnum.USER && payload.role !== RoleEnum.ADMIN)
      ) {
        throw new UnauthorizedException('Invalid token payload');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }
}
