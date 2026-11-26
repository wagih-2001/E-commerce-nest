import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Request as ExpressRequest, Response } from 'express';
import { AuthService } from './auth.service.js';
import type { HUserDocument } from '../DB/models/user.model.js';
import { CreateAuthDto } from './dto/create-auth.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendOtpDto } from './dto/resend-otp.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { AuthGuard } from '../common/guards/auth.guard.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { multerOptions } from '../common/utils/multer.utils.js';
import {
  REFRESH_COOKIE_NAME,
  getRefreshCookieOptions,
} from '../common/utils/cookie.utils.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';

interface AuthenticatedRequest extends ExpressRequest {
  user: HUserDocument;
  authSessionId: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // SIGN UP
  @Post('signup')
  async signup(@Body() createAuthDto: CreateAuthDto) {
    const user = await this.authService.signup(createAuthDto);

    return {
      success: true,
      message: 'Account created successfully',
      data: user,
    };
  }

  // EMAIL VERIFICATION
  @Patch('verify-email')
  async verifyEmail(@Body() verifyEmailDto: VerifyEmailDto) {
    return await this.authService.verifyEmail(verifyEmailDto);
  }

  // RESEND OTP
  @Patch('resend-otp')
  async resendOtp(@Body() resendOtpDto: ResendOtpDto) {
    return await this.authService.resendOtp(resendOtpDto);
  }

  // LOGIN
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: LoginDto,
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(loginDto, {
      userAgent: request.get('user-agent'),
      ipAddress: request.ip,
    });

    // Store refresh token in HttpOnly cookie.
    response.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      getRefreshCookieOptions(),
    );

    // Return access token only.

    return {
      success: true,
      message: 'Login successful',
      data: {
        accessToken: result.accessToken,
      },
    };
  }

  // GOOGLE LOGIN
  @Post('google')
  @HttpCode(HttpStatus.OK)
  async googleLogin(
    @Body() googleLoginDto: GoogleLoginDto,
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.googleLogin(googleLoginDto.idToken, {
      userAgent: request.get('user-agent'),
      ipAddress: request.ip,
    });

    response.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      getRefreshCookieOptions(),
    );

    return {
      success: true,
      message: 'Google login successful',
      data: {
        accessToken: result.accessToken,
      },
    };
  }

  // REFRESH TOKEN
  @Post('refresh-token')
  @HttpCode(HttpStatus.OK)
  async refreshToken(
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = request.cookies?.[REFRESH_COOKIE_NAME];
    if (!refreshToken) {
      response.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
      throw new UnauthorizedException('Refresh token is required');
    }

    const result = await this.authService.refreshToken(refreshToken);

    // Replace old refresh token cookie.

    response.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      getRefreshCookieOptions(),
    );

    return {
      success: true,
      message: 'Token refreshed successfully',
      data: {
        accessToken: result.accessToken,
      },
    };
  }

  // LOGOUT CURRENT DEVICE
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = request.cookies?.[REFRESH_COOKIE_NAME];

    // Always clear the browser cookie.

    response.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());

    if (refreshToken) {
      await this.authService.logout(refreshToken);
    }

    return {
      success: true,
      message: 'Logged out successfully',
    };
  }

  // GET ALL ACTIVE SESSIONS
  @Get('sessions')
  @UseGuards(AuthGuard)
  async getSessions(@Req() request: AuthenticatedRequest) {
    const sessions = await this.authService.getSessions(
      request.user._id.toString(),
    );

    return {
      success: true,
      message: 'Sessions fetched successfully',
      data: sessions,
    };
  }

  // LOGOUT SPECIFIC DEVICE
  @Delete('sessions/:sessionId')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  async logoutSession(
    @Param('sessionId') sessionId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.logoutSession(
      request.user._id.toString(),
      sessionId,
    );

    // Clear cookie only when revoking the current device.
    if (sessionId === request.authSessionId) {
      response.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
    }

    return {
      success: true,
      ...result,
    };
  }

  // LOGOUT ALL DEVICES
  @Post('logout-all')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());

    const result = await this.authService.logoutAll(
      request.user._id.toString(),
    );

    return {
      success: true,
      ...result,
    };
  }

  // FORGOT PASSWORD
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return await this.authService.forgotPassword(forgotPasswordDto);
  }

  // RESET PASSWORD
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.resetPassword(resetPasswordDto);
    response.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
    return result;
  }

  // PROFILE
  @Get('profile')
  @UseGuards(AuthGuard)
  async getProfile(@Req() request: AuthenticatedRequest) {
    return {
      success: true,
      message: 'Profile fetched successfully',
      data: request.user,
    };
  }

  // PROFILE PICTURE
  @Patch('profile-pic')
  @UseGuards(AuthGuard)
  @UseInterceptors(FileInterceptor('file', multerOptions))
  async uploadProfilePic(
    @UploadedFile() file: Express.Multer.File,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user._id;

    const updatedUser = await this.authService.saveProfilePic(userId, file);

    return {
      success: true,
      message: 'Profile image updated successfully',
      data: updatedUser,
    };
  }
}
