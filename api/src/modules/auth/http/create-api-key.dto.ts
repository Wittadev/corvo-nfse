import { IsString, IsIn, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ALL_API_KEY_SCOPES, type ApiKeyScope } from '../domain/api-key';

export class CreateApiKeyDto {
  @ApiProperty({ description: 'API key name' })
  @IsString()
  name!: string;

  @ApiProperty({ description: 'Environment', enum: ['live', 'test'] })
  @IsIn(['live', 'test'])
  environment!: 'live' | 'test';

  @ApiProperty({
    description: 'API key scope',
    enum: [...ALL_API_KEY_SCOPES],
  })
  @IsIn([...ALL_API_KEY_SCOPES])
  scope!: ApiKeyScope;

  @ApiProperty({ description: 'Expiration date (optional)', required: false })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
