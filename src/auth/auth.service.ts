import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { compare } from 'bcrypt';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { CreateAuthDto } from './dto/create-auth.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendOtpDto } from './dto/resend-otp.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { HUserDocument, User } from '../DB/models/user.model.js';
import { hash } from '../common/security/hash.js';
import { MailService } from '../mail/mail.service.js';
import { TokenService } from '../common/services/token.js';
import { CloudinaryService } from '../common/services/cloudinary.js';
import { RoleEnum } from '../common/enums/user.enum.js';
import { GoogleAuthService } from '../common/services/google-auth.js';
import { AuthProviderEnum } from '../common/enums/auth-provider.enum.js';

interface LoginMetadata {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name)
    private readonly _userModel: Model<HUserDocument>,
    private readonly _mailService: MailService,
    private readonly _tokenService: TokenService,
    private readonly _cloudinaryService: CloudinaryService,
    private readonly _googleAuthService: GoogleAuthService,
  ) {}

  // Hash Refresh Token

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  // Signup

  async signup(createAuthDto: CreateAuthDto): Promise<HUserDocument> {
    const existingUser = await this._userModel.findOne({
      email: createAuthDto.email,
    });

    if (existingUser) {
      throw new BadRequestException(
        'An account with this email already exists',
      );
    }

    const otp = randomInt(100000, 1000000).toString();
    const hashedOtp = await hash(otp);

    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const newUser = await this._userModel.create({
      ...createAuthDto,
      role: RoleEnum.USER,
      sessions: [],
      confirmEmailOTP: hashedOtp,
      OTPExpiresAt: expiresAt,
    });

    // TODO: Enable verification email after configuring mail service.
    await this._mailService.sendVerfication(newUser.email, otp);

    return newUser;
  }

  // Verify Email

  async verifyEmail(
    verifyEmailDto: VerifyEmailDto,
  ): Promise<{ message: string }> {
    const user = await this._userModel.findOne({
      email: verifyEmailDto.email,
    });

    if (!user) {
      throw new BadRequestException('Invalid email or OTP');
    }

    if (user.confirmEmail) {
      throw new BadRequestException('Email already verified');
    }

    if (
      !user.confirmEmailOTP ||
      !user.OTPExpiresAt ||
      user.OTPExpiresAt <= new Date()
    ) {
      throw new BadRequestException('OTP is missing or expired');
    }

    const isOtpValid = await compare(
      verifyEmailDto.confirmEmailOTP,
      user.confirmEmailOTP,
    );

    if (!isOtpValid) {
      throw new BadRequestException('Invalid email or OTP');
    }

    user.confirmEmail = new Date();
    user.confirmEmailOTP = undefined;
    user.OTPExpiresAt = undefined;

    await user.save();

    return {
      message: 'Email verified successfully',
    };
  }

  // Resend OTP

  async resendOtp(resendOtpDto: ResendOtpDto): Promise<{ message: string }> {
    const user = await this._userModel.findOne({
      email: resendOtpDto.email,
    });

    if (!user) {
      throw new BadRequestException('Account not found');
    }

    if (user.confirmEmail) {
      throw new BadRequestException('Email already verified');
    }

    const otp = randomInt(100000, 1000000).toString();

    user.confirmEmailOTP = await hash(otp);
    user.OTPExpiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await user.save();

    await this._mailService.sendVerfication(user.email, otp);

    return {
      message: 'Verification OTP sent successfully',
    };
  }

  // Login

  async login(
    loginDto: LoginDto,
    metadata: LoginMetadata = {},
  ): Promise<{
    message: string;
    accessToken: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
  }> {
    const user = await this._userModel.findOne({
      email: loginDto.email,
      confirmEmail: { $exists: true },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.password) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await compare(loginDto.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Create a unique session for this device.

    const sessionId = randomUUID();
    const createdAt = new Date();

    const { accessToken, refreshToken, refreshTokenExpiresAt } =
      await this._tokenService.generateToken(
        user._id.toString(),
        user.role as RoleEnum,
        sessionId,
      );

    // Save only the hashed refresh token.

    user.sessions.push({
      sessionId,
      tokenHash: this.hashToken(refreshToken),
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      createdAt,
      expiresAt: refreshTokenExpiresAt,
      lastUsedAt: createdAt,
    });

    await user.save();

    return {
      message: 'Login successful',
      accessToken,
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  // Google Login

  async googleLogin(
    idToken: string,
    metadata: LoginMetadata = {},
  ): Promise<{
    message: string;
    accessToken: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
  }> {
    const googlePayload = await this._googleAuthService.verifyIdToken(idToken);

    const googleId = googlePayload.sub;
    const email = googlePayload.email?.trim().toLowerCase();

    if (!googleId || !email || googlePayload.email_verified !== true) {
      throw new UnauthorizedException('Invalid Google account');
    }

    let user = await this._userModel.findOne({ googleId });

    // 1. Existing Google account
    if (!user) {
      user = await this._userModel.findOne({ email });

      // 2. Link Google to an existing account
      if (user) {
        if (!user.confirmEmail) {
          throw new UnauthorizedException(
            'Please verify your email before using Google Login',
          );
        }

        if (user.googleId && user.googleId !== googleId) {
          throw new UnauthorizedException(
            'This email is already linked to another Google account',
          );
        }

        user.googleId = googleId;

        // Keep the original provider and password unchanged.
        // Only update Google profile picture if the user has no custom picture.
        if (!user.profilePic && googlePayload.picture) {
          user.googleProfilePic = googlePayload.picture;
        }

        try {
          await user.save();
        } catch (error: unknown) {
          const mongoError = error as { code?: number };

          if (mongoError.code === 11000) {
            throw new UnauthorizedException(
              'This Google account is already linked to another user',
            );
          }

          throw error;
        }
      } else {
        // 3. Create a new Google account
        const firstName = this.normalizeGoogleName(
          googlePayload.given_name || googlePayload.name?.split(' ')[0],
          'Google',
        );

        const lastName = this.normalizeGoogleName(
          googlePayload.family_name ||
            googlePayload.name?.split(' ').slice(1).join(' '),
          'User',
        );

        try {
          user = await this._userModel.create({
            firstName,
            lastName,
            email,
            googleId,
            provider: AuthProviderEnum.GOOGLE,
            googleProfilePic: googlePayload.picture,
            confirmEmail: new Date(),
            role: RoleEnum.USER,
            sessions: [],
          });
        } catch (error: unknown) {
          const mongoError = error as { code?: number };

          if (mongoError.code !== 11000) {
            throw error;
          }

          // Handle concurrent Google login / duplicate email creation.
          user = await this._userModel.findOne({
            $or: [{ googleId }, { email }],
          });

          if (!user) {
            throw new UnauthorizedException(
              'Unable to create or link Google account',
            );
          }

          if (!user.confirmEmail) {
            throw new UnauthorizedException(
              'Please verify your email before using Google Login',
            );
          }

          if (user.googleId && user.googleId !== googleId) {
            throw new UnauthorizedException(
              'This email is already linked to another Google account',
            );
          }

          if (!user.googleId) {
            user.googleId = googleId;

            if (!user.profilePic && googlePayload.picture) {
              user.googleProfilePic = googlePayload.picture;
            }

            try {
              await user.save();
            } catch (saveError: unknown) {
              const saveMongoError = saveError as { code?: number };

              if (saveMongoError.code === 11000) {
                throw new UnauthorizedException(
                  'This Google account is already linked to another user',
                );
              }

              throw saveError;
            }
          }
        }
      }
    }

    // 4. Create application session
    const sessionId = randomUUID();
    const createdAt = new Date();

    const { accessToken, refreshToken, refreshTokenExpiresAt } =
      await this._tokenService.generateToken(
        user._id.toString(),
        user.role as RoleEnum,
        sessionId,
      );

    user.sessions.push({
      sessionId,
      tokenHash: this.hashToken(refreshToken),
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      createdAt,
      expiresAt: refreshTokenExpiresAt,
      lastUsedAt: createdAt,
    });

    await user.save();

    return {
      message: 'Google login successful',
      accessToken,
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  private normalizeGoogleName(
    value: string | undefined,
    fallback: string,
  ): string {
    const normalized = value?.trim().slice(0, 20);

    return normalized && normalized.length >= 2 ? normalized : fallback;
  }

  // Refresh Token Rotation

  async refreshToken(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
  }> {
    const payload = await this._tokenService.verifyRefreshToken(refreshToken);

    // Ensure sessionId and jti refer to the same session.

    if (!payload.sessionId || payload.sessionId !== payload.jti) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this._userModel.findById(payload.sub);

    if (!user || user.role !== payload.role) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Find the session using its ID.

    const session = user.sessions.find(
      (item) => item.sessionId === payload.sessionId,
    );

    if (!session) {
      throw new UnauthorizedException('Session not found or revoked');
    }

    const oldTokenHash = this.hashToken(refreshToken);

    // Detect reuse of an old refresh token.
    // Revoke the session atomically to avoid saving a stale user document.

    if (session.tokenHash !== oldTokenHash) {
      await this._userModel.updateOne(
        {
          _id: user._id,
          sessions: {
            $elemMatch: {
              sessionId: session.sessionId,
            },
          },
        },
        {
          $pull: {
            sessions: {
              sessionId: session.sessionId,
            },
          },
        },
      );

      throw new UnauthorizedException(
        'Refresh token reuse detected. Session revoked.',
      );
    }

    // Check session expiration.

    if (session.expiresAt <= new Date()) {
      await this._userModel.updateOne(
        {
          _id: user._id,
          sessions: {
            $elemMatch: {
              sessionId: session.sessionId,
            },
          },
        },
        {
          $pull: {
            sessions: {
              sessionId: session.sessionId,
            },
          },
        },
      );

      throw new UnauthorizedException('Session expired');
    }

    // Generate new tokens using the same session ID.

    const {
      accessToken,
      refreshToken: newRefreshToken,
      refreshTokenExpiresAt,
    } = await this._tokenService.generateToken(
      user._id.toString(),
      user.role as RoleEnum,
      session.sessionId,
    );

    const newTokenHash = this.hashToken(newRefreshToken);
    const now = new Date();

    // Atomically replace the old refresh token hash.
    // Only one concurrent request can rotate this token successfully.

    const updatedUser = await this._userModel.findOneAndUpdate(
      {
        _id: user._id,
        sessions: {
          $elemMatch: {
            sessionId: session.sessionId,
            tokenHash: oldTokenHash,
            expiresAt: { $gt: now },
          },
        },
      },
      {
        $set: {
          'sessions.$.tokenHash': newTokenHash,
          'sessions.$.expiresAt': refreshTokenExpiresAt,
          'sessions.$.lastUsedAt': now,
        },
      },
      {
        new: true,
      },
    );

    if (!updatedUser) {
      throw new UnauthorizedException(
        'Refresh token has already been used or session revoked',
      );
    }

    return {
      accessToken,
      refreshToken: newRefreshToken,
      refreshTokenExpiresAt,
    };
  }

  // Logout Current Session

  async logout(refreshToken: string): Promise<{ message: string }> {
    const payload = await this._tokenService.verifyRefreshToken(refreshToken);

    if (!payload.sessionId || payload.sessionId !== payload.jti) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Delete the session by its ID.
    // This also handles a stale cookie after token rotation.

    const result = await this._userModel.updateOne(
      {
        _id: payload.sub,
        sessions: {
          $elemMatch: {
            sessionId: payload.sessionId,
          },
        },
      },
      {
        $pull: {
          sessions: {
            sessionId: payload.sessionId,
          },
        },
      },
    );

    return {
      message: 'Logged out successfully',
    };
  }

  // Get All Active Sessions

  async getSessions(userId: string) {
    const user = await this._userModel.findById(userId).select('sessions');

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const now = new Date();

    return user.sessions
      .filter((session) => session.expiresAt > now)
      .map((session) => ({
        sessionId: session.sessionId,
        userAgent: session.userAgent,
        ipAddress: session.ipAddress,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        lastUsedAt: session.lastUsedAt,
      }));
  }

  // Logout Specific Device

  async logoutSession(
    userId: string,
    sessionId: string,
  ): Promise<{ message: string }> {
    const result = await this._userModel.updateOne(
      {
        _id: userId,
        sessions: {
          $elemMatch: {
            sessionId,
          },
        },
      },
      {
        $pull: {
          sessions: {
            sessionId,
          },
        },
      },
    );

    if (result.modifiedCount === 0) {
      throw new BadRequestException('Session not found or already revoked');
    }

    return {
      message: 'Device logged out successfully',
    };
  }

  // Logout All Devices

  async logoutAll(userId: string): Promise<{ message: string }> {
    const result = await this._userModel.updateOne(
      { _id: userId },
      {
        $set: {
          sessions: [],
        },
      },
    );

    if (result.matchedCount === 0) {
      throw new UnauthorizedException('User not found');
    }

    return {
      message: 'Logged out from all devices successfully',
    };
  }

  // Forgot Password

  async forgotPassword(
    forgotPasswordDto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    const genericMessage =
      'If an account exists with this email, a reset code has been sent';

    const user = await this._userModel.findOne({
      email: forgotPasswordDto.email,
      confirmEmail: { $exists: true },
    });

    if (!user) {
      return {
        message: genericMessage,
      };
    }

    const otp = randomInt(100000, 1000000).toString();

    user.passwordResetOTP = await hash(otp);

    user.passwordResetOTPExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await user.save();

    await this._mailService.sendPasswordResetOtp(user.email, otp);

    return {
      message: genericMessage,
    };
  }

  // Reset Password

  async resetPassword(
    resetPasswordDto: ResetPasswordDto,
  ): Promise<{ message: string }> {
    const user = await this._userModel.findOne({
      email: resetPasswordDto.email,
      confirmEmail: { $exists: true },
    });

    if (
      !user ||
      !user.passwordResetOTP ||
      !user.passwordResetOTPExpiresAt ||
      user.passwordResetOTPExpiresAt <= new Date()
    ) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const isOtpValid = await compare(
      resetPasswordDto.otp,
      user.passwordResetOTP,
    );

    if (!isOtpValid) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    user.password = resetPasswordDto.newPassword;

    user.passwordResetOTP = undefined;
    user.passwordResetOTPExpiresAt = undefined;

    // Revoke all sessions after password reset.

    user.sessions = [];

    // save() triggers the password hashing pre-save hook.

    await user.save();

    return {
      message: 'Password reset successfully. Please login again.',
    };
  }

  // Save Profile Picture

  async saveProfilePic(
    userId: Types.ObjectId,
    file: Express.Multer.File,
  ): Promise<HUserDocument> {
    if (!file) {
      throw new BadRequestException('Profile image is required');
    }

    // Exclude sensitive fields from the returned document.

    const user = await this._userModel
      .findById(userId)
      .select(
        '-password -confirmEmailOTP -OTPExpiresAt -passwordResetOTP -passwordResetOTPExpiresAt -sessions.tokenHash',
      );

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const uploadImage = await this._cloudinaryService.replaceImage(
      file.buffer,
      user.profilePic?.public_id,
      'ecommerce/users/profile',
    );

    user.profilePic = uploadImage;

    await user.save();

    return user;
  }
}
