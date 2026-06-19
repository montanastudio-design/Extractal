import { ApiProperty } from '@nestjs/swagger';

export class TokensEntity {
  @ApiProperty()
  accessToken: string;

  @ApiProperty()
  refreshToken: string;

  @ApiProperty()
  expiresIn: number;

  @ApiProperty()
  tokenType: string;
}

export class AuthUserEntity {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  lastName: string;

  @ApiProperty()
  isActive: boolean;
}

export class LoginResponseEntity {
  @ApiProperty({ type: AuthUserEntity })
  user: AuthUserEntity;

  @ApiProperty({ type: TokensEntity })
  tokens: TokensEntity;
}
