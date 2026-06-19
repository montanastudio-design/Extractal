import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { AuthRepository } from './auth.repository';
import { UsersService } from '../users/users.service';
import { LoggingService } from '../logging/logging.service';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly authRepository: AuthRepository,
    private readonly usersService: UsersService,
    private readonly logger: LoggingService,
  ) {}

  async login(loginDto: LoginDto, ipAddress?: string) {
    const user = await this.usersService.findByEmail(loginDto.email);
    if (!user) {
      this.logger.security('Failed login attempt', { email: loginDto.email, ipAddress });
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await bcrypt.compare(loginDto.password, user.password);
    if (!passwordValid) {
      this.logger.security('Invalid password', { email: loginDto.email, ipAddress });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Account is inactive');
    }

    const tokens = await this.generateTokens(user.id, user.email);
    this.logger.audit('LOGIN', 'auth', { userId: user.id, ipAddress });

    const { password, ...userWithoutPassword } = user;
    return { user: userWithoutPassword, tokens };
  }

  async refresh(userId: string, refreshToken: string) {
    const tokenRecord = await this.authRepository.findRefreshToken(refreshToken);
    if (!tokenRecord || tokenRecord.isRevoked || tokenRecord.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    await this.authRepository.revokeRefreshToken(refreshToken);
    return this.generateTokens(userId, tokenRecord.user.email);
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.authRepository.revokeRefreshToken(refreshToken).catch(() => {});
    } else {
      await this.authRepository.revokeAllUserTokens(userId);
    }
    this.logger.audit('LOGOUT', 'auth', { userId });
  }

  async generateTokens(userId: string, email: string) {
    const payload = { sub: userId, email };

    const accessToken = this.jwtService.sign(payload);
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '30d');

    const refreshJwtService = new JwtService({
      secret: refreshSecret,
      signOptions: { expiresIn: refreshExpiresIn },
    });
    const refreshToken = refreshJwtService.sign(payload);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    await this.authRepository.createRefreshToken({
      token: refreshToken,
      userId,
      expiresAt,
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: 900,
      tokenType: 'Bearer',
    };
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);
    if (user && (await bcrypt.compare(password, user.password))) {
      const { password: _, ...result } = user;
      return result;
    }
    return null;
  }
}
