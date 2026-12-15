import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class TeamLoginDto {
  @ApiProperty({ example: 'DEV-ALPHA' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  teamCode!: string;

  @ApiProperty({ example: 'DEV-TEAM-SECRET-2026' })
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  credential!: string;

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
