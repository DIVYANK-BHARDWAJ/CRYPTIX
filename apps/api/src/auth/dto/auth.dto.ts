import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class TeamLoginDto {
  @ApiPropertyOptional({ example: 'DEV-ALPHA' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  teamCode?: string;

  @ApiPropertyOptional({ example: 'DEV-TEAM-SECRET-2026' })
  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  credential?: string;

  @ApiPropertyOptional({ example: 'alex@nexora.example' })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: 'SecureMemberPass123!' })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ description: 'Optional Event UUID when multiple events exist' })
  @IsOptional()
  @IsUUID()
  eventId?: string;
}

export class AdminLoginDto {
  @ApiProperty({ example: 'dev_superadmin' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  username!: string;

  @ApiProperty({ example: 'CryptixDevAdmin!2026' })
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  password!: string;
}
